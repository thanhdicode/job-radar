"""Auto-join Facebook groups from config.

Usage:
    python -m scripts.join_groups

Joins groups listed in config/groups.yaml that the account hasn't joined yet.
Joins gradually (2-3 per day) to avoid suspicious activity.

Per MASTER_PLAN.md section 20: "Join groups gradually (2-3 per day during warmup)."
"""

from __future__ import annotations

import asyncio
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from fb_crawler.browser.human_behavior import human_sleep
from fb_crawler.browser.proxy import ProxyManager
from fb_crawler.browser.session import SessionManager
from fb_crawler.browser.stealth import get_chromium_launch_args, get_stealth_script, get_user_agent
from fb_crawler.settings import Settings, load_groups, load_settings
from playwright.async_api import async_playwright


class _SimpleAntiSettings:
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


async def join_one_group(page, group_url: str) -> bool:
    """Attempt to join a single group. Returns True if joined or already member."""
    try:
        await page.goto(group_url, wait_until="domcontentloaded", timeout=60000)
        await asyncio.sleep(random.uniform(3, 6))

        # Look for Join button
        join_selectors = [
            'button:has-text("Join")',
            'div[role="button"]:has-text("Join")',
            'a:has-text("Join Group")',
            'button[aria-label*="Join"]',
        ]

        for selector in join_selectors:
            try:
                el = await page.query_selector(selector)
                if el:
                    await el.click()
                    await asyncio.sleep(random.uniform(3, 8))
                    print(f"  Joined: {group_url}")
                    return True
            except Exception:
                continue

        # Check if already a member
        already = await page.query_selector(
            'button:has-text("Joined"), div[role="button"]:has-text("Member")'
        )
        if already:
            print(f"  Already a member: {group_url}")
            return True

        print(f"  Could not find Join button: {group_url}")
        return False
    except Exception as exc:
        print(f"  Error joining {group_url}: {exc}")
        return False


async def main() -> None:
    settings = load_settings()
    session_manager = SessionManager(settings.crawler.session_file)
    proxy_manager = ProxyManager(settings.proxy)

    groups_data = load_groups()
    enabled_groups = [g for g in groups_data if g.get("enabled", True)]

    max_per_run = 3  # Join max 2-3 groups per run (per MASTER_PLAN policy)

    print("=== Auto Join Groups ===")
    print(f"Total enabled groups: {len(enabled_groups)}")
    print(f"Will join max {max_per_run} groups this run.")
    print()

    pw = await async_playwright().start()

    launch_args = get_chromium_launch_args()
    proxy_config = proxy_manager.get_launch_args(sticky=True)

    launch_kwargs = {"headless": False, "args": launch_args}
    launch_kwargs.update(proxy_config)

    browser = await pw.chromium.launch(**launch_kwargs)

    storage_state = await session_manager.load_state()
    if not storage_state:
        print("ERROR: No saved session. Run login_manual.py first.")
        await browser.close()
        await pw.stop()
        return

    context = await browser.new_context(
        user_agent=get_user_agent(),
        viewport={
            "width": settings.crawler.viewport_width,
            "height": settings.crawler.viewport_height,
        },
        locale=settings.crawler.locale,
        timezone_id=settings.crawler.timezone,
        storage_state=storage_state,
    )
    await context.add_init_script(get_stealth_script())

    page = await context.new_page()

    joined_count = 0
    for group in enabled_groups:
        if joined_count >= max_per_run:
            print(f"\nReached max {max_per_run} groups for this run.")
            break

        print(f"[{joined_count + 1}] Joining: {group['url']}")
        success = await join_one_group(page, group["url"])
        if success:
            joined_count += 1

        # Delay between joins (60-120s)
        if joined_count < max_per_run:
            delay = random.uniform(60, 120)
            print(f"  Waiting {round(delay, 1)}s before next join...")
            await asyncio.sleep(delay)

    # Save updated session
    await session_manager.save_state(context)
    print(f"\nJoined {joined_count} groups this run.")
    print("Run again later to join more groups (max 2-3 per day).")

    await context.close()
    await browser.close()
    await pw.stop()


if __name__ == "__main__":
    asyncio.run(main())
