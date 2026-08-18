"""Parse Facebook post HTML into structured data.

Facebook's HTML structure changes frequently. This parser uses
multiple fallback selectors for resilience (self-healing selectors).
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from playwright.async_api import ElementHandle

from ..models import FbPost


# Multiple selector strategies for post containers (self-healing)
POST_CONTAINER_SELECTORS = [
    'div[data-ad-comet-preview]',
    'div[role="article"]',
    'div.userContentWrapper',
    'div._5pcr',
    'div[data-pagelet="FeedUnit_{n}"]',
]

# Selectors for post text content
POST_TEXT_SELECTORS = [
    'div[data-ad-preview="message"] div',
    'div.userContent',
    'div[data-ft*="top_level_post_id"] div[dir="auto"]',
    'div._5pbx div[dir="auto"]',
    'div[data-ad-comet-preview="message"] div[dir]',
]

# Selectors for post author
AUTHOR_SELECTORS = [
    'a[oamediatedreportingsource]',
    'a[data-hovercard]',
    'span.fwb a',
    'a._5pb8',
    'strong a',
    'a[role="link"] span',
]

# Selectors for post timestamp
TIMESTAMP_SELECTORS = [
    'abbr[data-utime]',
    'a[data-tooltip-content] abbr',
    'span.timestampContent',
    'a[role="link"] abbr',
]

# Selectors for post URL (permalink)
POST_URL_SELECTORS = [
    'a._5pcq',
    'a[data-hovercard] ~ a._5pcq',
    'a[href*="/posts/"]',
    'a[href*="/permalink/"]',
    'a[href*="story_fbid"]',
]


async def _try_selectors(element: ElementHandle, selectors: list[str]) -> ElementHandle | None:
    """Try multiple selectors, return first match."""
    for selector in selectors:
        try:
            result = await element.query_selector(selector)
            if result:
                return result
        except Exception:
            continue
    return None


async def _try_selectors_all(element: ElementHandle, selectors: list[str]) -> list[ElementHandle]:
    """Try multiple selectors, return all matches from first successful selector."""
    for selector in selectors:
        try:
            results = await element.query_selector_all(selector)
            if results:
                return results
        except Exception:
            continue
    return []


async def extract_post_text(post_element: ElementHandle) -> str:
    """Extract the text content from a post element."""
    text_parts: list[str] = []

    # Try each text selector
    for selector in POST_TEXT_SELECTORS:
        try:
            elements = await post_element.query_selector_all(selector)
            for el in elements:
                text = await el.inner_text()
                if text and text.strip():
                    text_parts.append(text.strip())
            if text_parts:
                break
        except Exception:
            continue

    # Fallback: get all text from the post element
    if not text_parts:
        try:
            full_text = await post_element.inner_text()
            if full_text:
                # Limit to reasonable length
                text_parts.append(full_text[:5000].strip())
        except Exception:
            pass

    return "\n".join(text_parts)


async def extract_post_author(post_element: ElementHandle) -> tuple[str | None, str | None]:
    """Extract author name and profile URL from a post element."""
    for selector in AUTHOR_SELECTORS:
        try:
            el = await post_element.query_selector(selector)
            if el:
                name = await el.inner_text()
                href = await el.get_attribute("href")
                # Clean up href (remove tracking redirects)
                if href and "facebook.com/l.php" in href:
                    match = re.search(r"u=([^&]+)", href)
                    if match:
                        from urllib.parse import unquote
                        href = unquote(match.group(1))
                if name:
                    return name.strip(), href
        except Exception:
            continue
    return None, None


async def extract_post_timestamp(post_element: ElementHandle) -> datetime | None:
    """Extract post timestamp from a post element."""
    # Try data-utime attribute first (Unix timestamp)
    try:
        abbr = await post_element.query_selector('abbr[data-utime]')
        if abbr:
            utime = await abbr.get_attribute("data-utime")
            if utime:
                return datetime.fromtimestamp(int(utime))
    except Exception:
        pass

    # Try tooltip content (ISO date string)
    for selector in TIMESTAMP_SELECTORS:
        try:
            el = await post_element.query_selector(selector)
            if el:
                tooltip = await el.get_attribute("data-tooltip-content")
                if tooltip:
                    # Facebook tooltip format: "Monday, January 1, 2024 at 3:00 PM"
                    try:
                        from datetime import datetime as dt
                        return dt.strptime(tooltip, "%A, %B %d, %Y at %I:%M %p")
                    except ValueError:
                        pass
                # Try title attribute
                title = await el.get_attribute("title")
                if title:
                    try:
                        from datetime import datetime as dt
                        return dt.strptime(title, "%A, %B %d, %Y at %I:%M %p")
                    except ValueError:
                        pass
        except Exception:
            continue

    return None


async def extract_post_url(post_element: ElementHandle, group_url: str) -> str | None:
    """Extract the permalink URL for a post."""
    for selector in POST_URL_SELECTORS:
        try:
            el = await post_element.query_selector(selector)
            if el:
                href = await el.get_attribute("href")
                if href:
                    # Clean up URL
                    if href.startswith("/"):
                        href = "https://www.facebook.com" + href
                    # Remove tracking parameters
                    if "?" in href:
                        base = href.split("?")[0]
                        # Keep story_fbid if present (needed for permalink)
                        if "story_fbid" in href:
                            match = re.search(r"story_fbid=(\d+)", href)
                            if match:
                                return f"{base}?story_fbid={match.group(1)}"
                        return base
                    return href
        except Exception:
            continue
    return None


async def extract_post_images(post_element: ElementHandle) -> list[str]:
    """Extract image URLs from a post."""
    images: list[str] = []
    try:
        img_elements = await post_element.query_selector_all('img[src*="scontent"]')
        for img in img_elements:
            src = await img.get_attribute("src")
            if src and src not in images:
                images.append(src)
    except Exception:
        pass
    return images


async def extract_reaction_count(post_element: ElementHandle) -> int | None:
    """Extract total reaction count from a post."""
    try:
        # Try aria-label with reaction count
        el = await post_element.query_selector('span[aria-label*="reaction"], span[aria-label*="react"]')
        if el:
            label = await el.get_attribute("aria-label")
            if label:
                match = re.search(r"([\d,.KMkm]+)", label)
                if match:
                    return _parse_count(match.group(1))
    except Exception:
        pass
    return None


async def extract_comment_count(post_element: ElementHandle) -> int | None:
    """Extract comment count from a post."""
    try:
        el = await post_element.query_selector('a[href*="comment"]')
        if el:
            text = await el.inner_text()
            match = re.search(r"([\d,.KMkm]+)\s*comment", text, re.IGNORECASE)
            if match:
                return _parse_count(match.group(1))
    except Exception:
        pass
    return None


async def extract_share_count(post_element: ElementHandle) -> int | None:
    """Extract share count from a post."""
    try:
        el = await post_element.query_selector('a[href*="share"], span:has-text("Share")')
        if el:
            text = await el.inner_text()
            match = re.search(r"([\d,.KMkm]+)\s*share", text, re.IGNORECASE)
            if match:
                return _parse_count(match.group(1))
    except Exception:
        pass
    return None


def _parse_count(text: str) -> int:
    """Parse a count string like '1.2K', '3.5M', '1,234' into an int."""
    text = text.replace(",", "").strip()
    if text.upper().endswith("K"):
        return int(float(text[:-1]) * 1000)
    if text.upper().endswith("M"):
        return int(float(text[:-1]) * 1_000_000)
    try:
        return int(text)
    except ValueError:
        return 0


async def parse_post_element(
    post_element: ElementHandle,
    group_id: str,
    group_name: str | None,
    group_url: str,
) -> FbPost | None:
    """Parse a post element into an FbPost.

    Returns None if the post cannot be parsed (no text, no ID).
    """
    # Extract post ID from data attributes
    post_id: str | None = None
    try:
        data_ft = await post_element.get_attribute("data-ft")
        if data_ft:
            import json
            ft_data = json.loads(data_ft)
            post_id = str(ft_data.get("top_level_post_id", ft_data.get("story_id", "")))
    except Exception:
        pass

    # Fallback: try to extract from post URL
    if not post_id:
        post_url = await extract_post_url(post_element, group_url)
        if post_url:
            match = re.search(r"/posts/(\d+)", post_url) or re.search(r"story_fbid=(\d+)", post_url)
            if match:
                post_id = match.group(1)

    if not post_id:
        return None

    text = await extract_post_text(post_element)
    if not text:
        return None

    author_name, author_url = await extract_post_author(post_element)
    timestamp = await extract_post_timestamp(post_element)
    post_url = await extract_post_url(post_element, group_url)
    images = await extract_post_images(post_element)
    reaction_count = await extract_reaction_count(post_element)
    comment_count = await extract_comment_count(post_element)
    share_count = await extract_share_count(post_element)

    return FbPost(
        post_id=post_id,
        group_id=group_id,
        group_name=group_name,
        author_name=author_name,
        author_profile_url=author_url,
        text=text,
        post_url=post_url,
        timestamp=timestamp,
        images=images,
        reaction_count=reaction_count,
        comment_count=comment_count,
        share_count=share_count,
    )
