"""Cookie warming script — browse external sites to build cookie history.

A new Facebook account with an empty cookie jar is a strong bot signal.
This script browses news sites, e-commerce, and SaaS sites over 7-10 days
to accumulate third-party cookies from 140+ domains.

Usage:
    python -m scripts.cookie_warmup

Per MASTER_PLAN.md section 20 (Facebook Browser Crawler Policy):
- 2 sessions per day, 15-25 minutes each
- Visit: news sites, e-commerce, SaaS marketing sites
- Include facebook.com visits with feed scrolling
- Realistic inter-page timing
"""

from __future__ import annotations

import asyncio
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from fb_crawler.browser.human_behavior import human_scroll, human_sleep
from fb_crawler.browser.proxy import ProxyManager
from fb_crawler.browser.session import SessionManager
from fb_crawler.browser.stealth import get_chromium_launch_args, get_stealth_script, get_user_agent
from fb_crawler.settings import load_settings
from playwright.async_api import async_playwright

# Sites to visit for cookie warming
WARMUP_SITES = {
    "news": [
        "https://www.bbc.com",
        "https://www.reuters.com",
        "https://www.cnn.com",
        "https://vnexpress.net",
        "https://tuoitre.vn",
        "https://dantri.com.vn",
        "https://techcrunch.com",
        "https://www.theverge.com",
    ],
    "ecommerce": [
        "https://www.amazon.com",
        "https://www.ebay.com",
        "https://shopee.vn",
        "https://tiki.vn",
        "https://www.etsy.com",
    ],
    "saas": [
        "https://mailchimp.com",
        "https://www.canva.com",
        "https://www.figma.com",
        "https://notion.so",
        "https://slack.com",
    ],
    "social": [
        "https://www.facebook.com",
        "https://www.youtube.com",
        "https://www.reddit.com",
    ],
}


async def browse_site(page, url: str, duration_seconds: int = 120) -> None:
    """Browse a single site with human-like behavior."""
    try:
        await page.goto(url, wait_until="domcontentloaded", timeout=30000)
        await asyncio.sleep(random.uniform(3, 6))

        # Scroll the page
        await human_scroll(page, _SimpleAntiSettings(), scroll_count=3)

        # Sometimes click a link
        if random.random() < 0.3:
            links = await page.query_selector_all("a[href]")
            if links:
                random_link = random.choice(links[:20])
                try:
                    href = await random_link.get_attribute("href")
                    if href and href.startswith("http"):
                        await asyncio.sleep(random.uniform(2, 5))
                        await page.goto(href, wait_until="domcontentloaded", timeout=30000)
                        await asyncio.sleep(random.uniform(5, 15))
                        await human_scroll(page, _SimpleAntiSettings(), scroll_count=2)
                except Exception:
                    pass

        # Remain on page for a while
        remaining = max(0, duration_seconds - 30)
        await asyncio.sleep(remaining)
    except Exception as exc:
        print(f"  Error browsing {url}: {exc}")


class _SimpleAntiSettings:
    """Minimal anti-detection settings for warmup script."""
    action_delay_min = 8
    action_delay_max = 22
    action_delay_mode = 12
    typing_delay_min = 50
    typing_delay_max = 150
    mouse_frames = 30
    scroll_pause_min = 2
    scroll_pause_max = 5
    scroll_back_probability = 0.15
    backspace_probability = 0.05


async def main() -> None:
    settings = load_settings()
    session_manager = SessionManager(settings.crawler.session_file)
    proxy_manager = ProxyManager(settings.proxy)

    print("=== Cookie Warming Script ===")
    print("This script browses external sites to build cookie history.")
    print("Run 2 sessions per day for 7-10 days before active crawling.")
    print(f"Session duration: ~15-25 minutes")
    print()

    pw = await async_playwright().start()

    launch_args = get_chromium_launch_args()
    proxy_config = proxy_manager.get_launch_args(sticky=True)

    launch_kwargs = {"headless": False, "args": launch_args}
    launch_kwargs.update(proxy_config)

    browser = await pw.chromium.launch(**launch_kwargs)

    storage_state = await session_manager.load_state()
    context_kwargs = {
        "user_agent": get_user_agent(),
        "viewport": {
            "width": settings.crawler.viewport_width,
            "height": settings.crawler.viewport_height,
        },
        "locale": settings.crawler.locale,
        "timezone_id": settings.crawler.timezone,
    }
    if storage_state:
        context_kwargs["storage_state"] = storage_state

    context = await browser.new_context(**context_kwargs)
    await context.add_init_script(get_stealth_script())

    page = await context.new_page()

    # Build a list of sites to visit this session
    all_sites: list[str] = []
    for category_sites in WARMUP_SITES.values():
        all_sites.extend(category_sites)

    # Shuffle and select ~8-12 sites
    random.shuffle(all_sites)
    sites_to_visit = all_sites[:random.randint(8, 12)]

    # Always include facebook.com
    if "https://www.facebook.com" not in sites_to_visit:
        sites_to_visit.append("https://www.facebook.com")

    print(f"Visiting {len(sites_to_visit)} sites this session...")

    for i, url in enumerate(sites_to_visit):
        print(f"  [{i+1}/{len(sites_to_visit)}] Browsing {url}...")
        duration = random.randint(60, 180)
        await browse_site(page, url, duration)
        # Inter-site delay
        await asyncio.sleep(random.uniform(5, 15))

    # Save updated session (with new cookies)
    await session_manager.save_state(context)
    print(f"\nSession saved. Cookies accumulated from {len(sites_to_visit)} sites.")

    await context.close()
    await browser.close()
    await pw.stop()

    print("\nCookie warming session complete. Run again later today.")


if __name__ == "__main__":
    asyncio.run(main())
