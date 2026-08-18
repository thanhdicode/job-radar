"""Find real Facebook groups the user is actually a member of."""
import asyncio
from playwright.async_api import async_playwright
from fb_crawler.browser.stealth import get_chromium_launch_args, get_stealth_script, get_user_agent


async def find_groups():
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

    # Go to the user's groups page
    print("Going to groups page...")
    await page.goto("https://www.facebook.com/groups/", wait_until="domcontentloaded", timeout=30000)
    await asyncio.sleep(10)

    await page.screenshot(path="debug_groups_list.png")
    print(f"URL: {page.url}")

    # Extract group links
    group_links = await page.evaluate("""
        () => {
            const links = document.querySelectorAll('a[href*="/groups/"]');
            const groups = [];
            for (const link of links) {
                const href = link.href;
                const text = link.textContent?.trim() || '';
                // Only collect group feed links (not /groups/ root)
                const match = href.match(/\\/groups\\/([^/]+)\\/?$/);
                if (match && match[1] && text.length > 2) {
                    groups.push({ id: match[1], name: text, url: href });
                }
            }
            return groups;
        }
    """)

    print(f"\nFound {len(group_links)} groups:")
    for g in group_links[:30]:
        print(f"  id={g['id']}  name={g['name'][:50]}  url={g['url']}")

    # Also try searching for job groups
    print("\n\nSearching for 'tuyển dụng IT' groups...")
    await page.goto("https://www.facebook.com/search/groups/?q=tuy%E1%BB%83n%20d%E1%BB%A5ng%20IT", wait_until="domcontentloaded", timeout=30000)
    await asyncio.sleep(10)

    await page.screenshot(path="debug_search_groups.png")

    search_links = await page.evaluate("""
        () => {
            const links = document.querySelectorAll('a[href*="/groups/"]');
            const groups = [];
            for (const link of links) {
                const href = link.href;
                const text = link.textContent?.trim() || '';
                const match = href.match(/\\/groups\\/([^/]+)\\/?$/);
                if (match && match[1] && text.length > 2) {
                    groups.push({ id: match[1], name: text, url: href });
                }
            }
            return groups;
        }
    """)

    print(f"\nSearch found {len(search_links)} groups:")
    for g in search_links[:20]:
        print(f"  id={g['id']}  name={g['name'][:50]}  url={g['url']}")

    await context.close()
    await browser.close()
    await pw.stop()


if __name__ == "__main__":
    asyncio.run(find_groups())
