'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const primaryPages = [
  'corporate-pr-video.html',
  'corporate-ai-video.html',
  'no-material-ai-video.html',
  'training-video.html',
  'event-video.html',
];
const canonical = name => `https://framepact.jp/${name}`;

function firstMatch(html, regex, name) {
  const match = regex.exec(html);
  assert.ok(match, `missing ${name}`);
  return match[1];
}

function meta(html, attribute, value) {
  const tags = html.match(/<meta\s[^>]*>/g) || [];
  const tag = tags.find(t => t.includes(`${attribute}="${value}"`));
  assert.ok(tag, `missing meta ${attribute}=${value}`);
  return firstMatch(tag, /\bcontent="([^"]*)"/, `content for ${value}`);
}

test('homepage exposes all six service destinations as crawlable links', () => {
  const html = read('index.html');
  const entries = [...html.matchAll(/<a\s+href="(\/[^"#]+\.html)"\s+data-service="(\d+)"/g)];
  assert.equal(entries.length, 6);
  const paths = [
    '/corporate-pr-video.html',
    '/recruit-video.html',
    '/training-video.html',
    '/corporate-ai-video.html',
    '/event-video.html',
    '/no-material-ai-video.html',
  ];
  for (const [index, entry] of entries.entries()) {
    assert.equal(Number(entry[2]), index, 'service index must match its destination');
    assert.equal(entry[1], paths[index]);
    assert.ok(fs.existsSync(path.join(root, entry[1].slice(1))));
  }
  assert.doesNotMatch(read('framepact-cinema.js'), /preventDefault\(/, 'do not interrupt native navigation');
  assert.match(read('framepact-cinema.css'), /\.service-list>a\{/);
});

test('priority service pages have consistent canonical, social and structured metadata', () => {
  for (const page of primaryPages) {
    const html = read(page);
    const title = firstMatch(html, /<title>([^<]+)<\/title>/, `${page} title`);
    const description = meta(html, 'name', 'description');
    assert.equal(firstMatch(html, /<link\s+rel="canonical"\s+href="([^"]+)"/, `${page} canonical`), canonical(page));
    assert.equal(meta(html, 'property', 'og:url'), canonical(page));
    assert.equal(meta(html, 'property', 'og:title'), title);
    assert.equal(meta(html, 'name', 'twitter:title'), title);
    assert.equal(meta(html, 'property', 'og:description'), description);
    assert.equal(meta(html, 'name', 'robots').startsWith('index, follow'), true);
    assert.equal((html.match(/<h1(?:\s|>)/g) || []).length, 1, `${page} has one H1`);
    const json = firstMatch(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/, `${page} schema`);
    const webpage = JSON.parse(json)['@graph'].find(item => item['@type'] === 'WebPage');
    assert.ok(webpage, `${page} WebPage schema exists`);
    assert.equal(webpage.url, canonical(page));
    assert.equal(webpage.name, title);
    assert.equal(webpage.description, description);
  }
});

test('recruit page communicates a qualified AI-video starting price and material-light use case consistently', () => {
  const html = read('recruit-video.html');
  const title = firstMatch(html, /<title>([^<]+)<\/title>/, 'recruit title');
  const description = meta(html, 'name', 'description');
  assert.match(title, /採用動画制作.*撮影素材.*15万円〜（税抜）/u);
  assert.match(description, /求人票や会社案内.*30秒以内15万円〜（税抜）/u);
  assert.equal(meta(html, 'property', 'og:title'), title);
  assert.equal(meta(html, 'name', 'twitter:title'), title);
  assert.equal(meta(html, 'property', 'og:description'), description);
  assert.equal(meta(html, 'name', 'twitter:description'), description);
  assert.equal(firstMatch(html, /<link\s+rel="canonical"\s+href="([^"]+)"/, 'recruit canonical'), canonical('recruit-video.html'));
  const hero = firstMatch(html, /<section class="page-hero">([\s\S]+?)<\/section>/, 'recruit hero');
  assert.match(hero, /求人票・会社案内/);
  assert.match(hero, /AI動画の料金目安：30秒以内15万円〜（税抜）。内容・素材に応じて個別にお見積もりします。/);
  assert.match(hero, /href="\/recruitment-video-facts-materials-ai.html"/);
  const data = JSON.parse(firstMatch(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/, 'recruit schema'));
  const page = data['@graph'].find(x => x['@type'] === 'WebPage');
  assert.equal(page.name, title);
  assert.equal(page.description, description);
});

test('updated service pages show only the approved price plans and correct conditions', () => {
  for (const page of primaryPages) {
    const html = read(page);
    assert.match(html, /15万円〜/u, `${page}: simple plan`);
    assert.match(html, /30秒以内/u, `${page}: simple plan duration`);
    assert.match(html, /税抜/u, `${page}: taxes`);
    assert.match(html, /href="\/ai-video-price\.html"/, `${page}: detailed pricing link`);
    assert.match(html, /href="\/#works"/, `${page}: showreel link`);
  }
  assert.match(read('training-video.html'), /長尺[^<]*個別にお見積もり/u);
});

test('priority pages link to the existing form and keep tracking as an outbound click', () => {
  const formPath = /https:\/\/docs\.google\.com\/forms\/d\/e\/1FAIpQLSeS-G-8U9p5-zMiFGaH3Y0TZjswVbvKOLl1Rg1_uK2GKw0blg\/viewform/;
  for (const page of primaryPages) assert.match(read(page), formPath, `${page}: contact form`);
  const analytics = read('framepact-analytics.js');
  assert.match(analytics, /contact_form_click/);
  assert.doesNotMatch(analytics, /['"]generate_lead['"]/);
});

test('modified pages have fresh sitemap lastmod entries', () => {
  const sitemap = read('sitemap.xml').replace(/<\/loc>\s*<lastmod>/g, '</loc><lastmod>');
  const pages = ['index.html', 'new-year-2027.html', ...primaryPages, 'recruit-video.html', 'ai-video-price.html', 'mv-portfolio.html',
    'ai-video-quote-generation-variants.html', 'corporate-pr-video-storyboard.html', 'what-is-ai-video-production.html'];
  for (const page of pages) {
    const url = page === 'index.html' ? 'https://framepact.jp/' : canonical(page);
    const lastmod = {
      'index.html': '2027-01-01',
      'new-year-2027.html': '2027-01-01',
      'mv-portfolio.html': '2026-12-16',
      'recruit-video.html': '2026-12-27',
    }[page] ?? '2026-12-24';
    assert.ok(sitemap.includes(`<loc>${url}</loc><lastmod>${lastmod}</lastmod>`), `${url}: sitemap lastmod`);
  }
});

test('pricing, FAQs and metadata use the same cut and revision policy', () => {
  for (const page of fs.readdirSync(root).filter(name => name.endsWith('.html'))) {
    const text = read(page).replace(/<[^>]*>/gu, '').normalize('NFKC').replace(/\s+/gu, '');
    assert.doesNotMatch(text, /生成(?:映像|カット)?(?:6|12)カット(?:まで|以内)|最大[23]カット|修正(?:は)?2回|部分(?:的な)?再生成(?:修正)?(?:は)?1回|2回まで修正/u, page);
  }
  const home = read('index.html');
  const prices = read('ai-video-price.html');
  assert.ok(home.includes('href="/ai-video-price.html#edit-example"'));
  assert.ok(prices.includes('id="edit-example"'));
  for (const html of [home, prices]) {
    assert.match(html, /カット数に一律の上限はありません/u);
    assert.match(html, /14本の映像素材を39カット/u);
  }
  assert.match(prices, /11本を35カット/u);
  for (const page of ['index.html', 'ai-video-price.html', ...primaryPages, 'recruit-video.html',
      'what-is-ai-video-production.html', 'ai-video-quote-generation-variants.html', 'multi-platform-video-production.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /5回まで無料|修正無制限|5回にわたって修正した例|修正条件は公開用正本で未確定|基本料金に含む修正の回数と範囲は/u, page);
    const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g)];
    const visible = html.split(/<body\b/).at(-1).replace(/<[^>]+>/gu, '');
    assert.ok(visible.includes('修正は5回まで基本料金に含まれます。6回目以降の修正や、確定した構成の大幅な変更は別途お見積もりします。'), page);
    for (const schema of schemas) {
      for (const item of JSON.parse(schema[1])['@graph'] ?? []) {
        if (item['@type'] !== 'FAQPage') continue;
        for (const faq of item.mainEntity.filter(q => q.name.includes('修正'))) {
          assert.ok(visible.includes(faq.acceptedAnswer.text), page);
        }
      }
    }
  }
});

test('all published pages have reachable local references and valid section targets', () => {
  const pages = fs.readdirSync(root).filter(name => name.endsWith('.html'));
  const redirects = read('_redirects');
  for (const page of pages) {
    const html = read(page);
    const urls = [...html.matchAll(/\b(?:href|src|poster)=["']([^"']+)["']/g)].map(match => match[1]);
    for (const raw of urls) {
      if (raw.startsWith('data:') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:') || raw.includes("' +")) continue;
      const url = new URL(raw, canonical(page));
      if (url.origin !== 'https://framepact.jp') continue;
      const file = decodeURIComponent(url.pathname.slice(1)) || 'index.html';
      const filePath = path.join(root, file);
      const redirected = redirects.split('\n').some(line => line.startsWith(`/${file} `));
      assert.ok(fs.existsSync(filePath) || redirected, `${page}: missing local target ${raw}`);
      if (url.hash && (file === 'index.html' || file.endsWith('.html')) && fs.existsSync(filePath)) {
        const targetHtml = read(file);
        const fragment = decodeURIComponent(url.hash.slice(1));
        assert.ok(targetHtml.includes(`id="${fragment}"`) || targetHtml.includes(`id='${fragment}'`), `${page}: missing fragment ${raw}`);
      }
    }
  }
});

test('XML sitemap lists exactly the indexable HTML pages', () => {
  const htmlFiles = fs.readdirSync(root).filter(name => name.endsWith('.html'));
  const indexable = htmlFiles.filter(name => name !== '404.html' && !/<meta\s+name="robots"\s+content="noindex/i.test(read(name)));
  const sitemap = [...read('sitemap.xml').matchAll(/<loc>https:\/\/framepact\.jp(\/[^<]*)<\/loc>/g)]
    .map(match => match[1] === '/' ? 'index.html' : match[1].slice(1));
  assert.deepEqual(sitemap.slice().sort(), indexable.slice().sort());
});

test('consultation links remain available in the header, gallery and service pages',()=>{
  const html=read('index.html');
  const form=firstMatch(html,/<a class="quiet contact-shortcut" href="(https:\/\/docs\.google\.com\/forms\/[^"]+)" target="_blank" rel="noopener" aria-label="[^"]+別タブ[^"]*"/,'header inquiry');
  const cards=html.match(/<a [^>]*data-cta-location="homepage_card"[^>]*>/g);
  assert.equal(cards.length,6);
  for(const tag of cards) assert.ok(tag.includes('href="'+form+'" target="_blank" rel="noopener"'));
  for(const page of [...primaryPages,'recruit-video.html','ai-video-price.html']){
    const content=read(page);
    const group=firstMatch(content,/<div class="page-hero-actions">([\s\S]*?)<\/div>/,page);
    assert.ok(group.includes('href="'+form+'" target="_blank" rel="noopener"'),page);
    assert.match(group,/aria-label="[^"]+別タブ[^"]*"/);
    assert.match(content,/class="decision-links"/);
  }
});

test('home title, service plans and visible works agree with the search graph',()=>{
  const html=read('index.html');
  const graph=JSON.parse(firstMatch(html,/<script type="application\/ld\+json">([\s\S]+?)<\/script>/,'home schema'))['@graph'];
  const entity=type=>graph.find(node=>node['@type']===type);
  const page=entity('WebPage');
  assert.equal(page.url,'https://framepact.jp/');
  assert.equal(meta(html,'property','og:url'),page.url);
  assert.equal(firstMatch(html,/<title>([^<]+)<\/title>/,'home title'),page.name);
  assert.equal(meta(html,'property','og:title'),page.name);
  assert.equal(meta(html,'name','description'),page.description);
  assert.equal(meta(html,'name','twitter:description'),page.description);
  assert.equal(meta(html,'property','og:description'),page.description);
  assert.equal(entity('VideoObject').duration,'PT41S');
  const plans=entity('Service').hasOfferCatalog.itemListElement;
  assert.deepEqual(plans.map(p=>p.priceSpecification.minPrice),[150000,300000,450000]);
  for(const p of plans){
    assert.equal(p.priceSpecification.valueAddedTaxIncluded,false);
    assert.equal(p.priceSpecification.priceCurrency,'JPY');
    assert.ok(html.includes('<h3>'+p.itemOffered.name+'</h3>'));
    assert.ok(html.includes('<b>'+p.priceSpecification.minPrice/10000+'</b>万円〜'));
  }
  const works=entity('ItemList').itemListElement;
  assert.equal(works.length,6);
  for(const w of works){
    assert.ok(html.includes('id="'+new URL(w.url).hash.slice(1)+'"'));
    assert.ok(html.includes('<h3>'+w.name+'</h3>'));
  }
});


test('philosophy page is discoverable, canonical and uses the existing consultation route', () => {
  const html = read('philosophy.html');
  assert.match(read('index.html'), /href="\/philosophy\.html"/);
  assert.equal(firstMatch(html, /<link rel="canonical" href="([^"]+)"/, 'canonical'), canonical('philosophy.html'));
  assert.equal(meta(html, 'property', 'og:url'), canonical('philosophy.html'));
  assert.equal(meta(html, 'property', 'og:title'), firstMatch(html, /<title>([^<]+)<\/title>/, 'title'));
  assert.match(html, /href="\/#contact"/);
  assert.match(html, /世界観を大切に。/u);
  assert.match(html, /完成の先にある成果まで。/u);
  assert.match(html, /制作範囲や修正内容、納期への影響/u);
  for (const alias of ['/philosophy', '/philosophy/', '/philosophy/index.html']) {
    assert.ok(read('_redirects').includes(`${alias} /philosophy.html 301`));
  }
  assert.match(read('sitemap.xml'), /<loc>https:\/\/framepact.jp\/philosophy.html<\/loc>\s*<lastmod>2026-10-29<\/lastmod>/);
});

test('MV portfolio keeps all three supplied public clips distinct and connects each to consultation', () => {
  const html = read('mv-portfolio.html');
  const title = firstMatch(html, /<title>([^<]+)<\/title>/, 'portfolio title');
  assert.equal(firstMatch(html, /<link\s+rel="canonical"\s+href="([^"]+)"/, 'portfolio canonical'), canonical('mv-portfolio.html'));
  assert.equal(meta(html, 'property', 'og:title'), title);
  assert.equal(meta(html, 'property', 'og:url'), canonical('mv-portfolio.html'));
  const json = firstMatch(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/, 'portfolio schema');
  const videos = JSON.parse(json)['@graph'].filter(item => item['@type'] === 'VideoObject');
  assert.equal(videos.length, 3);
  const links = html.match(/<a\s[^>]*>/g) || [];
  const expected = [['mv-1','s6zJ-bgTsDo',67],['mv-2','L0W4Vx75RtE',71],['mv-3','n_Ttvon0-AU',58]];
  for (const [id, videoId, seconds] of expected) {
    const video = videos.find(item => item.embedUrl && new URL(item.embedUrl).pathname === '/embed/'+videoId);
    assert.ok(video, `${id}: supplied YouTube video`);
    const duration = /^PT(?:(\d+)M)?(?:(\d+)S)?$/.exec(video.duration);
    assert.ok(duration, `${id}: valid public clip duration`);
    assert.equal(Number(duration[1] || 0)*60 + Number(duration[2] || 0), seconds);
    assert.match(video.uploadDate, /^2026-11-01/);
    assert.ok(html.includes(`id="${id}"`), `${id}: direct section target`);
    assert.ok(links.some(tag => tag.includes(`data-portfolio-id="${id}"`) && tag.includes('https://docs.google.com/forms/d/e/1FAIpQLSeS-G-8U9p5-zMiFGaH3Y0TZjswVbvKOLl1Rg1_uK2GKw0blg/viewform')), `${id}: contextual consultation link`);
  }
  assert.match(html, /公開用/u, 'public edit must be distinguished from the delivered original');
  assert.match(html, /モザイク/u);
  assert.match(html, /(?:音源|音楽)[^。<]*差し替/u);
});

test('both MV case studies and video metadata preserve complete solo production attribution', () => {
  const html = read('mv-portfolio.html');
  const json = firstMatch(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/, 'portfolio schema');
  const videos = JSON.parse(json)['@graph'].filter(item => item['@type'] === 'VideoObject');
  for (const [id, videoId] of [['mv-1','s6zJ-bgTsDo'],['mv-2','L0W4Vx75RtE']]) {
    const article = firstMatch(html, new RegExp('<article\\b[^>]*\\sid="'+id+'"[^>]*>([\\s\\S]*?)<\\/article>'), `${id} case study`);
    const video = videos.find(item => item.embedUrl && new URL(item.embedUrl).pathname === '/embed/'+videoId);
    assert.ok(video, `${id}: video metadata`);
    const visible = article.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const [surface, text] of [['case', visible], ['video metadata', video.description]]) {
      for (const meaning of [/全編/u,/(?:一人|ひとり|1人|１人)/u,/企画/u,/(?:動画|映像)生成/u,/編集/u]) {
        assert.match(text, meaning, `${id} ${surface}: complete solo production scope`);
      }
    }
  }
});

