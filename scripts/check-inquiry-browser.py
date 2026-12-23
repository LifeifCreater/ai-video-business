#!/usr/bin/env python3
"""Exercise real inquiry UI on a mocked production origin; no external requests or real sends."""
import argparse
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://framepact.jp"
API = ORIGIN + "/api/inquiries"
GOOGLE = "https://docs.google.com/forms/d/e/1FAIpQLSeS-G-8U9p5-zMiFGaH3Y0TZjswVbvKOLl1Rg1_uK2GKw0blg/viewform"
EMBED = GOOGLE + "?embedded=true"
CSP = next(line.split(":", 1)[1].strip() for line in (ROOT / "_headers").read_text().splitlines()
           if line.strip().lower().startswith("content-security-policy:"))
EMAIL = "fixture-contact@invalid.example"
NAME = "架空問合せ担当者"
MESSAGE = "テスト専用のお問い合わせ。制作時期は未定です。"
SHORTCUT = "header .contact-shortcut"


class Mocks:
    def __init__(self, enabled):
        # None uses unmodified production HTML. Only boolean cases opt into the future inbox.
        self.enabled = enabled
        self.embeds = 0
        self.probes = 0
        self.posts = []
        self.pending = []
        self.unexpected = []

    def route(self, route):
        req = route.request
        url = urlsplit(req.url)
        if (self.enabled is None and req.url == EMBED and req.method == "GET"
                and req.is_navigation_request()):
            self.embeds += 1
            return route.fulfill(content_type="text/html; charset=utf-8",
                                 body='<label>テスト入力<input id="mock-answer"></label>')
        if req.url == API:
            if req.method == "GET":
                self.probes += 1
                return route.fulfill(json={"enabled": self.enabled})
            if req.method == "POST" and self.enabled:
                self.posts.append(req.post_data_json)
                self.pending.append(route)  # Hold the response until we check the pending UI.
                return
        if req.method != "GET" or (url.hostname == "docs.google.com" and req.is_navigation_request()):
            self.unexpected.append((req.method, url.hostname))
        if req.method == "GET" and req.url.startswith(ORIGIN + "/"):
            path = (ROOT / (url.path.lstrip("/") or "index.html")).resolve()
            if path.parent == ROOT and path.suffix in {".html", ".css", ".js"} and path.is_file():
                if path.suffix == ".html":
                    html = path.read_text(encoding="utf-8")
                    if self.enabled is not None:
                        html, tags = re.subn(r'<script\b(?=[^>]*\bsrc="/framepact-contact\.js[?"])',
                                             '<script data-inbox="1"', html)
                        assert tags == 1, "Missing or duplicate contact script in fixture"
                    return route.fulfill(body=html, content_type="text/html; charset=utf-8",
                                         headers={"Content-Security-Policy": CSP})
                return route.fulfill(path=path)
        # Deliberately no continue_ or route.fetch, including for GA, media and Google Forms.
        route.abort()


def events(page):
    return page.evaluate("() => window.dataLayer.filter(x=>x[0]==='event').map(x=>x[1])")


def check_no_leaks(page, mock):
    assert not mock.unexpected, mock.unexpected
    snapshot = page.evaluate("""() => JSON.stringify([window.dataLayer, localStorage, sessionStorage,
        location.href, performance.getEntriesByType('resource').map(x=>decodeURI(x.name))])""")
    for private_value in [EMAIL, NAME, MESSAGE] + [p["id"] for p in mock.posts]:
        assert private_value not in snapshot, "Private field or receipt ID leaked outside the request"
    assert "generate_lead" not in events(page), "A receipt is not a qualified lead"


def open_dialog(page, link):
    link.click()
    dialog = page.locator("dialog#fp-inquiry")
    expect(dialog).to_be_visible()
    assert dialog.evaluate("""d=>d.matches(':modal') && d.contains(document.activeElement) &&
        d.scrollWidth<=d.clientWidth+1 && d.getBoundingClientRect().right<=innerWidth+1 &&
        d.getBoundingClientRect().left>=-1 && document.documentElement.scrollWidth<=innerWidth+1""")
    assert len(page.context.pages) == 1
    return dialog


def check_embedded(page, mock):
    header = page.locator(SHORTCUT)
    assert mock.probes == mock.embeds == 0, "Do not contact the inbox or load Google Forms at page load"
    assert "contact_form_click" not in events(page)
    dialog = open_dialog(page, header)
    iframe = dialog.locator("iframe[title]")
    expect(iframe).to_be_visible()
    expect(iframe).to_have_attribute("src", EMBED)
    assert iframe.get_attribute("title").strip()
    fallback = dialog.locator(f'a[href="{GOOGLE}"]')
    expect(fallback).to_be_visible()
    expect(fallback).to_have_attribute("target", "_blank")
    assert "noopener" in fallback.get_attribute("rel").split()
    close = dialog.locator("button.fp-x")
    expect(close).to_be_visible()
    answer = dialog.frame_locator("iframe[title]").locator("#mock-answer")
    answer.fill(MESSAGE)
    assert events(page).count("contact_form_click") == 1
    close.focus()
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    expect(header).to_be_focused()
    open_dialog(page, page.locator('#works a[data-portfolio-id="mv-1"]'))
    expect(answer).to_have_value(MESSAGE)
    assert "女騎士" in dialog.locator(".fp-example").text_content()
    expect(dialog.locator("button.fp-copy")).to_have_count(1)  # Can be collapsed on phones.
    assert events(page).count("contact_form_click") == 2
    close.click()
    expect(dialog).to_be_hidden()
    open_dialog(page, header)
    expect(answer).to_have_value(MESSAGE)
    assert mock.embeds == 1, "Reopening must not reload the embedded form"
    assert not mock.probes and not mock.posts
    assert events(page).count("contact_form_click") == 3
    assert "inquiry_saved" not in events(page)
    check_no_leaks(page, mock)


def check_enabled(page, mock):
    header = page.locator(SHORTCUT)
    open_dialog(page, header)
    page.keyboard.press("Escape")
    expect(page.locator("#fp-inquiry")).to_be_hidden()
    expect(header).to_be_focused()
    assert not mock.posts
    assert events(page).count("inquiry_open") == 1
    assert "inquiry_start" not in events(page)
    work = page.locator('#reference option[value="3"]').text_content()
    dialog = open_dialog(page, page.locator('#works a[data-portfolio-id="mv-1"]'))
    expect(dialog.locator('[name="work"]')).to_have_value(work)
    assert events(page).count("inquiry_open") == 2
    form = dialog.locator("form")
    send = form.locator('[type="submit"]')
    form.locator('[name="email"]').fill(EMAIL)
    form.locator('[name="name"]').fill(NAME)
    form.locator('[name="message"]').fill(MESSAGE)
    consent = form.locator('[name="consent"]')
    assert consent.evaluate("el=>el.required && !el.checked")
    form.evaluate("el=>el.requestSubmit()")
    assert not mock.posts
    consent.check()
    assert events(page).count("inquiry_start") == 1
    assert "inquiry_saved" not in events(page)
    # Submit twice without releasing the first request (including keyboard-style resubmission).
    send.evaluate("b=>{const f=b.form;b.click();f.requestSubmit()}")
    expect(send).to_be_disabled()
    page.wait_for_function("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
    assert len(mock.posts) == len(mock.pending) == 1, "Expected exactly one pending request"
    first = mock.posts[0]
    assert first["email"] == EMAIL and first["name"] == NAME and first["message"] == MESSAGE
    assert first["work"] == work and first["consent"] is True and first["website"] == ""
    assert first["id"] and all(key in first for key in ("purpose", "duration", "budget"))
    assert "inquiry_saved" not in events(page)
    mock.pending.pop().fulfill(status=503, json={"ok": False})
    expect(send).to_be_enabled()
    expect(form.locator('[name="message"]')).to_have_value(MESSAGE)
    assert events(page).count("inquiry_error") == 1 and "inquiry_saved" not in events(page)
    check_no_leaks(page, mock)
    with page.expect_request(lambda req: req.url == API and req.method == "POST"):
        send.click()
    expect(send).to_be_disabled()
    assert len(mock.posts) == 2 and len(mock.pending) == 1
    assert mock.posts[-1]["id"] == first["id"], "Same payload retry must reuse idempotency ID"
    mock.pending.pop().fulfill(json={"ok": True, "id": first["id"]})
    page.wait_for_function("()=>window.dataLayer.some(x=>x[1]==='inquiry_saved')")
    assert events(page).count("inquiry_saved") == 1
    check_no_leaks(page, mock)
    page.goto(ORIGIN + "/corporate-pr-video.html", wait_until="networkidle")
    open_dialog(page, page.locator('#contact a[href^="https://docs.google.com/forms/"]').first)
    page.keyboard.press("Escape")
    assert len(mock.posts) == 2
    check_no_leaks(page, mock)


def check(browser, width, height, enabled):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  reduced_motion="reduce", service_workers="block")
    context.set_default_timeout(4000)
    mock = Mocks(enabled)
    context.route("**/*", mock.route)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        page.goto(ORIGIN + "/", wait_until="networkidle")
        if enabled is not None:
            assert mock.probes, "No inquiry availability probe on the homepage"
        if enabled is None:
            check_embedded(page, mock)
        elif enabled:
            check_enabled(page, mock)
        else:
            link = page.locator(SHORTCUT)
            expect(link).to_have_attribute("href", GOOGLE)
            expect(link).to_have_attribute("target", "_blank")
            assert "noopener" in link.get_attribute("rel").split()
            # Observe whether the page would intercept, then always cancel actual navigation.
            assert link.evaluate("""a=>{let handled;
                window.addEventListener('click',e=>{handled=e.defaultPrevented;e.preventDefault()},{once:true});
                a.click();return handled===false;}""")
            expect(page.locator("#fp-inquiry")).to_be_hidden()
            assert not mock.posts and "inquiry_open" not in events(page)
            check_no_leaks(page, mock)
        assert not errors, errors
        print(f"{width}x{height}, enabled={enabled}: OK")
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", default=os.environ.get("CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=args.chromium, args=[
            "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"
        ])
        for size in [(375, 667), (1440, 900)]:
            for available in (None, False, True):
                check(chromium, *size, available)
        chromium.close()
