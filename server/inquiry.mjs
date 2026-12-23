// Only the explicitly enabled production origins can accept inquiries.
const origins = new Set(['https://framepact.jp','https://www.framepact.jp']);
const choices = {
  purpose: ['', '商品・サービス紹介', '企業PR', '採用', '研修・教育', '広告・SNS', '展示会・イベント', 'MV・お祝い', 'その他'],
  duration: ['', '30秒以内', '60秒以内', '60秒を超える映像'],
  work: ['', 'スキンケアブランドの世界観', '災害時の行動を伝える研修映像', 'FRAMEPACT ショーリール',
    '女騎士が開く、重い扉。', '光の道と、金色の龍。', '誕生日が、ニュースになる。'],
  budget: ['', '15万円未満', '15万〜30万円未満', '30万〜50万円未満', '50万円以上']
};
const encoder = new TextEncoder();
const MAX_BYTES = 24576;
function json(obj, status = 200) {
  return Response.json(obj, {status, headers: {
    'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",
    'X-Robots-Tag':'noindex', 'Referrer-Policy':'no-referrer'
  }});
}
function enabled(env) {
  return env.INBOX_ENABLED === '1' && typeof env.INQUIRY_RATE?.limit === 'function'
    && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(env.INBOX_URL || '')
    && /^[!-~]{32,}$/.test(env.INBOX_SECRET || '');
}

async function readLimited(request) {
  if (!request.body || Number(request.headers.get('content-length')) > MAX_BYTES) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(MAX_BYTES);
  let n = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    if (n + value.byteLength > MAX_BYTES) { await reader.cancel(); return null; }
    buffer.set(value,n);
    n += value.byteLength;
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,n)));
}
function valid(x) {
  if (!x || Object.keys(x).length !== 10 || x.website !== '' || x.consent !== true ||
      typeof x.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x.id)) return false;
  for (const [key,values] of Object.entries(choices)) if (!values.includes(x[key])) return false;
  for (const [key,limit] of [['email',254],['message',3000],['name',100]]) {
    if (typeof x[key] !== 'string' || x[key].length > limit ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x[key]) ||
        (key !== 'message' && /[\r\n\t]/.test(x[key]))) return false;
  }
  return !!x.message.trim() && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x.email);
}

async function save(record, env) {
  const payload = JSON.stringify({v:1,ts:Date.now(),record});
  const key = await crypto.subtle.importKey('raw',encoder.encode(env.INBOX_SECRET),
    {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes = await crypto.subtle.sign('HMAC',key,encoder.encode(payload));
  const signature = Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,'0')).join('');
  const signal = AbortSignal.timeout(18000);
  let res = await fetch(env.INBOX_URL,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({payload,signature}),redirect:'manual',signal
  });
  // ContentService redirects to a one-use response. Never forward the POST body.
  if (res.status === 302 || res.status === 303) {
    const redirect = new URL(res.headers.get('location'));
    if (redirect.origin !== 'https://script.googleusercontent.com' || redirect.username || redirect.password) return false;
    res = await fetch(redirect.href,{method:'GET',redirect:'error',signal});
  }
  if (!res.ok || res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return false;
  const ack = await res.json();
  return ack?.ok === true && ack.id === record.id;
}
export default {
  async fetch(req,env) {
    const url = new URL(req.url);
    if (url.pathname !== '/api/inquiries') return env.ASSETS.fetch(req);
    const active = origins.has(url.origin) && enabled(env);
    if (req.method === 'GET') return json({enabled:active});
    if (req.method !== 'POST') return json({ok:false},405);
    if (!active) return json({ok:false},503);
    if (url.search || req.headers.get('origin') !== url.origin ||
        (req.headers.has('sec-fetch-site') && req.headers.get('sec-fetch-site') !== 'same-origin')) return json({ok:false},403);
    if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json({ok:false},415);
    try {
      const ip = req.headers.get('cf-connecting-ip');
      if (!ip || !(await env.INQUIRY_RATE.limit({key:ip})).success) return json({ok:false},429);
      const data = await readLimited(req).catch(()=>null);
      if (!valid(data)) return json({ok:false},400);
      const {website,...record} = data;
      if (await save(record,env)) return json({ok:true,id:record.id},201);
    } catch { /* Never log contact details, endpoint URLs or upstream exceptions. */ }
    return json({ok:false},502);
  }
};
