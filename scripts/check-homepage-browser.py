#!/usr/bin/env python3
"""Local-only Chromium smoke checks; never submit the production inquiry form."""
import functools
import http.server
import os
from pathlib import Path
import subprocess
import sys
import threading

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = Path(os.environ.get("BROWSER_CHECK_OUTPUT", "/tmp/framepact-browser-check"))
OUTPUT.mkdir(parents=True, exist_ok=True)
SECTIONS = ("opening", "works", "possibilities", "process", "price", "human", "faq", "contact")
SERVICES = ("/corporate-pr-video.html", "/recruit-video.html", "/training-video.html",
            "/corporate-ai-video.html", "/event-video.html", "/no-material-ai-video.html")
WORKS = ("showreel", "brand-pr", "training", "mv-1", "mv-2", "mv-3")
FORM = "https://docs.google.com/forms/d/e/1FAIpQLSeS-G-8U9p5-zMiFGaH3Y0TZjswVbvKOLl1Rg1_uK2GKw0blg/viewform"


def reachable(target, *, scroll=True, min_height=1):
    """Use an actual line box for wrapped links, and hit-test against fixed overlays."""
    expect(target).to_be_visible()
    if scroll:
        target.evaluate("e => e.scrollIntoView({block:'center',behavior:'instant'})")
    assert target.evaluate("""(el, minHeight) => {
        const r = el.getBoundingClientRect();
        return r.height >= minHeight && r.left >= -1 && r.right <= innerWidth + 1 &&
            r.top >= -1 && r.bottom <= innerHeight + 1 &&
            [...el.getClientRects()].some(line => line.width && line.height &&
                el.contains(document.elementFromPoint(line.x + line.width/2, line.y + line.height/2)));
    }""", min_height), (target.page.viewport_size, target, "clipped or obscured")


def inquiry(link, **options):
    expect(link).to_have_attribute("href", FORM)
    expect(link).to_have_attribute("target", "_blank")
    assert "noopener" in (link.get_attribute("rel") or "").split()
    reachable(link, **options)


def keyboard_scroll(page, key, condition):
    # The compositor can still be finishing the previous smooth key scroll when
    # the first matching offset is reported. Wait for the requested position
    # AND a stable offset before sending the next key. Never scroll via script.
    page.evaluate("() => {window.keyScroll = {last: scrollY, stable: 0};}")
    page.keyboard.press(key)
    page.wait_for_function("""() => {
        const s = window.keyScroll;
        s.stable = s.last === scrollY ? s.stable + 1 : 0;
        s.last = scrollY;
        return s.stable >= 6 && (""" + condition + """);
    }""", polling="raf", timeout=5000)


def check_anchor(page, key):
    # Test the browser's real fragment position BEFORE manually centering any link.
    expect(page).to_have_url(base + "/#" + key)
    section = page.locator("main > section#" + key)
    expect(section).to_be_in_viewport()
    page.wait_for_function("""id => {
        const section = document.getElementById(id);
        const heading = section.querySelector('h1,h2');
        if (!heading) return false;
        const r = heading.getBoundingClientRect();
        const header = document.querySelector('.contact-shortcut').closest('header');
        return r.top >= header.getBoundingClientRect().bottom - 1 && r.top < innerHeight;
    }""", arg=key, timeout=3500)


def check_film(page, trigger, index):
    reachable(trigger)
    trigger.focus()
    trigger.press("Enter")
    dialog = page.locator("#film-dialog")
    expect(dialog).to_be_visible()
    assert dialog.evaluate("d => d.matches(':modal') && d.contains(document.activeElement)")
    expect(dialog.locator("#film-content " + ("video" if index == 0 else "iframe"))).to_have_count(1)
    consult = dialog.locator("#film-consult")
    inquiry(consult)
    expect(consult).to_have_attribute("data-portfolio-id", WORKS[index])
    expect(consult).to_have_attribute("data-cta-location", "homepage_dialog")
    copy = dialog.locator("#copy-reference")
    reachable(copy)
    page.evaluate("window.testReference = ''")
    copy.click()
    page.wait_for_function("() => window.testReference.trim().length > 0", timeout=2000)
    reference = page.evaluate("window.testReference")
    if index % 2:
        page.keyboard.press("Escape")
    else:
        close = dialog.locator(".dialog-close")
        reachable(close)
        close.click()
    expect(dialog).to_be_hidden()
    expect(dialog.locator("#film-content video, #film-content iframe")).to_have_count(0)
    expect(trigger).to_be_focused()
    return reference


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

handler = functools.partial(QuietHandler, directory=str(ROOT))
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for width, height in [(320, 568), (390, 844), (844, 390), (1440, 900)]:
            context = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce")
            # Avoid third-party media, analytics and forms during the local test.
            context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
            # Copy into memory, never the user/system clipboard.
            context.add_init_script("""Object.defineProperty(navigator, 'clipboard', {
                configurable: true, value: { writeText: async value => { window.testReference = value; } }
            });""")
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(base, wait_until="networkidle")
            shortcut = page.locator("header .contact-shortcut")
            inquiry(shortcut, scroll=False, min_height=44)
            assert page.evaluate("window.FramepactAnalytics.isExcluded()"), "local preview must not send analytics"
            assert page.evaluate("window.dataLayer.length") == 0
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, "horizontal overflow")
            # The opening makes the primary inquiry and existing service destinations explicit.
            expect(page.locator("#title-0 .eyebrow")).to_have_text("AI×動画制作")
            assert "".join(page.locator("#title-0").inner_text().split()) == "AI×動画制作お客様に感動体験を。気持ちが伝わる動画制作"
            primary = page.locator("#opening .gold-button")
            inquiry(primary, min_height=44)
            expect(primary).to_have_text("動画の費用と納期を相談する")
            expect(page.locator("#contact .gold-button")).to_have_text("相談する")
            service_links = page.locator("#possibilities .service-list a[data-service]")
            assert service_links.evaluate_all("els => els.map(a => a.getAttribute('href'))") == list(SERVICES)
            expect(page.locator("main > section:is([inert],[hidden],[aria-hidden=true])")).to_have_count(0)
            for key in SECTIONS:
                page.goto(base + "/#" + key)
                check_anchor(page, key)
                expect(page.locator("dialog[open]")).to_have_count(0)
                inquiry(shortcut, scroll=False, min_height=44)
                page.screenshot(path=str(OUTPUT / f"{width}x{height}-{key}.png"))
                section = page.locator("main > section#" + key)
                for link in section.locator("a[href]").all():
                    if not link.evaluate("a => a.closest('details:not([open])') !== null"):
                        reachable(link)

            # Keyboard scrolling is native, including when focus is on a fixed header control.
            shortcut.focus()
            keyboard_scroll(page, "Home", "scrollY === 0")
            keyboard_scroll(page, "PageDown", "scrollY > 0")
            keyboard_scroll(page, "End", "scrollY + innerHeight >= document.documentElement.scrollHeight - 1")
            inquiry(shortcut, scroll=False, min_height=44)
            keyboard_scroll(page, "PageUp", "scrollY + innerHeight < document.documentElement.scrollHeight - 1")

            page.goto(base + "/#opening")
            reel = check_film(page, page.locator('#opening [data-work="0"]'), 0)
            menu = page.locator("#open-index")
            if width <= 390:
                expect(menu).to_be_visible()
            if menu.is_visible():
                reachable(menu, scroll=False)
                menu.click()
                index = page.locator("#chapter-index")
                expect(index).to_be_visible()
                page.keyboard.press("Escape")
                expect(index).to_be_hidden()
                expect(menu).to_be_focused()
                menu.click()
                index.locator('a[href="#works"], a[href="/#works"]').click()
                expect(index).to_be_hidden()
            else:
                page.locator('header a[href="#works"], header a[href="/#works"]').first.click()
            check_anchor(page, "works")
            visible = page.locator("#works .mv-preview[data-work]:visible")
            expect(visible).to_have_count(6)
            page.locator('#works [data-filter="mv"]').click()
            expect(visible).to_have_count(2)
            assert set(visible.evaluate_all("els => els.map(b => b.dataset.work)")) == {"3", "4"}
            page.locator('#works [data-filter="all"]').click()
            expect(visible).to_have_count(6)
            references = [check_film(page, page.locator(f'#works .mv-preview[data-work="{i}"]'), i)
                          for i in range(6)]
            assert len(set(references)) == 6 and references[0] == reel, "stale reference after switching work"

            # Verify the optional local handoff, without opening or submitting a form.
            page.locator('#works .mv-preview[data-work="4"]').click()
            page.locator("#to-memo").click()
            expect(page.locator("#film-dialog")).to_be_hidden()
            expect(page.locator("#purpose")).to_be_focused()
            reachable(page.locator("#purpose"), scroll=False)
            expect(page.locator("#reference")).to_have_value("4")
            page.locator("#length").select_option(label="30秒以内")
            brief = page.locator("#brief").input_value()
            assert references[4] in brief and "30秒以内" in brief

            page.goto(base + "/#price")
            check_anchor(page, "price")
            pricing = page.locator('#price [data-info="pricing"]')
            info = page.locator("#info-dialog")
            expect(info).to_be_hidden()
            page.evaluate("""() => {
                window.pricingOpens = 0;
                document.addEventListener('framepact:pricing-view', () => window.pricingOpens++);
            }""")
            for opening in (1, 2):
                reachable(pricing)
                pricing.click()
                expect(info).to_be_visible()
                assert page.evaluate("window.pricingOpens") == opening
                if opening == 1:
                    page.keyboard.press("Escape")
                else:
                    info.locator(".dialog-close").click()
                expect(info).to_be_hidden()
                expect(pricing).to_be_focused()

            faqs = page.locator("#faq details")
            assert faqs.count() > 0
            for details in faqs.all():
                summary = details.locator("summary")
                reachable(summary)
                if details.evaluate("d => d.open"):
                    summary.click()
                summary.press("Enter")
                assert details.evaluate("d => d.open && d.innerText.trim() !== d.querySelector('summary').innerText.trim()")
                for link in details.locator("a[href]").all():
                    reachable(link)
                summary.click()
                assert not details.evaluate("d => d.open")

            # Service links now lead to real pages, each retaining the existing inquiry destination.
            for i, href in enumerate(SERVICES):
                link = service_links.nth(i)
                reachable(link)
                link.click()
                expect(page).to_have_url(base + href)
                expect(page.locator("h1")).to_be_visible()
                inquiry(page.locator(f'a[href="{FORM}"]:visible').first)
                page.go_back(wait_until="load")
                expect(service_links).to_have_count(6)

            # The philosophy is a real page; navigation and returning to contact remain usable.
            page.goto(base + "/#human", wait_until="networkidle")
            page.locator('#human a[href="/philosophy.html"]').click()
            assert page.url == base + "/philosophy.html"
            assert page.locator("h1").inner_text().replace("\n", "") == "世界観を大切に。完成の先にある成果まで。"
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, "philosophy overflow")
            assert page.evaluate("window.FramepactAnalytics.isExcluded()")
            page.screenshot(path=str(OUTPUT / f"{width}x{height}-philosophy.png"), full_page=True)
            page.locator('a[href="/#contact"]').click()
            check_anchor(page, "contact")
            page.go_back(wait_until="networkidle")
            assert page.locator("h1").is_visible()
            page.go_back(wait_until="networkidle")
            expect(page).to_have_url(base + "/#human")
            expect(page.locator("#human")).to_be_in_viewport()
            assert page.evaluate("window.FramepactAnalytics.isExcluded() && !window.dataLayer.length")
            assert not errors, errors
            context.close()
        browser.close()
    print("Homepage browser checks passed at four viewport sizes; no forms submitted.")
finally:
    server.shutdown()
    server.server_close()

# Synthetic requests only. Exercise the opt-in form and unchanged fallback separately.
subprocess.run([sys.executable, str(ROOT / "scripts/check-inquiry-browser.py")], check=True)
