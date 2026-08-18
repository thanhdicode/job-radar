"""Quick test for headless browser poller."""
import asyncio
from pathlib import Path

from fb_crawler.graphql.headless_browser import HeadlessBrowserPoller


async def test():
    browser = HeadlessBrowserPoller(
        session_file="data/sessions/fb_session.json",
        headless=True,
        timeout_seconds=25,
    )

    print("Starting headless browser...")
    await browser.start()

    print("Checking session...")
    valid = await browser.is_session_valid()
    print(f"Session valid: {valid}")

    if not valid:
        print("Session invalid — need to re-login")
        await browser.stop()
        return

    group_id = "laptrinhvienit"
    print(f"\nFetching posts for group {group_id}...")

    # Debug: navigate manually and take screenshot
    page = await browser._context.new_page()
    url = f"https://www.facebook.com/groups/{group_id}/"
    await page.goto(url, wait_until="domcontentloaded", timeout=30000)
    await asyncio.sleep(15)
    await page.evaluate("window.scrollTo(0, 800)")
    await asyncio.sleep(5)
    await page.screenshot(path="debug_headless_group.png")
    print(f"Screenshot saved. URL: {page.url}")

    # Check DOM
    articles = await page.query_selector_all('[role="article"]')
    print(f"Articles: {len(articles)}")
    auto_divs = await page.query_selector_all('div[dir="auto"]')
    print(f"div[dir=auto]: {len(auto_divs)}")
    body_text = await page.evaluate("() => document.body?.innerText?.substring(0, 300) || ''")
    print(f"Body: {body_text[:300]}")
    await page.close()

    posts = await browser.fetch_group_posts(group_id, count=10)
    print(f"Posts found: {len(posts)}")
    for p in posts[:5]:
        print(f"  post_id={p.post_id}")
        print(f"  author={p.author_name}")
        print(f"  text={p.text[:100]}...")
        print(f"  url={p.post_url}")
        print()

    await browser.stop()
    print("Done!")


if __name__ == "__main__":
    asyncio.run(test())
