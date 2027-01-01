"""Homepage inquiry regression checks; no network, form submission or analytics hits."""
import json
from html.parser import HTMLParser
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
FORM = "https://docs.google.com/forms/d/e/1FAIpQLSeS-G-8U9p5-zMiFGaH3Y0TZjswVbvKOLl1Rg1_uK2GKw0blg/viewform"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.nodes, self.stack = [], []
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        node = {"tag": tag, "attrs": dict(attrs), "text": "",
                "parents": tuple((n["tag"], n["attrs"].get("id")) for n in self.stack)}
        self.nodes.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i]["tag"] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        for node in self.stack:
            node["text"] += data

    def select(self, tag=None, **attrs):
        return [n for n in self.nodes if (tag is None or n["tag"] == tag)
                and all(n["attrs"].get(k) == v for k, v in attrs.items())]


class HomepageInquiryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.page = Page((ROOT / "index.html").read_text(encoding="utf-8"))

    def test_search_and_social_metadata_match_visible_service(self):
        p = self.page
        titles = p.select("title")
        self.assertEqual(len(titles), 1)
        title = titles[0]["text"]
        self.assertEqual(title, "AI動画制作の費用・納期と制作実績｜企業PR・研修・MV｜FRAMEPACT")
        for attr, key in [("property", "og:title"), ("name", "twitter:title")]:
            self.assertEqual(p.select("meta", **{attr: key})[0]["attrs"]["content"], title)
        description = p.select("meta", name="description")[0]["attrs"]["content"]
        for attr, key in [("property", "og:description"), ("name", "twitter:description")]:
            self.assertEqual(p.select("meta", **{attr: key})[0]["attrs"]["content"], description)
        data = json.loads(p.select("script", type="application/ld+json")[0]["text"])
        webpage = next(n for n in data["@graph"] if n["@type"] == "WebPage")
        self.assertEqual(webpage["name"], title)
        self.assertEqual(webpage["description"], description)
        self.assertEqual([n["attrs"]["href"] for n in p.select("link", rel="canonical")], ["https://framepact.jp/"])

    def test_opening_has_direct_consultation_and_pricing_links(self):
        opening = self.page.select("section", id="opening")[0]
        self.assertNotIn("hidden", opening["attrs"])
        self.assertNotEqual(opening["attrs"].get("aria-hidden"), "true")
        self.assertNotIn("inert", opening["attrs"])
        links = [n for n in self.page.select("a") if ("section", "opening") in n["parents"]]
        primary = [n for n in links if "gold-button" in n["attrs"].get("class", "").split()]
        self.assertEqual(len(primary), 1)
        self.assertEqual(primary[0]["attrs"]["href"], FORM)
        self.assertEqual(primary[0]["attrs"]["target"], "_blank")
        self.assertIn("noopener", primary[0]["attrs"]["rel"].split())
        self.assertEqual(primary[0]["text"], "動画の費用と納期を相談する")
        self.assertIn("別タブ", primary[0]["attrs"]["aria-label"])
        self.assertTrue(any(n["attrs"].get("href") == "#price" for n in links))
        price = self.page.select("section", id="price")[0]
        self.assertNotIn("hidden", price["attrs"])
        self.assertTrue(any(("section", "price") in n["parents"] and
                            n["attrs"].get("href") == "/ai-video-price.html#price-guide"
                            for n in self.page.select("a")))
        self.assertIn("15万円〜（税抜）", opening["text"])

    def test_scroll_sections_and_brand_heading_are_preserved(self):
        p = self.page
        sections = [n for n in p.select("section") if ("main", "story") in n["parents"]]
        self.assertEqual([n["attrs"]["id"] for n in sections],
                         ["opening", "works", "possibilities", "price", "process", "human", "faq", "contact"])
        for n in sections:
            self.assertNotIn("hidden", n["attrs"])
            self.assertNotIn("inert", n["attrs"])
            self.assertNotEqual(n["attrs"].get("aria-hidden"), "true")
            self.assertEqual(len(p.select(id=n["attrs"]["aria-labelledby"])), 1)
        self.assertEqual(len(p.select("h1")), 1)
        self.assertEqual(p.select("h1")[0]["text"], "AI×動画制作お客様に感動体験を。気持ちが伝わる動画制作")
        self.assertTrue(p.select("a", href="#works"))
        self.assertEqual({n["attrs"]["data-service"] for n in p.nodes if "data-service" in n["attrs"]}, set("012345"))
        self.assertTrue(p.select("button", **{"data-work": "0"}))
        self.assertTrue(p.select("a", href="/customer-voices.html"))

    def test_contact_explains_what_to_share_without_new_form(self):
        contact = self.page.select("section", id="contact")[0]
        for label in ["用途", "希望納期", "ご予算", "分かる範囲"]:
            self.assertIn(label, contact["text"])
        self.assertFalse(self.page.select("form"))
        self.assertIn("相談する", contact["text"])
        cards = self.page.select("a", **{"data-cta-location": "homepage_card"})
        self.assertEqual(len(cards), 6)
        for card in cards:
            self.assertEqual(card["attrs"]["href"], FORM)
            self.assertEqual(card["text"], "この作品に近い動画の見積もりを相談する")
            self.assertIn(card["text"], card["attrs"]["aria-label"])
        faq = self.page.select("section", id="faq")[0]
        self.assertIn("30秒以内のシンプルプランは税抜15万円から。納期は通常3〜4週間で、内容や確認日程によって変わります。", faq["text"])
        self.assertTrue(any(("section", "faq") in n["parents"] for n in self.page.select("a", href="#price")))
        analytics_scripts = [n["attrs"].get("src", "") for n in self.page.select("script")
                             if n["attrs"].get("src", "").split("?", 1)[0] == "/framepact-analytics.js"]
        self.assertEqual(len(analytics_scripts), 1)
        self.assertTrue(analytics_scripts[0].startswith("/framepact-analytics.js?v="))
        cinema_scripts = [n["attrs"].get("src", "") for n in self.page.select("script")
                          if n["attrs"].get("src", "").split("?", 1)[0] == "/framepact-cinema.js"]
        self.assertEqual(len(cinema_scripts), 1)
        self.assertTrue(cinema_scripts[0].startswith("/framepact-cinema.js?v="))

    def test_service_page_consultation_guidance_preserves_destinations(self):
        for filename in ["corporate-ai-video.html", "ai-video-price.html", "corporate-pr-video.html",
                         "recruit-video.html", "training-video.html", "event-video.html", "no-material-ai-video.html"]:
            with self.subTest(page=filename):
                p = Page((ROOT / filename).read_text(encoding="utf-8"))
                self.assertEqual(len(p.select("link", href="/framepact-responsive.css?v=20261031")), 1)
                self.assertEqual(len(p.select("link", href="/framepact-consultation.css?v=20261216")), 1)
                self.assertEqual(len(p.select("p", **{"class": "consultation-help"})), 1)
                self.assertIn("ご相談・お見積もりは無料です。", p.select("p", **{"class": "consultation-help"})[0]["text"])
                contact = p.select("section", id="contact")
                self.assertEqual(len(contact), 1)
                self.assertTrue(any(n["attrs"].get("href") == FORM for n in p.select("a")
                                    if ("section", "contact") in n["parents"]))

    def test_no_javascript_fallback_has_real_destinations(self):
        links = [n for n in self.page.select("a") if ("noscript", None) in n["parents"]]
        hrefs = {n["attrs"]["href"] for n in links}
        self.assertEqual(len({h for h in hrefs if h.startswith("https://youtu.be/")}), 5)
        self.assertIn("/videos/framepact-showreel.mp4", hrefs)
        # The main document itself now has permanent, script-independent links.
        always = [n for n in self.page.select("a")
                  if not any(t in ("noscript", "dialog") for t, _ in n["parents"])]
        self.assertTrue(any(n["attrs"].get("href") == "/ai-video-price.html" for n in always))
        for section in ("opening", "contact"):
            self.assertTrue(any(("section", section) in n["parents"] and n["attrs"].get("href") == FORM
                                for n in always))
        self.assertFalse(hrefs.intersection({"/", "https://framepact.jp/", "#"}))


if __name__ == "__main__":
    unittest.main()
