"""Debug — try multiple groups with longer wait."""
import asyncio
from playwright.async_api import async_playwright
from fb_crawler.browser.stealth import get_chromium_launch_args, get_stealth_script, get_user_agent


async def debug():
    pw = await async_playwright().start()
    browser = await pw.chromium.launch(headless=False, args=get_chromium_launch_args())

    context = await browser.new_context(
        user_agent=get_user_agent(),
        viewport={"width": 1366, "height": 768},
        locale="en-US",
        storage_state="data/sessions/fb_session.json",
    )
    await context.add_init_script(get_stealth_script())

    page = await context.new_page()

    # First go to homepage to verify login
    print("Going to homepage...")
    await page.goto("https://www.facebook.com/", wait_until="domcontentloaded", timeout=30000)
    await asyncio.sleep(5)
    await page.screenshot(path="debug_home.png")
    print(f"Homepage URL: {page.url}")
    print(f"Homepage title: {await page.title()}")

    # Check if logged in
    body_text = await page.evaluate("() => document.body?.innerText?.substring(0, 200) || ''")
    print(f"Homepage body: {body_text[:200]}")

    # Now try a group — use a known large group
    # Try "Remote Work & Jobs" or similar
    test_groups = [
        ("646581655532668", "Group 1"),
        ("137741957246983", "Group 2"),
    ]

    for group_id, label in test_groups:
        print(f"\n--- {label}: {group_id} ---")
        url = f"https://www.facebook.com/groups/{group_id}/"
        await page.goto(url, wait_until="domcontentloaded", timeout=30000)

        # Wait longer for SPA render
        await asyncio.sleep(20)

        await page.screenshot(path=f"debug_{label}.png")
        print(f"URL: {page.url}")
        print(f"Title: {await page.title()}")

        # Check for articles
        articles = await page.query_selector_all('[role="article"]')
        print(f"Articles: {len(articles)}")

        # Check for any visible text content
        body_text = await page.evaluate("() => document.body?.innerText?.substring(0, 500) || ''")
        print(f"Body text: {body_text[:300]}")

        # Check for post links
        post_links = await page.query_selector_all('a[href*="/posts/"]')
        print(f"Post links: {len(post_links)}")

        if articles or post_links:
            break

    await context.close()
    await browser.close()
    await pw.stop()


if __name__ == "__main__":
    asyncio.run(debug())
