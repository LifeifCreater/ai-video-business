'use strict';
// Pure in-memory doubles: no Google services, network requests or mail.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const code = readFileSync(path.resolve(__dirname, '../server/inbox.gs'), 'utf8');

function fixture() {
  const props = { INBOX_SHEET_ID: 'test-sheet', INBOX_SECRET: crypto.randomBytes(32).toString('hex'),
    INBOX_NOTIFY_TO: 'owner@example.invalid' };
  const record = { id: crypto.randomUUID(), name: '=1+2', email: 'test@example.invalid',
    purpose: '企業PR', budget: '未定', work: '想定例', duration: '30秒',
    message: '  +3\nテスト用の相談です。🎬', consent: true };
  const env = { rows: [], mails: [], active: false, sheets: 0, locked: false,
    rules: {}, formats: {}, flushes: 0, maxRows: 2, reads: 0 };
  function range(row, col, height = 1, width = 1) {
    return {
      getRow: () => row,
      getValue: () => env.rows[row - 1]?.[col - 1],
      getValues() {
        return env.rows.slice(row - 1, row - 1 + height).map(r => r.slice(col - 1, col - 1 + width));
      },
      setValues(values) {
        assert.equal(env.locked, true);
        assert.equal(col, 1);
        assert.equal(values[0].length, width);
        if (env.failWrite) throw Error('private data');
        env.rows[row - 1] = Array.from(values[0]);
        return this;
      },
      setNumberFormat(value) { env.formats[col] = value; return this; },
      setDataValidation(value) { env.rules[col] = value; return this; },
      setWrap() { return this; }, setBackground() { return this; },
      setFontColor() { return this; }, setFontWeight() { return this; },
      createTextFinder(value) {
        return {
          matchEntireCell(v) { assert.equal(v, true); return this; },
          matchCase(v) { assert.equal(v, true); return this; },
          useRegularExpression(v) { assert.equal(v, false); return this; },
          findAll: () => env.rows.flatMap((r, i) =>
            i + 1 >= row && i + 1 < row + height && r[col - 1] === value ? [range(i + 1, col)] : [])
        };
      }
    };
  }
  const sheet = {
    getLastColumn: () => env.rows[0]?.length || 0, getLastRow: () => env.rows.length,
    getRange: range, getMaxRows: () => env.maxRows,
    insertRowsAfter(last, n) { assert.equal(last, env.maxRows); env.maxRows += n; },
    setFrozenRows() {}, setColumnWidth() {}, hideColumns() {}
  };
  const book = {
    getSheetByName(name) { assert.equal(name, 'サイト相談'); return env.active ? sheet : null; },
    insertSheet(name) {
      assert.equal(name, 'サイト相談'); assert.equal(env.active, false);
      env.sheets++; env.active = true; return sheet;
    }
  };
  const lock = {
    waitLock() { assert.equal(env.locked, false); env.locked = true; },
    tryLock() { if (env.locked) return false; env.locked = true; return true; },
    releaseLock() { assert.equal(env.locked, true); env.locked = false; }
  };
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({getProperty: key => props[key] || null}) },
    LockService: { getScriptLock: () => lock },
    Utilities: {
      Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256' },
      computeHmacSha256Signature: (msg, key, enc) =>
        Array.from(new Int8Array(crypto.createHmac('sha256', key).update(msg, enc).digest())),
      computeDigest: (algorithm, value, enc) =>
        Array.from(new Int8Array(crypto.createHash(algorithm).update(value, enc).digest())),
      formatDate(date, zone, format) {
        assert.equal(zone, 'Asia/Tokyo'); assert.equal(format, 'yyyy-MM-dd HH:mm:ss');
        return '2026-12-23 12:34:56';
      }
    },
    SpreadsheetApp: {
      openById(id) { assert.equal(id, 'test-sheet'); env.reads++; return book; },
      flush() { if (env.failFlush) throw Error('private data'); env.flushes++; },
      newDataValidation() {
        return {
          requireValueInList(list, dropdown) { this.list = Array.from(list); this.dropdown = dropdown; return this; },
          requireDate() { this.date = true; return this; },
          setAllowInvalid(v) { this.allowInvalid = v; return this; },
          build() { return this; }
        };
      }
    },
    MailApp: {sendEmail(...args) {
      if (env.failMail) throw Error('not authorized');
      env.mails.push(args);
    }},
    ContentService: {MimeType: {JSON: 'application/json'}, createTextOutput: body =>
      ({setMimeType(value) { assert.equal(value, 'application/json'); return body; }})}
  });
  vm.runInContext(code, context);
  const envelope = (r = record, extra = {}) => {
    const payload = JSON.stringify({v: 1, ts: Date.now(), record: r, ...extra});
    return {payload, signature: crypto.createHmac('sha256', props.INBOX_SECRET).update(payload).digest('hex')};
  };
  const post = (body = envelope()) => JSON.parse(context.doPost({
    postData: {contents: typeof body === 'string' ? body : JSON.stringify(body)}
  }));
  return { env, props, record, envelope, post, setup: context.setupInbox };
}

test('owner setup only; existing tabs are not rewritten, schema mismatch is closed', () => {
  const {env, post, setup} = fixture();
  assert.deepEqual(post(), {ok:false});
  assert.equal(env.sheets, 0);
  setup(); setup();
  assert.equal(env.sheets, 1);
  assert.deepEqual(env.rules[3].list, ['未対応','返信済み','見積もり中','商談中','受注','見送り','迷惑']);
  assert.equal(env.rules[3].dropdown, true);
  assert.equal(env.rules[3].allowInvalid, false);
  assert.equal(env.rules[4].date, true);
  assert.equal(env.rules[4].allowInvalid, false);
  assert.equal(env.formats[4], 'yyyy-mm-dd');
  env.rows[0][3] = '別の列';
  assert.throws(setup);
  assert.deepEqual(post(), {ok:false});
  assert.equal(env.rows.length, 1);
  assert.equal(env.locked, false);
});

test('authenticated UTF-8 receipt, safe text, owner-only notice and replay without edits', () => {
  const {record, props, post, setup, env, envelope} = fixture();
  setup();
  assert.deepEqual(post(), {ok:true,id:record.id});
  assert.equal(env.flushes, 2);
  const row = env.rows[1];
  assert.deepEqual(row.slice(0, 5), [record.id, '2026-12-23 12:34:56','未対応','','']);
  assert.equal(row[5], "'" + record.name);
  assert.equal(row[11], "'" + record.message);
  assert.equal(row[12], '同意済み');
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0][0], props.INBOX_NOTIFY_TO);
  for (const val of [record.name, record.email, record.message, record.id, props.INBOX_SECRET])
    assert.equal(env.mails[0].join(' ').includes(val), false);
  row[2] = '受注'; row[4] = 'owner note';
  assert.deepEqual(post(envelope(record, {ts:Date.now()-1000})), {ok:true,id:record.id});
  assert.deepEqual(post(envelope({...record,message:'different'})), {ok:false});
  assert.equal(env.rows.length, 2);
  assert.equal(env.rows[1][2], '受注');
  assert.equal(env.rows[1][4], 'owner note');
  assert.equal(env.mails.length, 1);
  const next = {...record,id:crypto.randomUUID(),name:'',message:'別のご相談'};
  assert.deepEqual(post(envelope(next)), {ok:true,id:next.id});
  assert.equal(env.maxRows, 3);
  assert.equal(env.rows.length, 3);
});

test('forged, stale, malformed and unexpected values do not touch the spreadsheet', () => {
  const {env, record, setup, props, post, envelope} = fixture();
  setup();
  const valid = envelope();
  for (const body of [
    '', '{', null, {}, 'x'.repeat(65537), {...valid,signature:'0'.repeat(64)},
    {...valid,payload:valid.payload+' '}, {...valid,signature:valid.signature.toUpperCase()},
    envelope(record,{ts:Date.now()-400000}), envelope(record,{ts:Date.now()+400000}),
    envelope(record,{v:2}), envelope(record,{ts:'invalid'}), envelope({...record,id:'invalid'}),
    envelope({...record,email:'to@example.invalid,b@example.invalid'}), envelope({...record,email:''}),
    envelope({...record,message:'  '}), envelope({...record,consent:false}),
    envelope({...record,message:'x'.repeat(5001)}), envelope({...record,work:12}),
    envelope({...record,notify:'someone@example.invalid'})
  ]) assert.deepEqual(post(body), {ok:false});
  props.INBOX_SECRET = 'short';
  assert.deepEqual(post(), {ok:false});
  assert.equal(env.reads, 1);
  assert.equal(env.rows.length, 1);
  assert.equal(env.mails.length, 0);
});

test('failed locks, writes or flushes never acknowledge; missing or broken mail never causes loss', () => {
  for (const failure of ['locked', 'failWrite', 'failFlush','failMail','noMail']) {
    const {env, setup, post, record, props} = fixture();
    setup(); env[failure] = true;
    if (failure === 'noMail') delete props.INBOX_NOTIFY_TO;
    const accepted = failure === 'failMail' || failure === 'noMail';
    assert.deepEqual(post(), accepted ? {ok:true,id:record.id} : {ok:false});
    assert.equal(env.locked, failure === 'locked');
    assert.equal(env.mails.length, 0);
    if (accepted) assert.equal(env.rows.length, 2);
  }
});
