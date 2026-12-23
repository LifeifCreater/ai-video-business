// Standalone Apps Script, installed by the owner. Never share the spreadsheet or
// the script with respondents. Only setupInbox() may create the inbox tab.
const INBOX_TAB_ = 'サイト相談';
const INBOX_HEADERS_ = [
  '受付ID', '受付日時（日本時間）', '対応状況', '次回対応日', '対応メモ',
  'お名前・会社名', 'メールアドレス', '用途', 'ご予算', '参考作品',
  '希望の長さ', '相談内容', 'プライバシーポリシー同意', '重複確認用（編集不可）'
];
const INBOX_STATES_ = ['未対応', '返信済み', '見積もり中', '商談中', '受注', '見送り', '迷惑'];
const INBOX_FIELDS_ = ['name', 'email', 'purpose', 'budget', 'work', 'duration', 'message'];

function inboxConfig_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('INBOX_SHEET_ID');
  const secret = props.getProperty('INBOX_SECRET');
  const notify = props.getProperty('INBOX_NOTIFY_TO') || '';
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id) || !secret || !/^[!-~]{32,}$/.test(secret) ||
      (notify && !inboxEmail_(notify))) throw new Error('Check inbox script properties.');
  return { id, secret, notify };
}

function inboxEmail_(value) {
  return value.length <= 320 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);
}

function inboxSchema_(sheet) {
  if (!sheet || sheet.getLastColumn() !== INBOX_HEADERS_.length) return false;
  const header = sheet.getRange(1, 1, 1, INBOX_HEADERS_.length).getValues()[0];
  return INBOX_HEADERS_.every((label, i) => header[i] === label);
}

function inboxRules_(sheet, first, count) {
  const stateRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(INBOX_STATES_, true).setAllowInvalid(false).build();
  const dateRule = SpreadsheetApp.newDataValidation()
    .requireDate().setAllowInvalid(false).build();
  sheet.getRange(first, 3, count, 1).setDataValidation(stateRule);
  sheet.getRange(first, 4, count, 1).setNumberFormat('yyyy-mm-dd').setDataValidation(dateRule);
  sheet.getRange(first, 5, count, 10).setNumberFormat('@').setWrap(true);
  sheet.getRange(first, 1, count, 2).setNumberFormat('@');
}

// Run manually once in an approved, owner-only spreadsheet. Re-running on a
// known tab is a no-op; never repair, clear or repurpose another sheet.
function setupInbox() {
  const config = inboxConfig_();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const book = SpreadsheetApp.openById(config.id);
    const existing = book.getSheetByName(INBOX_TAB_);
    if (existing) {
      if (!inboxSchema_(existing)) throw new Error('Unexpected inbox columns. No changes made.');
      return;
    }
    const sheet = book.insertSheet(INBOX_TAB_);
    inboxRules_(sheet, 2, sheet.getMaxRows() - 1);
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(2, 170);
    sheet.setColumnWidth(5, 230);
    sheet.setColumnWidth(7, 230);
    sheet.setColumnWidth(12, 350);
    sheet.hideColumns(INBOX_HEADERS_.length);
    const heading = sheet.getRange(1, 1, 1, INBOX_HEADERS_.length);
    heading.setBackground('#1f2937').setFontColor('#ffffff').setFontWeight('bold');
    heading.setValues([INBOX_HEADERS_]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function inboxHex_(bytes) {
  return bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

function inboxRead_(body, secret) {
  if (typeof body !== 'string' || body.length > 65536) return null;
  const envelope = JSON.parse(body);
  if (!envelope || typeof envelope.payload !== 'string' ||
      typeof envelope.signature !== 'string' || !/^[0-9a-f]{64}$/.test(envelope.signature)) return null;
  const expected = inboxHex_(Utilities.computeHmacSha256Signature(
    envelope.payload, secret, Utilities.Charset.UTF_8));
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= expected.charCodeAt(i) ^ envelope.signature.charCodeAt(i);
  if (diff !== 0) return null;
  const data = JSON.parse(envelope.payload);
  if (!data || data.v !== 1 || !Number.isSafeInteger(data.ts) ||
      Math.abs(Date.now() - data.ts) > 300000) return null;
  const r = data.record;
  if (!r || typeof r.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(r.id) ||
      r.consent !== true || Object.keys(r).length !== INBOX_FIELDS_.length + 2) return null;
  for (const key of INBOX_FIELDS_) {
    const value = r[key];
    const limit = key === 'message' ? 5000 : key === 'email' ? 320 : 256;
    if (typeof value !== 'string' || value.length > limit ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) ||
        (key !== 'message' && /[\r\n\t]/.test(value))) return null;
  }
  return r.message.trim() && inboxEmail_(r.email) ? r : null;
}

function inboxText_(value) {
  // Keep leading apostrophes literal and neutralize spreadsheet formula prefixes.
  return /^[\s\u200b]*[=+@'\-]/.test(value) || /^[\t\n\r]/.test(value) ? "'" + value : value;
}

function inboxStore_(config, r) {
  const fields = INBOX_FIELDS_.map(key => r[key]);
  const digest = inboxHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify([r.id, ...fields, r.consent]), Utilities.Charset.UTF_8));
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return null;
  try {
    const sheet = SpreadsheetApp.openById(config.id).getSheetByName(INBOX_TAB_);
    if (!inboxSchema_(sheet)) return null;
    const last = sheet.getLastRow();
    if (last > 1) {
      const matches = sheet.getRange(2, 1, last - 1, 1).createTextFinder(r.id)
        .matchEntireCell(true).matchCase(true).useRegularExpression(false).findAll();
      if (matches.length) {
        if (matches.length !== 1 ||
            sheet.getRange(matches[0].getRow(), INBOX_HEADERS_.length).getValue() !== digest) return null;
        return 'duplicate';
      }
    }
    const row = last + 1;
    if (row > sheet.getMaxRows()) sheet.insertRowsAfter(last, 1);
    inboxRules_(sheet, row, 1);
    const time = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm:ss');
    const values = [r.id, time, INBOX_STATES_[0], '', '', ...fields.map(inboxText_), '同意済み', digest];
    sheet.getRange(row, 1, 1, values.length).setValues([values]);
    SpreadsheetApp.flush();
    const written = sheet.getRange(row, 1, 1, values.length).getValues()[0];
    if (written[0] !== r.id || written[values.length - 1] !== digest) return null;
    return 'created';
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  let reply = { ok: false };
  try {
    const config = inboxConfig_();
    const r = inboxRead_(e.postData.contents, config.secret);
    const status = r && inboxStore_(config, r);
    if (status) {
      reply = { ok: true, id: r.id };
      if (status === 'created' && config.notify) {
        try {
          MailApp.sendEmail(config.notify, 'FRAMEPACT｜新しいご相談',
            '非公開の管理シート「サイト相談」で未対応のご相談をご確認ください。');
        } catch (_) { /* A notification failure must never undo an accepted inquiry. */ }
      }
    }
  } catch (_) { /* Do not log or echo rejected requests, keys or service errors. */ }
  return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON);
}
