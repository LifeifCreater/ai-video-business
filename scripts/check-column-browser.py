#!/usr/bin/env python3
"""Read-only local index usability tests. Never contact analytics or submit forms."""
import argparse,functools,http.server,importlib.util,json,os,threading
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('RESPONSIVE_CHECK_OUTPUT','/tmp/framepact-responsive-check'))
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--engine',default='chromium',choices=['chromium','webkit']);parser.add_argument('--executable');parser.add_argument('--inline-fixture',action='store_true');args=parser.parse_args()
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
 spec=importlib.util.spec_from_file_location('responsive',ROOT/'scripts/check-responsive-browser.py');responsive=importlib.util.module_from_spec(spec);spec.loader.exec_module(responsive)
 output=OUT/args.engine;output.mkdir(parents=True,exist_ok=True);stats=[]
 def route(r):
  if not args.inline_fixture and r.request.url.startswith(base) and r.request.resource_type!='media':r.continue_()
  else:r.abort()
 def load(p):
  if args.inline_fixture:p.set_content(responsive.fixture(ROOT/'column.html'),wait_until='load')
  else:p.goto(base+'/column.html',wait_until='load')
  p.wait_for_timeout(100)
 try:
  with sync_playwright() as pw:
   browser=getattr(pw,args.engine).launch(**({'executable_path':args.executable} if args.executable else {}))
   for w,h in [(320,568),(390,664),(466,562),(669,760),(951,669),(1280,800)]:
    ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=True);ctx.route('**/*',route);p=ctx.new_page();load(p)
    cards=p.locator('.article-card');visible=p.locator('.article-card:not([hidden])');assert cards.count()==33;assert visible.count()==6
    assert p.locator('.article-card time').first.get_attribute('datetime')=='2027-01-02'
    assert cards.first.get_attribute('href')=='/ai-video-generator-comparison.html'
    assert cards.nth(1).get_attribute('href')=='/ai-video-character-consistency.html'
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    assert p.locator('a[href*="note.com"]').count()==0
    first=cards.first;first.scroll_into_view_if_needed();assert first.evaluate(responsive.HIT)
    height=first.bounding_box()['height'];assert w>600 or height<=240,(w,height)
    p.screenshot(path=str(output/f'column-compact-{w}x{h}.png'))
    p.locator('#column-next').click();assert visible.count()==12
    p.locator('#column-all').click();assert visible.count()==33;assert not p.locator('[data-column-more]').is_visible()
    p.locator('#column-category').select_option('lab');assert visible.count()==1
    assert visible.first.get_attribute('href')=='/ai-video-generator-comparison.html'
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    p.locator('#column-category').select_option('celebration');assert visible.count()==2
    assert [a.get_attribute('href') for a in visible.all()]==['/wedding-movie.html','/graduation-movie.html']
    p.locator('#column-category').select_option('training');assert visible.count()==6
    p.locator('#column-search').fill('マニュアル');assert visible.count()>0
    p.locator('#column-search').fill('存在しない検索語999');assert visible.count()==0;assert p.locator('#column-empty').is_visible()
    p.locator('#column-reset').click();assert visible.count()==6;assert p.locator('#column-search').evaluate('e=>e===document.activeElement')
    p.locator('#column-search').fill('音声');assert visible.count()==5
    if not args.inline_fixture:
     p.reload(wait_until='load');assert p.locator('#column-search').input_value()=='音声';assert visible.count()==5
    p.locator('#column-reset').click();p.locator('#column-all').click()
    for a in cards.all():a.scroll_into_view_if_needed();assert a.evaluate(responsive.HIT)
    stats.append({'width':w,'height':h,'firstCardHeight':height,'articles':33,'initialVisible':6});ctx.close()
   ctx=browser.new_context(viewport={'width':390,'height':664},java_script_enabled=False);ctx.route('**/*',route);p=ctx.new_page();load(p);assert p.locator('.article-card:not([hidden])').count()==33;assert not p.locator('[data-column-controls]').is_visible();ctx.close()
   if not args.inline_fixture:
    # Only local assets are served. Opening the dialog must not navigate or submit a form.
    ctx=browser.new_context(viewport={'width':390,'height':664});ctx.route('**/*',route)
    for stem in ('wedding-movie','graduation-movie','ai-video-generator-comparison'):
     p=ctx.new_page();url=base+'/'+stem+'.html';p.goto(url,wait_until='load')
     assert not p.locator('#fp-inquiry iframe').count()
     if stem=='ai-video-generator-comparison':
      assert not p.locator('#estimate, a[href*="ai-video-cost-simulator"]').count()
      assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
     cta=p.locator('.consultation .cta-button');href=cta.get_attribute('href')
     assert cta.get_attribute('aria-haspopup')=='dialog'
     cta.click(timeout=5000)
     dialog=p.locator('#fp-inquiry[open]');assert dialog.is_visible() and p.url==url
     assert dialog.locator('iframe').get_attribute('src')==href+'?embedded=true'
     dialog.locator('.fp-x').click(timeout=5000);assert not dialog.is_visible()
     p.close()
    p=ctx.new_page();p.goto(base+'/ai-video-cost-simulator.html',wait_until='load')
    costs=p.locator('#estimate output b')
    initial=['約126円','約227円','約405円','約1,365円','約135円']
    assert costs.all_text_contents()==initial
    p.locator('#count-hailuo').select_option('4')
    p.locator('#fx').fill('160')
    assert costs.first.text_content()=='約179円'
    assert p.locator('#estimate output small').first.text_content()=='$1.12'
    p.locator('#fx').fill('')
    assert p.locator('#invalid-fx').is_visible() and costs.first.text_content()=='—'
    p.locator('#reset-cost').click()
    assert costs.all_text_contents()==initial
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    ctx.close()
    print('Wedding, graduation and AI video lab inquiry dialogs opened locally. No forms submitted.')
   browser.close()
 finally:server.shutdown();server.server_close()
 (output/'column-compact-results.json').write_text(json.dumps({'engine':args.engine,'fixture':args.inline_fixture,'results':stats,'success':True},ensure_ascii=False,indent=2))
 print('Column: compact cards, 6/12/33 pagination, filters, empty state, reset, URL restore and no-JS fallback passed.')
if __name__=='__main__':main()
