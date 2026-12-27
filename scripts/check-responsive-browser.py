#!/usr/bin/env python3
"""Local responsive regression; external media, analytics and forms are blocked.
Viewport cases cover fold/rotate/sidebar variations, not a certified device size.
--inline-fixture renders identical local assets in a network-disabled sandbox.
"""
import argparse, base64, functools, http.server, json, mimetypes, os, re, threading
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
PAGES=sorted(p for p in ROOT.glob('*.html') if p.name not in {'preview-home.html','analytics-owner.html'})
SIZES=[(320,568),(382,562),(390,664),(466,562),(466,678),(592,466),(626,730),(669,760),(768,600),(806,600),(867,648),(890,626),(951,669),(1024,768),(1280,800),(1440,900)]
HOME_SECTIONS=('opening','works','possibilities','process','price','human','faq','contact')
CARD_COUNT=len(re.findall(r'class="article-card(?:\s|")', (ROOT/'column.html').read_text()))
OUT=Path(os.environ.get('RESPONSIVE_CHECK_OUTPUT','/tmp/framepact-responsive-check'))
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass

def fixture(path):
 from bs4 import BeautifulSoup
 dom=BeautifulSoup(path.read_text(),'html.parser')
 for el in dom.select('script[src],link[rel=stylesheet],img[src]'):
  attr='href' if el.name=='link' else 'src';url=el.get(attr,'');local=ROOT/urlsplit(url).path.lstrip('/')
  if url.startswith(('http:','https:','//')) or not local.is_file():continue
  if el.name=='script':el.attrs.pop('src');el.string=local.read_text()
  elif el.name=='link':
   style=dom.new_tag('style');style.string=local.read_text();el.replace_with(style)
  else:el['src']='data:'+(mimetypes.guess_type(local.name)[0] or 'application/octet-stream')+';base64,'+base64.b64encode(local.read_bytes()).decode()
 return str(dom)

LAYOUT="""() => ({overflow:document.documentElement.scrollWidth>innerWidth+1,
 hidden:[...document.querySelectorAll('.reveal')].filter(e=>+getComputedStyle(e).opacity<0.99).map(e=>e.className),
 clipped:[...document.querySelectorAll('main a,main button,main li,header a,footer a')].filter(e=>{
 const s=getComputedStyle(e),r=e.getBoundingClientRect();if(!r.width||!r.height||s.visibility==='hidden'||e.closest('[inert],.mobile-nav,table'))return false;
 return r.left < -2 || r.right > innerWidth+2;
 }).slice(0,5).map(e=>[e.tagName,e.className,e.textContent.trim().slice(0,60)])})"""
HIT="""e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);
 return r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1&&s.visibility!=='hidden'&&+s.opacity>.99&&
 [...e.getClientRects()].some(box=>box.width&&box.height&&e.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)));}"""

def check_home(page,w,h,check):
 """Rotate the same open page. No chapter activation should be required to reach content."""
 def verify(ok,*detail):check(ok,['index.html',w,h,*detail])
 def control(el,label):
  el.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
  verify(el.evaluate(HIT),label,'control inaccessible',el.inner_text()[:70])
 def dialog_open(trigger,selector):
  control(trigger,selector)
  trigger.click()
  dialog=page.locator(selector)
  dialog.wait_for(state='visible')
  verify(dialog.evaluate("d=>d.matches(':modal')&&d.scrollWidth<=d.clientWidth+1"),selector,'not modal or overflowing')
  verify(dialog.locator('.dialog-close').evaluate(HIT),selector,'dialog close clipped')
  return dialog
 def dismiss(dialog):
  page.keyboard.press('Escape')
  dialog.wait_for(state='hidden')
 shortcut=page.locator('header .contact-shortcut')
 verify(shortcut.evaluate(HIT),'header contact inaccessible')
 verify(page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'overflow after rotation')
 # Canvas ink bounds check the rendered figures, not merely the CSS keyword.
 figures=page.locator('.plans .amount b').evaluate_all("""els=>{
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 return els.map(e=>{
  const s=getComputedStyle(e);ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;
  const metrics=[...'0123456789'].map(d=>ctx.measureText(d));
  const tops=metrics.map(m=>m.actualBoundingBoxAscent);
  const bottoms=metrics.map(m=>m.actualBoundingBoxDescent);
  return {text:e.textContent, topSpread:Math.max(...tops)-Math.min(...tops),
  maxDescent:Math.max(...bottoms), size:parseFloat(s.fontSize), variant:s.fontVariantNumeric};
 });
 }""")
 verify(len(figures)==3 and all(x['topSpread']<=max(3,x['size']*.08) and x['maxDescent']<=max(2,x['size']*.05) and 'lining-nums' in x['variant'] for x in figures),'price digits have uneven ink alignment',figures)

 verify(page.evaluate("""()=>{const main=document.querySelector('main'),footer=document.querySelector('footer');
  return document.documentElement.scrollHeight>innerHeight&&main.getBoundingClientRect().bottom<=footer.getBoundingClientRect().top+1;}"""),'footer overlaps reading area or no page scroll')
 menu=page.locator('#open-index')
 if w<=390:verify(menu.is_visible(),'missing mobile menu')
 if menu.is_visible():
  dialog=dialog_open(menu,'#chapter-index')
  for link in dialog.locator('a[href]').all():control(link,'menu')
  dismiss(dialog)
 for name in HOME_SECTIONS:
  section=page.locator('main > section#'+name)
  verify(section.is_visible() and section.evaluate("e=>!e.closest('[inert],[aria-hidden=true],[hidden]')"),name,'section unavailable')
  for el in section.locator('a[href],button,summary').all():
   # Links inside a collapsed native disclosure are checked when it is open below.
   if el.evaluate("e=>!e.matches('summary')&&!!e.closest('details:not([open])')"):continue
   control(el,name)
  verify(shortcut.evaluate(HIT),name,'contact lost while scrolling')
 verify(page.locator('#possibilities .service-list a[data-service]:visible').count()==6,'service links missing')
 previews=page.locator('#works .mv-preview[data-work]:visible')
 verify(previews.count()==6,'initial work count')
 page.locator('#works [data-filter="mv"]').click()
 verify(previews.count()==2,'MV filter')
 for el in previews.all():control(el,'filtered preview')
 page.locator('#works [data-filter="all"]').click()
 verify(previews.count()==6,'restore all works')
 for i in (0,5):
  dialog=dialog_open(page.locator(f'#works .mv-preview[data-work="{i}"]'),'#film-dialog')
  for selector in ('#film-consult','#copy-reference'):control(dialog.locator(selector),selector)
  dismiss(dialog)
 dialog=dialog_open(page.locator('#price [data-info="pricing"]'),'#info-dialog')
 for a in dialog.locator('a[href]').all():control(a,'pricing')
 dismiss(dialog)
 faqs=page.locator('#faq details')
 verify(faqs.count()>0,'FAQ absent')
 for item in faqs.all():
  summary=item.locator('summary')
  if not item.evaluate('e=>e.open'):summary.click()
  verify(item.evaluate('e=>e.open&&e.scrollWidth<=e.clientWidth+1'),'FAQ expansion overflow')
  for link in item.locator('a[href]').all():control(link,'FAQ')
  summary.click()
 verify(page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'overflow after interactions')
 page.evaluate("window.scrollTo({top:0,behavior:'instant'})")

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--engine',choices=['chromium','webkit'],default='chromium');parser.add_argument('--executable');parser.add_argument('--inline-fixture',action='store_true');parser.add_argument('--viewports',nargs='*');parser.add_argument('--layout-only',action='store_true');args=parser.parse_args();sizes=[tuple(map(int,x.split('x'))) for x in args.viewports] if args.viewports else SIZES
 OUT.mkdir(parents=True,exist_ok=True);shots=OUT/args.engine;shots.mkdir(exist_ok=True)
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
 threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
 cache={p.name:fixture(p) for p in PAGES} if args.inline_fixture else {};failures=[];results=[]
 def check(ok,detail):
  if not ok:failures.append(detail)
 def load(page,name):
  if args.inline_fixture:page.set_content(cache[name],wait_until='domcontentloaded')
  else:page.goto(base+'/'+name,wait_until='load')
  page.evaluate("document.querySelectorAll('video').forEach(v=>v.pause())");page.evaluate("document.documentElement.style.setProperty('scroll-behavior','auto','important')");page.wait_for_timeout(35)
 def route(r):
  if not args.inline_fixture and r.request.url.startswith(base+'/') and r.request.resource_type!='media':r.continue_()
  else:r.abort()
 try:
  with sync_playwright() as p:
   browser=getattr(p,args.engine).launch(**({'executable_path':args.executable} if args.executable else {}))
   for w,h in sizes:
    ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=w<=1024,reduced_motion='no-preference');ctx.route('**/*',route)
    for file in PAGES:
     page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(5000);load(page,file.name)
     stats=page.evaluate(LAYOUT)
     for key in ['overflow','hidden','clipped']:check(not stats[key],[file.name,w,h,key,stats[key]])
     check(not errors,[file.name,w,h,'JS errors',errors])
     if file.name=='column.html':
      cards=page.locator('.article-card');check(cards.count()==CARD_COUNT and CARD_COUNT>0,[file.name,'card count changed'])
      check(page.locator('.article-card:not([hidden])').count()==min(6,CARD_COUNT),[file.name,'initial pagination'])
      if page.locator('#column-all').is_visible():page.locator('#column-all').click()
      for i in [0,cards.count()-1]:
       cards.nth(i).evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})");check(cards.nth(i).evaluate(HIT),[file.name,w,h,i,'card unreachable'])
      cards.first.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
      if w in [390,466,669,867,951,1280]:page.screenshot(path=str(shots/f'column-{w}x{h}.png'))
     for table in page.locator('table').all():
      check(table.evaluate("""e=>{if(e.getBoundingClientRect().right<=innerWidth+1)return true;
       for(let a=e.parentElement;a;a=a.parentElement){if(['auto','scroll'].includes(getComputedStyle(a).overflowX)&&a.scrollWidth>a.clientWidth){a.scrollLeft=a.scrollWidth;const ok=a.scrollLeft>0;a.scrollLeft=0;return ok;}}return false;}"""),[file.name,w,h,'table clipped without scroll'])
     toggle=page.locator('#menuToggle')
     if not args.layout_only and w in [466,951] and toggle.count() and toggle.is_visible():
      page.evaluate("window.scrollTo({top:0,behavior:'instant'})");toggle.click();page.wait_for_timeout(400)
      check(toggle.get_attribute('aria-expanded')=='true',[file.name,w,'menu closed'])
      for a in page.locator('#mobileNav a').all():
       a.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})");check(a.evaluate(HIT),[file.name,w,'menu link unreachable',a.inner_text()])
      page.keyboard.press('Escape');check(toggle.get_attribute('aria-expanded')=='false',[file.name,w,'menu failed to close'])
     results.append({'page':file.name,'size':[w,h],**stats});page.close()
    ctx.close();print(f'{args.engine}: {len(PAGES)} pages at {w}x{h}',flush=True)
   ctx=browser.new_context(viewport={'width':466,'height':562},has_touch=True,reduced_motion='reduce');ctx.route('**/*',route)
   for name in ([] if args.layout_only else ['column.html','index.html']):
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(5000);load(page,name)
    if name=='column.html' and page.locator('#column-all').is_visible():page.locator('#column-all').click()
    for w,h in [(466,562),(951,669),(669,951),(382,648),(592,466),(890,520),(466,678)]:
     page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(30)
     if name=='column.html':
      for a in page.locator('.article-card').all():a.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})");check(a.evaluate(HIT),[name,w,h,'fold hid card'])
     else:
      check_home(page,w,h,check)
      if w in [466,951]:page.screenshot(path=str(shots/f'home-{w}x{h}.png'))
    check(not errors,[name,'JS errors after rotation',errors])
    page.close()
   ctx.close()
   for mode in ['no-js','no-observer','observer-throws']:
    ctx=browser.new_context(viewport={'width':390,'height':664},java_script_enabled=mode!='no-js');ctx.route('**/*',route)
    init="delete window.IntersectionObserver;" if mode=='no-observer' else "window.IntersectionObserver=function(){throw new Error('simulated failure')};"
    if mode!='no-js':ctx.add_init_script(init)
    page=ctx.new_page()
    if args.inline_fixture and mode!='no-js':page.evaluate(init+';void 0;')
    load(page,'column.html');check(page.locator('.article-card').count()==CARD_COUNT and CARD_COUNT>0,[mode,'card count']);check(page.locator('.article-list').evaluate('e=>+getComputedStyle(e).opacity===1'),[mode,'list hidden'])
    page=ctx.new_page()
    if args.inline_fixture and mode!='no-js':page.evaluate(init+';void 0;')
    load(page,'index.html')
    for key in HOME_SECTIONS:
     section=page.locator('main > section#'+key)
     check(section.is_visible() and section.evaluate("e=>+getComputedStyle(e).opacity===1&&!e.closest('[inert],[aria-hidden=true]')"),[mode,key,'home content hidden'])
    check(page.locator('#possibilities .service-list a[data-service]:visible').count()==6,[mode,'services unavailable'])
    for a in ['header .contact-shortcut','#opening .gold-button','#human a[href="/philosophy.html"]']:
     link=page.locator(a);link.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})");check(link.evaluate(HIT),[mode,a,'home link inaccessible'])
    ctx.close()
   browser.close()
 finally:server.shutdown();server.server_close()
 report={'engine':args.engine,'fixtureMode':args.inline_fixture,'pages':len(PAGES),'viewports':len(sizes),'pageViewportChecks':len(results),'failures':failures,'results':results}
 (OUT/f'{args.engine}-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
 if failures:print(json.dumps(failures,ensure_ascii=False,indent=2));raise SystemExit(f'{len(failures)} responsive assertions failed')
 print(f'{len(results)} page/viewport checks plus reflow, menus, tables, dialogs and visibility fallbacks passed. No forms submitted.')
if __name__=='__main__':main()

