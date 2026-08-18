"""Manual Facebook login — opens browser for interactive login.

Usage:
    python -m scripts.login_manual

This opens a visible browser window. Log in to Facebook manually,
then return to the terminal and press Enter to save the session.
The saved session is used by the crawler for automated scraping.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

# Add src to path for imports
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from fb_crawler.browser.proxy import ProxyManager
from fb_crawler.browser.session import SessionManager
from fb_crawler.browser.stealth import get_chromium_launch_args, get_stealth_script, get_user_agent
from fb_crawler.settings import load_settings
from playwright.async_api import async_playwright


async def main() -> None:
    settings = load_settings()
    session_manager = SessionManager(settings.crawler.session_file)
    proxy_manager = ProxyManager(settings.proxy)

    print("Launching browser for manual Facebook login...")
    print(f"Session will be saved to: {settings.crawler.session_file}")
    print()

    pw = await async_playwright().start()

    launch_args = get_chromium_launch_args()
    proxy_config = proxy_manager.get_launch_args(sticky=True)

    launch_kwargs = {
        "headless": False,
        "args": launch_args,
    }
    launch_kwargs.update(proxy_config)

    browser = await pw.chromium.launch(**launch_kwargs)

    context = await browser.new_context(
        user_agent=get_user_agent(),
        viewport={
            "width": settings.crawler.viewport_width,
            "height": settings.crawler.viewport_height,
        },
        locale=settings.crawler.locale,
        timezone_id=settings.crawler.timezone,
    )

    await context.add_init_script(get_stealth_script())

    page = await context.new_page()
    await page.goto("https://www.facebook.com/login", wait_until="domcontentloaded")

    print("Browser opened. Please log in to Facebook.")
    print("After logging in, return here and press Enter to save the session.")
    print()

    # Wait for user to press Enter
    await asyncio.get_event_loop().run_in_executor(None, input)

    # Save session
    await session_manager.save_state(context)
    print(f"Session saved successfully to {settings.crawler.session_file}")

    # Verify session
    valid = await session_manager.is_logged_in(page)
    if valid:
        print("Session verified — you are logged in.")
    else:
        print("WARNING: Session may not be valid. Please try again.")

    await context.close()
    await browser.close()
    await pw.stop()


if __name__ == "__main__":
    asyncio.run(main())
