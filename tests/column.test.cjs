'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const index=fs.readFileSync('column.html','utf8');
const release=JSON.parse(fs.readFileSync('writing/releases/columns-20261031.json','utf8'));
function graphs(text){return [...text.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap(m=>{const x=JSON.parse(m[1]);return x['@graph']||[x];});}
test('all 33 article links are in HTML and initially readable without JS',()=>{
 const cards=[...index.matchAll(/<a\b[^>]*class="article-card"[^>]*>/g)].map(m=>m[0]);
 assert.equal(cards.length,33);
 cards.forEach(c=>assert.doesNotMatch(c,/\bhidden\b/));
 assert.match(index,/id="column-search"/);assert.match(index,/id="column-category"/);
 assert.match(index,/id="column-all"/);assert.match(index,/data-column-controls hidden/);
});
test('five reviewed sources have real HTML, correct metadata and current publication dates',()=>{
 assert.equal(release.articles.length,5);
 for(const a of release.articles){
  const text=fs.readFileSync(a.url.slice(1),'utf8');
  assert.ok(index.includes('href="'+a.url+'"'),a.id);
  assert.ok(fs.readFileSync('sitemap.xml','utf8').includes('https://framepact.jp'+a.url));
  const article=graphs(text).find(x=>x['@type']==='Article');
  assert.equal(article.headline,a.title);assert.equal(article.datePublished,'2026-10-31');
  assert.equal(article.dateModified,'2026-10-31');
  assert.ok(text.includes('href="https://framepact.jp'+a.url+'"'));
  assert.equal((text.match(/<h1\b/g)||[]).length,1);
  assert.doesNotMatch(text,/編集管理メモ|原稿管理情報|title案|description案|writing\/inbox/);
  assert.match(text,/class="table-wrap"/);assert.match(text,/class="related-card"/);
  assert.match(text,/id="contact"/);
 }
});
test('public HTML and shared navigation have no note promotion links or profile references',()=>{
 for(const name of [...fs.readdirSync('.').filter(p=>/\.(html|js)$/.test(p)),'templates/article-social.html','_redirects']){
  assert.doesNotMatch(fs.readFileSync(name,'utf8'),/https?:\/\/(?:www\.)?note\.com\b/i,name);
 }
});
test('progressive filtering is local and hidden cards cannot override the hidden attribute',()=>{
 const js=fs.readFileSync('framepact-column.js','utf8');
 assert.match(js,/step=6/);assert.match(js,/function fallback/);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|sendBeacon|gtag\(/);
 const css=fs.readFileSync('framepact-column.css','utf8');
 assert.match(css,/\.article-card\[hidden\]/);assert.match(css,/display:none!important/);
});


test('December 7 approved articles are discoverable with canonical metadata and intact contact links',()=>{
 for (const [stem,category,cta] of [['training-video-outsourcing-preparation','training','training-video'],['recruitment-video-facts-materials-ai','planning','recruit-video']]) {
 const file=stem+'.html', text=fs.readFileSync(file,'utf8');
 assert.ok(index.includes('data-category="'+category+'" href="/'+file+'"'));
 assert.ok(fs.readFileSync('sitemap.xml','utf8').includes('<loc>https://framepact.jp/'+file+'</loc>'));
 const article=graphs(text).find(x=>x['@type']==='Article');
 assert.equal(article.datePublished,'2026-12-07');
 assert.equal(article.headline,text.match(/<h1[^>]*>([^<]+)<\/h1>/)[1]);
 assert.equal((text.match(/<h1\b/g)||[]).length,1);
 assert.ok(text.includes('href="/'+cta+'.html"'));
 assert.ok(text.includes('id="contact"')); assert.equal((text.match(/class="related-card"/g)||[]).length,2);
 const ids=[...text.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const m of text.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),m[1]);
 }
});


test('December 13 columns have matching metadata, discoverability and intact CTA',()=>{
 for (const [stem,category,cta] of [["ai-video-production-timeline","planning","corporate-ai-video"],["corporate-pr-scene-material-matrix","planning","corporate-pr-video"],["gpt-6-3-astra-video-workflows","materials","corporate-ai-video"]]) {
 const file=stem+'.html', text=fs.readFileSync(file,'utf8');
 assert.ok(index.includes('data-category="'+category+'" href="/'+file+'"'));
 assert.ok(fs.readFileSync('sitemap.xml','utf8').includes('<loc>https://framepact.jp/'+file+'</loc>'));
 const article=graphs(text).find(x=>x['@type']==='Article');
 assert.equal(article.datePublished,'2026-12-13');
 assert.equal(article.headline,text.match(/<h1[^>]*>([^<]+)<\/h1>/)[1]);
 assert.equal((text.match(/<h1\b/g)||[]).length,1);
 assert.ok(text.includes('href="/'+cta+'.html"'));
 assert.ok(text.includes('id="contact"'));assert.equal((text.match(/class="related-card"/g)||[]).length,2);
 const ids=[...text.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const m of text.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.doesNotMatch(text,/編集管理メモ|原稿管理情報|writing\/inbox/);
 }
});


test('December 20 columns have matching metadata, discoverability and intact CTA',()=>{
 for (const [stem,category,cta] of [["corporate-pr-video-kpi-design","planning","corporate-pr-video"],["exhibition-video-playback-specification","planning","exhibition-video"]]) {
 const file=stem+'.html', text=fs.readFileSync(file,'utf8');
 assert.ok(index.includes('data-category="'+category+'" href="/'+file+'"'));
 assert.ok(fs.readFileSync('sitemap.xml','utf8').includes('<loc>https://framepact.jp/'+file+'</loc>'));
 const article=graphs(text).find(x=>x['@type']==='Article');
 assert.equal(article.datePublished,'2026-12-20');
 assert.equal(article.headline,text.match(/<h1[^>]*>([^<]+)<\/h1>/)[1]);
 assert.equal((text.match(/<h1\b/g)||[]).length,1);
 assert.ok(text.includes('href="/'+cta+'.html"'));
 assert.ok(text.includes('id="contact"'));assert.equal((text.match(/class="related-card"/g)||[]).length,2);
 const ids=[...text.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const m of text.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.doesNotMatch(text,/編集管理メモ|原稿管理情報|writing\/inbox/);
 }
});

test('celebration articles expose matching FAQs, individual quotes and the site inquiry dialog',()=>{
 const base='https://framepact.jp/';
 const sitemap=fs.readFileSync('sitemap.xml','utf8');
 const contact=fs.readFileSync('framepact-contact.js','utf8').match(/const fallback = '([^']+)'/)[1];
 assert.ok(index.includes('<option value="celebration">結婚式・卒業式</option>'));
 for(const file of ['wedding-movie.html','graduation-movie.html']){
  const text=fs.readFileSync(file,'utf8');
  assert.ok(index.includes('data-category="celebration" href="/'+file+'"'));
  assert.ok(sitemap.includes('<loc>'+base+file+'</loc>'));
  const graph=graphs(text), article=graph.find(x=>x['@type']==='Article');
  assert.equal(article.datePublished,'2026-12-25');
  assert.equal(article.mainEntityOfPage['@id'],base+file+'#webpage');
  assert.equal(article.headline,text.match(/<h1[^>]*>([^<]+)<\/h1>/)[1]);
  assert.ok(text.includes('<link rel="canonical" href="'+base+file+'">'));
  const questions=graph.find(x=>x['@type']==='FAQPage').mainEntity;
  assert.ok(questions.length>=2);
  for(const item of questions){
   assert.ok(text.includes('<h3>'+item.name+'</h3>'));
   assert.ok(text.includes('<p>'+item.acceptedAnswer.text+'</p>'));
  }
  assert.ok(text.includes('<a class="cta-button" href="'+contact+'"'));
  assert.ok(text.includes('src="/framepact-contact.js?'));
  assert.ok(text.includes('href="/mv-portfolio.html#mv-3"'));
  assert.ok(text.includes('個別にお見積もり'));
  assert.doesNotMatch(text,/coconala\.com|(?:15|30|45)万円〜|data-inbox/);
 }
});

test('December 27 worksheets have matching article metadata, unique links and one service CTA',()=>{
 const sitemap=fs.readFileSync('sitemap.xml','utf8'), redirects=fs.readFileSync('_redirects','utf8');
 for (const [stem,category,cta] of [['ai-video-character-consistency','materials','corporate-ai-video'],['training-video-acceptance-pilot','training','training-video']]) {
  const file=stem+'.html', url='https://framepact.jp/'+file, text=fs.readFileSync(file,'utf8');
  assert.equal(index.split('data-category="'+category+'" href="/'+file+'"').length,2);
  assert.equal(sitemap.split('<loc>'+url+'</loc>').length,2);
  const graph=graphs(text), article=graph.find(x=>x['@type']==='Article');
  assert.equal(article.datePublished,'2026-12-27');
  assert.equal(article.dateModified,article.datePublished);
  assert.equal(article.mainEntityOfPage['@id'],url+'#webpage');
  assert.equal(graph.find(x=>x['@type']==='WebPage').url,url);
  assert.equal(graph.find(x=>x['@type']==='BreadcrumbList').itemListElement.at(-1).item,url);
  assert.equal(article.headline,text.match(/<h1[^>]*>([^<]+)<\/h1>/)[1]);
  assert.ok(text.includes('<link rel="canonical" href="'+url+'">'));
  assert.ok(text.includes('<meta property="og:url" content="'+url+'">'));
  assert.ok(text.includes('class="cta-button" href="/'+cta+'.html"'));
  assert.equal((text.match(/class="cta-button"/g)||[]).length,1);
  assert.match(text,/記入用）<\/caption>/);
  assert.ok(text.includes('id="contact"'));
  for(const alias of ['','/','/index.html'])assert.ok(redirects.split('\n').includes('/'+stem+alias+' /'+file+' 301'));
  const ids=[...text.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const m of text.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),m[1]);
  for(const m of text.matchAll(/href="\/([^"#?]+\.html)"/g))assert.ok(fs.existsSync(m[1]),m[1]);
 }
});

test('AI video lab comparison has one index entry, matching metadata and canonical routes',()=>{
 const stem='ai-video-generator-comparison', file=stem+'.html', url='https://framepact.jp/'+file;
 const text=fs.readFileSync(file,'utf8'), article=graphs(text).find(x=>x['@type']==='Article');
 assert.ok(index.includes('<option value="lab">FRAMEPACT AI動画研究室</option>'));
 assert.equal(index.split('data-category="lab" href="/'+file+'"').length,2);
 assert.equal(article.datePublished,'2027-01-02');
 assert.equal(article.headline,text.match(/<h1[^>]*>(.*?)<\/h1>/)[1].replace(/<[^>]+>/g,''));
 assert.ok(index.includes('<span class="article-card-title">'+article.headline+'</span>'));
 assert.ok(text.includes('<link rel="canonical" href="'+url+'">'));
 assert.equal(fs.readFileSync('sitemap.xml','utf8').split('<loc>'+url+'</loc>').length,2);
 const redirects=fs.readFileSync('_redirects','utf8').split('\n');
 for(const alias of ['','/','/index.html'])assert.ok(redirects.includes('/'+stem+alias+' /'+file+' 301'));
});

test('client-facing comparison and its listing stay separate from the self-service calculator',()=>{
 const comparison=fs.readFileSync('ai-video-generator-comparison.html','utf8');
 const card=index.match(/<a\b[^>]*href="\/ai-video-generator-comparison\.html"[^>]*>[\s\S]*?<\/a>/)[0];
 for(const content of [comparison,card]){
  assert.doesNotMatch(content,/シミュレータ|試算|秒単価|(?:1秒|1回)(?:あたり|当たり)の(?:単価|料金|費用)|[$＄¥￥]\s*\d|\d\s*(?:ドル|円)|data-price=|id="estimate"/);
 }
 const tool='ai-video-cost-simulator';
 for(const content of [comparison,index,fs.readFileSync('sitemap.xml','utf8')]){
  assert.ok(!content.includes(tool));
 }
 const calculator=fs.readFileSync(tool+'.html','utf8');
 assert.match(calculator,/<meta name="robots" content="noindex\b/);
 assert.match(calculator,/id="estimate"/);
 assert.equal((calculator.match(/class="price-row"/g)||[]).length,5);
});
