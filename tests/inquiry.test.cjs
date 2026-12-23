'use strict';
// All traffic, rate limit calls and Apps Script inputs below are synthetic and local.
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHmac, randomBytes, randomUUID} = require('node:crypto');
const {readFileSync, readdirSync} = require('node:fs');
const {resolve} = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(resolve(__dirname, '..', file), 'utf8');
const HOME = 'https://framepact.jp';
const SCRIPT = 'https://script.google.com/macros/s/fictional-inbox/exec';
const REDIRECT = 'https://script.googleusercontent.com/macros/echo?temporary=fictional';
const IP = '192.0.2.9';
const data = {id:randomUUID(), name:'架空の制作担当', email:'test@example.invalid',
  message:'展示会の相談です。\n🎥', work:'光の道と、金色の龍。', duration:'30秒以内',
  budget:'15万〜30万円未満', purpose:'企業PR', consent:true, website:''};
const receipt = {ok:true,id:data.id};
let worker;
test.before(async () => { worker = (await import('../server/inquiry.mjs')).default; });

function fixture(t) {
  const calls = [], keys = [], responses = [];
  const env = {INBOX_ENABLED:'1', INBOX_SECRET:randomBytes(32).toString('hex'), INBOX_URL:SCRIPT,
    INQUIRY_RATE:{async limit(arg){keys.push(arg); return {success:true};}}};
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({url,init});
    const next = responses.shift();
    if (!(next instanceof Response)) throw next || Error('Unexpected fetch');
    return next;
  });
  async function request(expected, {origin=HOME, method='POST', headers={}, suffix='', body=JSON.stringify(data),
                                  config={}, response={ok:false}}={}) {
    const h = new Headers({origin, 'content-type':'application/json; charset=utf-8',
      'sec-fetch-site':'same-origin','cf-connecting-ip':IP});
    for (const [k,v] of Object.entries(headers)) v === null ? h.delete(k) : h.set(k,v);
    const req = new Request(origin+'/api/inquiries'+suffix, {method,headers:h,
      body:method==='POST'?body:undefined});
    const res = await worker.fetch(req, {...env, ...config});
    assert.equal(res.status,expected);
    assert.equal(res.headers.get('Cache-Control'),'no-store');
    assert.equal(res.headers.get('X-Content-Type-Options'),'nosniff');
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
    assert.deepEqual(await res.json(),response);
  }
  return {env,request,keys,calls,responses};
}

test('static routes pass through, only configured production hosts advertise a receiver', async t => {
  const {request,calls,keys} = fixture(t);
  const page = new Request(HOME + '/corporate-pr-video.html');
  const asset = new Response('local fixture');
  assert.equal(await worker.fetch(page,{ASSETS:{fetch:r=>r===page && asset}}),asset);
  for (const config of [{INBOX_ENABLED:undefined},{INBOX_ENABLED:true},{INBOX_SECRET:'short'},
    {INQUIRY_RATE:{}},{INBOX_URL:SCRIPT+'.invalid'},{INBOX_URL:SCRIPT+'?hidden=x'},
    {INBOX_URL:'https://script.google.com.example.invalid/macros/s/test/exec'}]) {
    await request(200,{method:'GET',config,response:{enabled:false}});
    await request(503,{config});
  }
  for (const origin of ['https://preview.example.invalid','http://framepact.jp','https://framepact.jp:8080']) {
    await request(200,{origin,method:'GET',response:{enabled:false}});
    await request(503,{origin});
  }
  for (const origin of [HOME,'https://www.framepact.jp'])
    await request(200,{origin,method:'GET',response:{enabled:true}});
  assert.deepEqual([keys.length,calls.length],[0,0]);
});

test('same-origin, exact JSON and per-client rate gates precede forwarding', async t => {
  const {request,keys,calls} = fixture(t);
  for (const method of ['PUT','DELETE','OPTIONS','HEAD']) await request(405,{method});
  for (const headers of [{origin:null},{origin:'null'},{origin:HOME+'.example.invalid'},
    {origin:'https://www.framepact.jp'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'}])
    await request(403,{headers});
  await request(403,{suffix:'?test=x'});
  for (const mime of ['text/plain','application/jsonp','application/x-www-form-urlencoded',null])
    await request(415,{headers:{'content-type':mime}});
  await request(429,{headers:{'cf-connecting-ip':null,'x-forwarded-for':IP}});
  assert.equal(keys.length,0);
  await request(429,{config:{INQUIRY_RATE:{limit:async opt=>{keys.push(opt);return {success:false};}}}});
  assert.deepEqual(keys,[{key:IP}]);
  await request(502,{config:{INQUIRY_RATE:{limit:async ()=>{throw Error(data.email);}}}});
  assert.equal(calls.length,0);
});

test('invalid fields, non-UTF8 and excessive bytes with or without a reliable Content-Length are rejected', async t => {
  const {request,calls} = fixture(t);
  for (const invalid of [{id:'bad'},{id:42},{consent:false},{consent:'true'},{website:'filled'},
    {email:'a@invalid'},{email:'a@b.invalid\nCc: b@c.invalid'},{email:'a,b@example.invalid'},
    {email:'a'.repeat(243)+'@example.invalid'},{name:'na\tme'},{name:'x'.repeat(101)},
    {message:' \n\t'},{message:'a\u0000b'},{message:'あ'.repeat(3001)},{message:{}},
    {purpose:'made-up'},{duration:30},{work:['mv-2']},{budget:'arbitrary'},
    {work:undefined},{notifyTo:'other@example.invalid'}])
    await request(400,{body:JSON.stringify({...data,...invalid})});
  for (const body of [null,'{','null','[]','{}',Buffer.from([0xff,0xfe]),' '.repeat(24576)+JSON.stringify(data)])
    await request(400,{body});
  await request(400,{headers:{'content-length':'24577'}});
  await request(400,{headers:{'content-length':'1'},body:' '.repeat(24576)+JSON.stringify(data)});
  assert.equal(calls.length,0);
});

test('real worker envelope interoperates with Apps Script UTF-8 reader; tamper and stale reads fail', async t => {
  const {request,calls,responses,env,keys} = fixture(t);
  responses.push(Response.json({...receipt,extra:data.email}));
  await request(201,{response:receipt,headers:{cookie:'private=fixture','sec-fetch-site':null}});
  assert.deepEqual(keys,[{key:IP}]);
  assert.equal(calls.length,1);
  const [{url,init}] = calls;
  assert.equal(url,SCRIPT);
  assert.equal(init.method,'POST');
  assert.equal(init.redirect,'manual');
  assert.deepEqual([...new Headers(init.headers)],[['content-type','application/json']]);
  assert.ok(init.signal instanceof AbortSignal);
  assert.ok(!init.body.includes(env.INBOX_SECRET) && !init.body.includes(IP));
  const ctx = vm.createContext({Date:{now:()=>Date.now()}, Utilities:{Charset:{UTF_8:'utf8'},
    computeHmacSha256Signature:(payload,key,enc)=>
      Array.from(new Int8Array(createHmac('sha256',key).update(payload,enc).digest()))}});
  vm.runInContext(read('server/inbox.gs'),ctx);
  const {website,...record} = data;
  const parse = body => ctx.inboxRead_(body,env.INBOX_SECRET);
  assert.deepEqual({...parse(init.body)},record);
  assert.equal(parse(init.body.replace(data.email,'changed@example.invalid')),null);
  const {payload} = JSON.parse(init.body);
  for (const skew of [-300001,300001]) {
    ctx.Date.now = () => JSON.parse(payload).ts + skew;
    assert.equal(parse(init.body),null);
  }
});

test('only one trusted ContentService redirect; GET never forwards body, headers or credentials', async t => {
  const {request,calls,responses} = fixture(t);
  for (const status of [302,303]) {
    responses.push(Response.redirect(REDIRECT,status), Response.json(receipt));
    await request(201,{origin:'https://www.framepact.jp',response:receipt});
    const [first,follow] = calls.splice(0);
    assert.equal(first.url,SCRIPT);
    assert.equal(follow.url,REDIRECT);
    assert.deepEqual(follow.init,{method:'GET',redirect:'error',signal:first.init.signal});
  }
  for (const location of ['https://example.invalid/', 'http://script.googleusercontent.com/',
    'https://script.googleusercontent.com.example.invalid/', 'https://script.googleusercontent.com:444/',
    'https://user:pass@script.googleusercontent.com/', '/relative', null]) {
    responses.push(new Response(null,{status:302,headers:location?{location}:{}}));
    await request(502);
    assert.equal(calls.splice(0).length,1);
  }
  for (const status of [301,307,308]) {
    responses.push(Response.redirect(REDIRECT,status));
    await request(502);
    assert.equal(calls.splice(0).length,1);
  }
});

test('wrong, malformed, failed or timed-out acknowledgements never return success or leak errors', async t => {
  const {request,responses,calls,env} = fixture(t);
  const log = ['error','warn','log'].map(level=>t.mock.method(console,level,()=>{}));
  for (const reply of [Response.json({ok:true,id:randomUUID()}),Response.json({ok:'true',id:data.id}),
    Response.json({ok:false,id:data.id}), Response.json({ok:true}), Response.json(null),
    new Response(JSON.stringify(receipt),{headers:{'Content-Type':'text/html'}}),
    new Response('{',{headers:{'Content-Type':'application/json'}}),
    Response.json(receipt,{status:500}),new Error(env.INBOX_SECRET+' '+data.email),
    new DOMException('timed out','TimeoutError')]) {
    responses.push(reply);
    await request(502);
    assert.equal(calls.splice(0).length,1);
  }
  assert.ok(log.every(fn=>fn.mock.callCount()===0));
});

test('public consultation pages share one lazy Google intake without activating the private API', () => {
  const url = read('index.html').match(/href="(https:\/\/docs\.google\.com\/forms\/[^"]+)"/)[1];
  let pages = 0;
  for (const file of readdirSync(resolve(__dirname, '..')).filter(f=>f.endsWith('.html'))) {
    const source = read(file);
    assert.doesNotMatch(source, /<script\b[^>]*\bdata-inbox\b/i, file);
    assert.doesNotMatch(source, /<iframe\b[^>]*docs\.google\.com\/forms/i, file);
    if (file==='privacy.html' || !source.includes('href="'+url+'"')) continue;
    assert.equal((source.match(/<script\b[^>]*src="\/framepact-contact\.js[?"]/g)||[]).length,1,file);
    assert.equal((source.match(/<link\b[^>]*href="\/framepact-contact\.css[?"]/g)||[]).length,1,file);
    pages++;
  }
  assert.ok(pages>=39);
  assert.match(read('_headers'),/frame-src [^;]*https:\/\/docs\.google\.com\/forms\//);
});

test('inquiry analytics allowlist stages and work IDs, not form values or double-counted outbound clicks', () => {
  const handlers = {};
  const window = {dataLayer:[]};
  const document = {referrer:'',head:{appendChild(){}},createElement:()=>({}),
    addEventListener:(key,fn)=>{handlers[key]=fn;}};
  const ctx = {window,document,URL,URLSearchParams,location:{origin:HOME,hostname:'framepact.jp',pathname:'/',search:''}};
  Object.defineProperty(ctx,'gtag',{get:()=>window.gtag});
  vm.runInNewContext(read('framepact-analytics.js'),ctx);
  const href = read('index.html').match(/href="(https:\/\/docs\.google\.com\/forms\/[^"]+)"/)[1];
  handlers.click({defaultPrevented:true,target:{closest:()=>({href})}});
  const stages = ['inquiry_open','inquiry_start','inquiry_error','inquiry_saved'];
  for (const stage of [...stages,'generate_lead','inquiry_unknown',data.message]) {
    handlers['framepact:inquiry']({detail:{...data,stage,portfolioId:'mv-2',placement:'homepage_card'}});
  }
  handlers['framepact:inquiry']({detail:{stage:'inquiry_open',portfolioId:data.email,placement:data.message}});
  const events = window.dataLayer.filter(row=>row[0]==='event');
  assert.deepEqual(events.map(row=>row[1]),[...stages,'inquiry_open']);
  assert.equal(events[0][2].portfolio_id,'mv-2');
  assert.equal(events[0][2].cta_location,'homepage_card');
  assert.ok(events.every(row=>row[2].contact_channel==='website'));
  handlers['framepact:google-form-open']({detail:{...data,portfolioId:'mv-2',placement:'homepage_card'}});
  handlers.click({target:{closest:()=>({href,classList:{contains:k=>k==='fp-direct'}})}});
  const embed = window.dataLayer.filter(row=>row[0]==='event').slice(events.length);
  assert.deepEqual(embed.map(row=>row[1]),['contact_form_click']);
  assert.equal(embed[0][2].contact_channel,'google_forms_embed');
  assert.equal(embed[0][2].portfolio_id,'mv-2');
  for (const marker of [data.id,data.name,data.email,data.message,data.work,data.budget])
    assert.ok(!JSON.stringify(window.dataLayer).includes(marker));
});
