"""Headless browser poller — uses Playwright to render Facebook group pages and extract posts.

Facebook is a SPA — posts are rendered by JavaScript, not embedded in initial HTML.
We use Playwright headless to render the page, then extract posts from the DOM.

This is more reliable than HTML scraping and faster than full browser automation.
"""

from __future__ import annotations

import asyncio
import random
from typing import Any

from playwright.async_api import Browser, BrowserContext, Playwright, async_playwright
from structlog import get_logger

from ..models import FbPost
from ..browser.stealth import get_chromium_launch_args, get_stealth_script, get_user_agent

logger = get_logger(__name__)


class HeadlessBrowserPoller:
    """Renders Facebook group pages headlessly and extracts posts from DOM.

    Uses a single browser instance with one context (loaded session).
    Each poll opens a new page, navigates to group, waits for posts to render,
    extracts them, then closes the page.
    """

    def __init__(
        self,
        session_file: str,
        proxy_url: str = "",
        headless: bool = True,
        viewport_width: int = 1366,
        viewport_height: int = 768,
        locale: str = "en-US",
        timezone: str = "America/New_York",
        timeout_seconds: int = 20,
    ) -> None:
        self.session_file = session_file
        self.proxy_url = proxy_url
        self.headless = headless
        self.viewport_width = viewport_width
        self.viewport_height = viewport_height
        self.locale = locale
        self.timezone = timezone
        self.timeout_seconds = timeout_seconds

        self._playwright: Playwright | None = None
        self._browser: Browser | None = None
        self._context: BrowserContext | None = None

    async def start(self) -> None:
        """Launch browser and create context with saved session."""
        self._playwright = await async_playwright().start()

        launch_args = get_chromium_launch_args()
        launch_kwargs: dict[str, Any] = {
            "headless": self.headless,
            "args": launch_args,
        }
        if self.proxy_url:
            launch_kwargs["proxy"] = {"server": self.proxy_url}

        self._browser = await self._playwright.chromium.launch(**launch_kwargs)

        context_kwargs: dict[str, Any] = {
            "user_agent": get_user_agent(),
            "viewport": {
                "width": self.viewport_width,
                "height": self.viewport_height,
            },
            "locale": self.locale,
            "timezone_id": self.timezone,
        }

        # Load saved session
        from pathlib import Path
        session_path = Path(self.session_file)
        if session_path.exists():
            context_kwargs["storage_state"] = str(session_path)

        self._context = await self._browser.new_context(**context_kwargs)
        await self._context.add_init_script(get_stealth_script())

        logger.info("headless_browser_started", headless=self.headless)

    async def stop(self) -> None:
        """Close browser."""
        if self._context:
            await self._context.close()
            self._context = None
        if self._browser:
            await self._browser.close()
            self._browser = None
        if self._playwright:
            await self._playwright.stop()
            self._playwright = None
        logger.info("headless_browser_stopped")

    async def is_session_valid(self) -> bool:
        """Check if session is still valid by navigating to Facebook."""
        if not self._context:
            return False
        page = await self._context.new_page()
        try:
            await page.goto("https://www.facebook.com/", wait_until="domcontentloaded", timeout=30000)
            await asyncio.sleep(3)
            url = page.url
            # If redirected to login, session is invalid
            if "login" in url:
                return False
            # Check for login form
            login_form = await page.query_selector('input[name="email"]')
            if login_form:
                return False
            # Check body text for login indicators
            body_text = await page.evaluate("() => document.body?.innerText?.substring(0, 200) || ''")
            if "Đăng nhập" in body_text and "email" in body_text.lower():
                return False
            return True
        except Exception as exc:
            logger.warning("session_check_error", error=str(exc))
            return False
        finally:
            await page.close()

    async def fetch_group_posts(
        self,
        group_id: str,
        count: int = 20,
    ) -> list[FbPost]:
        """Fetch posts from a group by rendering the page headlessly.

        Args:
            group_id: Facebook group ID (numeric or slug).
            count: Max posts to fetch.

        Returns:
            List of FbPost objects.
        """
        if not self._context:
            return []

        page = await self._context.new_page()
        try:
            url = f"https://www.facebook.com/groups/{group_id}/"
            await page.goto(url, wait_until="domcontentloaded", timeout=self.timeout_seconds * 1000)

            # Wait for posts to render — Facebook SPA takes time
            try:
                await page.wait_for_selector(
                    '[role="article"], div[dir="auto"]',
                    timeout=15000,
                )
            except Exception:
                logger.warning("posts_not_rendered_timeout", group_id=group_id)

            # Scroll down to trigger lazy loading of posts
            await page.evaluate("window.scrollTo(0, 800)")
            await asyncio.sleep(random.uniform(3, 5))
            await page.evaluate("window.scrollTo(0, 1500)")
            await asyncio.sleep(random.uniform(2, 4))

            # Extract posts from DOM
            posts = await self._extract_posts_from_dom(page, group_id)
            logger.info(
                "headless_posts_extracted",
                group_id=group_id,
                posts_found=len(posts),
            )
            return posts[:count]

        except Exception as exc:
            logger.warning("headless_fetch_error", group_id=group_id, error=str(exc))
            return []
        finally:
            await page.close()

    async def _extract_posts_from_dom(self, page, group_id: str) -> list[FbPost]:
        """Extract posts from rendered DOM using JavaScript evaluation."""
        js_script = """
        (group_id) => {
            const posts = [];
            const seenIds = new Set();
            
            // Facebook posts are in [role="article"] elements
            const articles = document.querySelectorAll('[role="article"]');
            
            for (const article of articles) {
                try {
                    // Skip non-post articles (ads, suggestions)
                    if (article.textContent?.includes('Được tài trợ') || 
                        article.textContent?.includes('Sponsored')) continue;
                    
                    // Extract all text content from the article
                    // Facebook uses div[dir="auto"] and span[dir="auto"] for post text
                    let text = '';
                    const textEls = article.querySelectorAll('div[dir="auto"], span[dir="auto"]');
                    const textParts = [];
                    for (const el of textEls) {
                        const t = el.textContent?.trim();
                        if (t && t.length > 3 && !textParts.includes(t)) {
                            textParts.push(t);
                        }
                    }
                    text = textParts.join('\\n');
                    if (!text || text.length < 10) continue;
                    
                    // Skip UI text only (buttons, labels)
                    if (text.length < 20 && !text.match(/[a-zA-ZÀ-ỹ]{10,}/)) continue;
                    
                    // Extract post URL
                    let postUrl = '';
                    const links = article.querySelectorAll('a[href*="/posts/"], a[href*="/permalink/"], a[href*="story_fbid="]');
                    for (const link of links) {
                        postUrl = link.href;
                        break;
                    }
                    
                    // Extract post ID from URL
                    let postId = '';
                    if (postUrl) {
                        let match = postUrl.match(/\\/posts\\/([^/?]+)/);
                        if (match) postId = match[1];
                        if (!postId) {
                            match = postUrl.match(/story_fbid=([^&]+)/);
                            if (match) postId = match[1];
                        }
                        if (!postId) {
                            match = postUrl.match(/\\/permalink\\/([^/?]+)/);
                            if (match) postId = match[1];
                        }
                    }
                    
                    // Fallback: try data-ft attribute
                    if (!postId) {
                        const ftEl = article.querySelector('[data-ft]');
                        if (ftEl) {
                            try {
                                const ft = JSON.parse(ftEl.getAttribute('data-ft') || '{}');
                                if (ft.mf_story_key) postId = ft.mf_story_key;
                            } catch (e) {}
                        }
                    }
                    
                    // Fallback: use article index + text hash
                    if (!postId) {
                        const hash = text.substring(0, 50).replace(/[^a-zA-Z0-9]/g, '').substring(0, 20);
                        postId = 'dom_' + hash + '_' + text.length;
                    }
                    
                    if (seenIds.has(postId)) continue;
                    seenIds.add(postId);
                    
                    // Extract author
                    let authorName = '';
                    // Try finding author name in links within the article
                    const authorLinks = article.querySelectorAll('a[role="link"]');
                    for (const link of authorLinks) {
                        const linkText = link.textContent?.trim();
                        // Author names are usually short and don't contain common UI words
                        if (linkText && linkText.length > 2 && linkText.length < 50 &&
                            !linkText.includes('Tham gia') && !linkText.includes('Chia sẻ') &&
                            !linkText.includes('Bình luận') && !linkText.includes('Thích') &&
                            !linkText.includes('Xem thêm') && !linkText.includes('phút') &&
                            !linkText.includes('Join') && !linkText.includes('Share') &&
                            !linkText.includes('Comment') && !linkText.includes('Like') &&
                            !link.href.includes('/groups/')) {
                            authorName = linkText;
                            break;
                        }
                    }
                    
                    // Extract timestamp
                    let timestamp = null;
                    const timeEls = article.querySelectorAll('abbr[data-utime], time, a[href*="/posts/"] span[id]');
                    for (const timeEl of timeEls) {
                        const utime = timeEl.getAttribute?.('data-utime');
                        if (utime) {
                            timestamp = parseInt(utime);
                            break;
                        }
                        const datetime = timeEl.getAttribute?.('datetime') || timeEl.getAttribute?.('title');
                        if (datetime && datetime.match(/\\d{4}-\\d{2}-\\d{2}/)) {
                            timestamp = datetime;
                            break;
                        }
                    }
                    
                    // Extract images
                    const images = [];
                    const imgEls = article.querySelectorAll('img');
                    for (const img of imgEls) {
                        const src = img.src || '';
                        if (src.includes('scontent') && !src.includes('emoji') && 
                            !src.includes('profile') && img.width > 50) {
                            images.push(src);
                        }
                    }
                    
                    if (!postUrl) {
                        postUrl = 'https://www.facebook.com/groups/' + group_id + '/posts/' + postId;
                    }
                    
                    posts.push({
                        post_id: postId,
                        group_id: group_id,
                        text: text.substring(0, 16384),
                        post_url: postUrl,
                        author_name: authorName || null,
                        timestamp: timestamp,
                        images: images.slice(0, 5),
                    });
                } catch (e) {
                    // Skip malformed articles
                }
            }
            return posts;
        }
        """
        try:
            raw_posts = await page.evaluate(js_script, group_id)
        except Exception as exc:
            logger.warning("dom_extract_error", group_id=group_id, error=str(exc))
            return []

        posts: list[FbPost] = []
        from datetime import datetime, timezone

        for raw in raw_posts:
            ts = None
            if raw.get("timestamp"):
                try:
                    if isinstance(raw["timestamp"], int):
                        ts = datetime.fromtimestamp(raw["timestamp"], tz=timezone.utc)
                    elif isinstance(raw["timestamp"], str):
                        ts = datetime.fromisoformat(raw["timestamp"].replace("Z", "+00:00"))
                except (ValueError, OSError):
                    pass

            posts.append(
                FbPost(
                    post_id=str(raw["post_id"]),
                    group_id=str(raw["group_id"]),
                    text=raw["text"],
                    post_url=raw["post_url"],
                    author_name=raw.get("author_name"),
                    timestamp=ts,
                    images=raw.get("images", []),
                )
            )

        return posts
