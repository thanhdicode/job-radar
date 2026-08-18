"""Debug with visible browser — see what Facebook shows."""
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
    group_id = "646581655532668"
    url = f"https://www.facebook.com/groups/{group_id}/"
    print(f"Navigating to {url}...")
    await page.goto(url, wait_until="domcontentloaded", timeout=30000)

    # Wait for content to render
    await asyncio.sleep(15)

    # Screenshot
    await page.screenshot(path="debug_group2.png", full_page=False)
    print("Screenshot saved")

    # Get page title and URL
    title = await page.title()
    current_url = page.url
    print(f"Title: {title}")
    print(f"URL: {current_url}")

    # Check body text
    body = await page.query_selector("body")
    if body:
        text = await body.text_content()
        print(f"Body text (first 500): {text[:500]}")

    # Check all divs with role
    roles = await page.evaluate("""
        () => {
            const els = document.querySelectorAll('[role]');
            const roles = {};
            for (const el of els) {
                const r = el.getAttribute('role');
                roles[r] = (roles[r] || 0) + 1;
            }
            return roles;
        }
    """)
    print(f"\nRoles found: {roles}")

    # Keep browser open for 30s
    print("\nKeeping browser open for 30s...")
    await asyncio.sleep(30)

    await context.close()
    await browser.close()
    await pw.stop()


if __name__ == "__main__":
    asyncio.run(debug())
