"""Debug DOM structure of Facebook group page."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
from fb_crawler.browser.stealth import get_chromium_launch_args, get_stealth_script, get_user_agent


async def debug():
    pw = await async_playwright().start()
    browser = await pw.chromium.launch(headless=True, args=get_chromium_launch_args())

    context = await browser.new_context(
        user_agent=get_user_agent(),
        viewport={"width": 1366, "height": 768},
        locale="en-US",
        storage_state="data/sessions/fb_session.json",
    )
    await context.add_init_script(get_stealth_script())

    page = await context.new_page()
    group_id = "646581655532668"
    url = f"https://www.facebook.com/groups/{group_id}/"
    print(f"Navigating to {url}...")
    await page.goto(url, wait_until="domcontentloaded", timeout=30000)

    # Wait a bit for JS to render
    await asyncio.sleep(8)

    # Take screenshot
    await page.screenshot(path="debug_group.png", full_page=False)
    print("Screenshot saved to debug_group.png")

    # Dump all role=article elements
    articles = await page.query_selector_all('[role="article"]')
    print(f"\n[role=article] count: {len(articles)}")

    for i, article in enumerate(articles[:5]):
        print(f"\n--- Article {i} ---")
        html = await article.inner_html()
        print(f"HTML length: {len(html)}")
        print(f"HTML preview: {html[:300]}...")

        # Try various selectors
        for sel in ['[data-ad-comet-preview="message"]', 'div[dir="auto"]', 'span[dir="auto"]',
                     'a[href*="/posts/"]', 'a[href*="story_fbid="]', 'abbr', 'time',
                     'a[role="link"] span', 'h2 a', 'img']:
            el = await article.query_selector(sel)
            if el:
                text = await el.text_content()
                href = await el.get_attribute("href")
                src = await el.get_attribute("src")
                print(f"  {sel}: text={text[:50] if text else None} href={href} src={src[:50] if src else None}")

    # Also check for any div with dir=auto (post text containers)
    auto_divs = await page.query_selector_all('div[dir="auto"]')
    print(f"\n\ndiv[dir=auto] count: {len(auto_divs)}")
    for i, div in enumerate(auto_divs[:10]):
        text = await div.text_content()
        if text and len(text.strip()) > 10:
            print(f"  div[{i}]: {text.strip()[:80]}...")

    await context.close()
    await browser.close()
    await pw.stop()


if __name__ == "__main__":
    asyncio.run(debug())
