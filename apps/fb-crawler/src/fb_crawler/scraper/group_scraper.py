"""Group scraper — scrape posts from a Facebook group.

Based on patterns from jwmoss/forage and thanh2004nguyen/facebook-group-scraper:
- Navigate to group feed
- Scroll to load posts
- Parse each post element
- Return structured FbPost objects
- Incremental: only return posts newer than last checkpoint
"""

from __future__ import annotations

import asyncio
import random
import re
from datetime import datetime
from typing import Any

from playwright.async_api import BrowserContext, Page
from structlog import get_logger

from ..browser.human_behavior import (
    human_scroll,
    human_sleep,
    random_idle_action,
)
from ..models import FbPost, GroupConfig
from ..settings import AntiDetectionSettings, CrawlerSettings
from .post_parser import parse_post_element

logger = get_logger(__name__)


class GroupScrapeResult:
    """Result of scraping a single group."""

    def __init__(
        self,
        group_id: str,
        posts: list[FbPost],
        duration_seconds: float,
        errors: list[str] | None = None,
    ) -> None:
        self.group_id = group_id
        self.posts = posts
        self.duration_seconds = duration_seconds
        self.errors = errors or []
        self.last_post_timestamp: datetime | None = (
            max((p.timestamp for p in posts if p.timestamp), default=None)
            if posts
            else None
        )


async def scrape_group(
    context: BrowserContext,
    group: GroupConfig,
    crawler_settings: CrawlerSettings,
    anti_settings: AntiDetectionSettings,
    max_posts: int = 50,
) -> GroupScrapeResult:
    """Scrape posts from a single Facebook group.

    Args:
        context: Browser context with valid session.
        group: Group configuration (URL, ID, locale).
        crawler_settings: Crawler settings.
        anti_settings: Anti-detection settings.
        max_posts: Maximum posts to fetch.

    Returns:
        GroupScrapeResult with scraped posts.
    """
    start_time = datetime.now()
    posts: list[FbPost] = []
    errors: list[str] = []
    seen_post_ids: set[str] = set()

    page = await context.new_page()
    try:
        # Navigate to group feed
        group_url = group.url
        if not group_url.endswith("/"):
            group_url += "/"

        logger.info("navigating_to_group", group_id=group.id, url=group_url)
        await page.goto(group_url, wait_until="domcontentloaded", timeout=60000)

        # Wait for feed to load
        await asyncio.sleep(random.uniform(3, 6))

        # Check for login redirect or error
        current_url = page.url
        if "login" in current_url or "login_device_based" in current_url:
            errors.append("session_expired_redirect_to_login")
            logger.error("session_expired", group_id=group.id)
            return GroupScrapeResult(group.id, posts, 0, errors)

        # Extract group name from page
        group_name = await _extract_group_name(page)

        # Scroll and collect posts
        scroll_attempts = 0
        max_scroll_attempts = 10

        while len(posts) < max_posts and scroll_attempts < max_scroll_attempts:
            # Find post elements on the page
            post_elements = await _find_post_elements(page)

            for post_el in post_elements:
                if len(posts) >= max_posts:
                    break

                try:
                    post = await parse_post_element(post_el, group.id, group_name, group.url)
                    if post and post.post_id not in seen_post_ids:
                        seen_post_ids.add(post.post_id)
                        posts.append(post)
                        logger.debug(
                            "post_parsed",
                            group_id=group.id,
                            post_id=post.post_id,
                            has_text=bool(post.text),
                        )
                except Exception as exc:
                    logger.warning("post_parse_error", error=str(exc))
                    errors.append(f"post_parse_error: {exc}")

            # Scroll down to load more posts
            scroll_attempts += 1
            await human_scroll(page, anti_settings, scroll_count=2)
            await human_sleep(anti_settings)

            # Random idle action to appear human
            if random.random() < 0.3:
                await random_idle_action(page, anti_settings)

        duration = (datetime.now() - start_time).total_seconds()
        logger.info(
            "group_scraped",
            group_id=group.id,
            posts_found=len(posts),
            duration_seconds=round(duration, 2),
        )

        return GroupScrapeResult(group.id, posts, duration, errors)

    except Exception as exc:
        duration = (datetime.now() - start_time).total_seconds()
        errors.append(f"group_scrape_error: {exc}")
        logger.error("group_scrape_failed", group_id=group.id, error=str(exc))
        return GroupScrapeResult(group.id, posts, duration, errors)
    finally:
        await page.close()


async def _find_post_elements(page: Page) -> list[Any]:
    """Find post container elements on the page.

    Uses multiple selector strategies for resilience.
    """
    # Primary: role="article" (most reliable in 2024-2026 FB layout)
    try:
        elements = await page.query_selector_all('div[role="article"]')
        if elements:
            return elements
    except Exception:
        pass

    # Fallback: data-ad-comet-preview
    try:
        elements = await page.query_selector_all('div[data-ad-comet-preview]')
        if elements:
            return elements
    except Exception:
        pass

    # Fallback: userContentWrapper (older layout)
    try:
        elements = await page.query_selector_all('div.userContentWrapper')
        if elements:
            return elements
    except Exception:
        pass

    return []


async def _extract_group_name(page: Page) -> str | None:
    """Extract the group name from the page."""
    selectors = [
        'h1 a',
        'h1 span',
        'div[data-pagelet="GroupHeader"] h1',
        'a[data-hovercard] span',
    ]
    for selector in selectors:
        try:
            el = await page.query_selector(selector)
            if el:
                text = await el.inner_text()
                if text and text.strip():
                    return text.strip()
        except Exception:
            continue
    return None
