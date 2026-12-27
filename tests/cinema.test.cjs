'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('framepact-cinema.js', 'utf8');

test('all six works are available as equal cards without expanding a disclosure',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const section=/<section\b[^>]*\sid="works"[^>]*>([\s\S]*?)<\/section>/.exec(html);
  assert.ok(section,'works chapter exists');
  const works=section[1];
  assert.doesNotMatch(works,/<details\b/i,'no work is hidden behind a disclosure');
  const cards=[...works.matchAll(/<article\b[^>]*class="[^"]*\bmv-feature\b[^"]*"[^>]*>([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length,6,'all six works use the same card structure');
  const ids=cards.map(card=>{
    const buttons=[...card[1].matchAll(/<button\b[^>]*\sdata-work="(\d+)"[^>]*>/g)];
    assert.equal(buttons.length,1,'each card has one playback button');
    assert.match(buttons[0][0],/class="[^"]*\bmv-preview\b/);
    assert.doesNotMatch(buttons[0][0],/\s(?:hidden|inert)(?:\s|=|>)/i);
    return Number(buttons[0][1]);
  });
  assert.deepEqual(ids.sort((a,b)=>a-b),[0,1,2,3,4,5]);
  assert.equal([...works.matchAll(/\sdata-work="\d+"/g)].length,6);
});

test('both MV modal descriptions preserve the corrected complete solo production scope',()=>{
  const declaration=/const works\s*=\s*\[[\s\S]+?\];/.exec(source);
  assert.ok(declaration,'work descriptions exist');
  const works=vm.runInNewContext(declaration[0]+'\nworks');
  for(const id of ['mv-1','mv-2']){
    const work=works.find(item=>item.portfolioId===id);
    assert.ok(work,`${id}: modal entry`);
    for(const meaning of [/全編/u,/(?:一人|ひとり|1人|１人)/u,/企画/u,/(?:動画|映像)生成/u,/編集/u]){
      assert.match(work.description,meaning,`${id}: complete solo production scope`);
    }
  }
});

const html=fs.readFileSync('index.html','utf8');
function productionFunction(name,context) {
  const start=source.indexOf('function '+name+'(');
  const end=source.indexOf('\n}',start);
  assert.ok(start>=0&&end>start,name);
  return vm.runInNewContext('('+source.slice(start,end+2)+')',context);
}

test('all chapters are native destinations: no wheel, keyboard or swipe interception',()=>{
  for(const id of ['opening','possibilities','works','human','process','price','faq','contact']){
    const section=html.match(new RegExp('<section\\b[^>]+\\bid="'+id+'".*?>'));
    assert.ok(section,id);
    assert.doesNotMatch(section[0],/\binert\b|\bhidden\b|aria-hidden="true"/);
  }
  for(const id of ['about','services','founder','reasons'])assert.ok(html.includes('id="'+id+'"'));
  assert.doesNotMatch(source,/addEventListener\(['"](?:wheel|keydown|touchstart|touchend)['"]/);
  assert.match(html,/href="#works"[^>]*>[^<]*制作実績/);
  assert.match(html,/class="reel" data-work="0".*ショーリールを見る.*0:41/);
  assert.match(html,/<details><summary>撮影素材/);
  assert.ok(html.includes('通常3〜4週間'));
});

test('pricing section is static; only actual pricing dialog opens fire pricing_view',()=>{
  const events=[];
  const pricing={open:false,scrollTop:10,showModal(){this.open=true;}};
  const openDialog=productionFunction('openDialog',{
    document:{dispatchEvent:e=>events.push(e.type)},Event:class{constructor(type){this.type=type;}},
    pricing,video:{pause(){}}
  });
  assert.match(html,/href="#price"/);
  assert.match(html,/data-info="pricing".*aria-haspopup="dialog"/);
  openDialog({...pricing});
  assert.equal(events.length,0);
  openDialog(pricing);openDialog(pricing);
  assert.equal(pricing.scrollTop,0);
  assert.deepEqual(events,['framepact:pricing-view']);
  pricing.open=false;
  openDialog(pricing);
  assert.equal(events.length,2);
  assert.equal(source.match(/framepact:pricing-view/g).length,1);
});

test('each filter shows exactly the intended work(s), and all restores the gallery',()=>{
  const cards=[...html.matchAll(/<article class="mv-feature" id="work-([^"]+)" data-category="([^"]+)"/g)]
    .map(([,id,category])=>({id,dataset:{category}}));
  const filters=[...html.matchAll(/data-filter="([^"]+)"/g)]
    .map(([,filter])=>({dataset:{filter},setAttribute(k,v){this[k]=v;}}));
  const status={};
  const run=productionFunction('filterWorks',{cards,filters,$:()=>status});
  for(const [key,ids] of Object.entries({training:['training'],brand:['brand-pr'],mv:['mv-1','mv-2'],celebration:['mv-3'],all:['brand-pr','training','showreel','mv-1','mv-2','mv-3']})){
    run(key);
    assert.deepEqual(cards.filter(c=>!c.hidden).map(c=>c.id),ids);
    assert.deepEqual(filters.filter(b=>b['aria-pressed']==='true').map(b=>b.dataset.filter),[key]);
    assert.ok(status.textContent.startsWith(String(ids.length)));
  }
});

test('a selected work builds a local brief; arbitrary text is not added to a URL or tracking',()=>{
  const makeBrief=productionFunction('makeBrief',{});
  assert.equal(makeBrief('未定','未定'), '動画制作の見積もりを相談したいです。\n用途：未定\n希望の長さ：未定');
  const body=makeBrief('研修','30秒以内',{reference:'テスト用作品'});
  assert.ok(body.includes('用途：研修\n希望の長さ：30秒以内\n参考作品：テスト用作品'));
  assert.doesNotMatch(source,/localStorage|sessionStorage|fetch\(|sendBeacon|FormData|URLSearchParams/);
  const events=[];
  const record=productionFunction('record',{document:{dispatchEvent:e=>events.push(e)},CustomEvent:class {constructor(type,{detail}){this.type=type;this.detail=detail;}}});
  record('homepage_dialog',{portfolioId:'training',reference:'テスト用作品'},'copy_brief');
  assert.equal(events[0].type,'framepact:portfolio-action');
  assert.deepEqual({...events[0].detail},{portfolio_id:'training',action:'copy_brief',placement:'homepage_dialog'});
  assert.doesNotMatch(JSON.stringify(events),/テスト用作品/);
});

test('conserve mobile data and suspend background video while viewing a dialog',()=>{
  const ctx={wanted:true,inView:true,document:{hidden:false},failed:false,$:()=>null};
  const play=productionFunction('shouldPlay',ctx);
  assert.ok(play());
  for(const key of ['wanted','inView','failed']){
    ctx[key]=!ctx[key];assert.ok(!play());ctx[key]=!ctx[key];
  }
  ctx.document.hidden=true;assert.ok(!play());ctx.document.hidden=false;
  ctx.$=()=>({open:true});assert.ok(!play());
  assert.match(html,/<video id="ambient-film" muted loop playsinline preload="none"/);
  assert.match(source,/prefers-reduced-motion/);
  assert.match(source,/saveData/);
});

test('pricing figures and numbered steps use lining digits with a lining-native font fallback',()=>{
  const css=fs.readFileSync('framepact-cinema.css','utf8');
  assert.match(css,/--font-numerals:"Times New Roman","Liberation Serif",Times,serif;/);
  for(const selector of ['.amount b','.steps li::marker']){
    const rule=css.slice(css.indexOf(selector+'{')).split('}')[0];
    assert.ok(rule.includes('font-family:var(--font-numerals)'),selector);
    assert.ok(rule.includes('font-variant-numeric:lining-nums tabular-nums'),selector);
  }
  assert.doesNotMatch(css,/font-family:\s*Georgia/);
  assert.match(html,/framepact-cinema\.css\?v=20261227/);
  assert.deepEqual([...html.matchAll(/<p class="amount"><b>(\d+)<\/b>万円〜<\/p>/g)].map(m=>m[1]),['15','30','45']);
});
