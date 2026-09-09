"""Headless browser poller — uses Playwright to render Facebook group pages and extract posts.

Facebook is a SPA — posts are rendered by JavaScript, not embedded in initial HTML.
We use Playwright headless to render the page, then extract posts from the DOM.

This is more reliable than HTML scraping and faster than full browser automation.
"""

from __future__ import annotations

import asyncio
import json
import os
import random
import tempfile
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

    async def save_session(self) -> bool:
        """Write the context's current cookies back to the session file.

        Facebook rotates session cookies (xs, fr, datr) while the account
        browses. The context holds the refreshed values in memory only, so
        without writing them back the file stays frozen at login time and
        decays until Facebook rejects it — forcing a manual re-login.
        """
        if not self._context:
            return False
        try:
            # The file holds live Facebook auth cookies (c_user, xs) - a full
            # account takeover in plain text, on what is a shared docker volume
            # in production. Letting Playwright write the path directly creates
            # it with the default umask (world-readable 0644) and chmod'ing
            # afterwards still leaves a window where any other user on the
            # volume can read it. So take the state in memory and write it
            # through mkstemp, which creates the file 0600 from the start, then
            # rename it into place. os.replace is atomic, so a crash mid-write
            # cannot truncate a working session file either.
            state = await self._context.storage_state()
            parent = os.path.dirname(os.path.abspath(self.session_file))
            os.makedirs(parent, exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=parent, prefix=".session-", suffix=".tmp")
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    json.dump(state, fh)
                    fh.flush()
                    os.fsync(fh.fileno())
                os.replace(tmp, self.session_file)
            except BaseException:
                # Never leave a partial file holding cookies lying around.
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
                raise
            logger.info("session_state_saved", path=self.session_file)
            return True
        except Exception as exc:
            logger.warning("session_state_save_failed", error=str(exc))
            return False

    async def stop(self) -> None:
        """Close browser, persisting the refreshed session first."""
        if self._context:
            await self.save_session()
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
        """Check if session is still valid by navigating to Facebook.

        Signals checked in order (cheapest first):
        1. c_user cookie — Facebook only sets this when authenticated.
        2. Login redirect on the root page.
        3. Logged-out landing markers ("Tạo tài khoản mới",
           "Dùng trang cá nhân khác") shown instead of the feed.
        """
        if not self._context:
            return False
        page = await self._context.new_page()
        try:
            cookies = await self._context.cookies("https://www.facebook.com")
            has_c_user = any(c["name"] == "c_user" for c in cookies)
            await page.goto("https://www.facebook.com/", wait_until="domcontentloaded", timeout=30000)
            await asyncio.sleep(3)
            url = page.url
            if "login" in url:
                logger.warning("session_invalid_login_redirect")
                return False
            if not has_c_user:
                logger.warning("session_invalid_no_c_user_cookie")
                return False
            login_form = await page.query_selector('input[name="email"]')
            if login_form:
                logger.warning("session_invalid_login_form_detected")
                return False
            body_text = await page.evaluate("() => document.body?.innerText?.substring(0, 300) || ''")
            if "Tạo tài khoản mới" in body_text or "Dùng trang cá nhân khác" in body_text:
                logger.warning("session_invalid_logged_out_landing")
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
            raise RuntimeError(f"Facebook fetch failed for group {group_id}") from exc
        finally:
            await page.close()

    async def _extract_posts_from_dom(self, page, group_id: str) -> list[FbPost]:
        """Extract posts from rendered DOM using JavaScript evaluation."""
        js_script = """
        (group_id) => {
            const posts = [];
            const seenIds = new Set();
            const articles = document.querySelectorAll('[role="article"]');

            for (let articleIndex = 0; articleIndex < articles.length; articleIndex++) {
                const article = articles[articleIndex];
                try {
                    // Skip non-post articles (ads, suggestions)
                    if (article.textContent?.includes('Được tài trợ') || 
                        article.textContent?.includes('Sponsored')) continue;
                    
                    // Post body extraction: collect text AFTER "Theo dõi"/"Follow"
                    // (the first actionable UI label after the metadata header).
                    // Facebook DOM structure is:
                    //   [author name] [time] [Theo dõi] [BODY TEXT] [action buttons]
                    const textEls = article.querySelectorAll('div[dir="auto"], span[dir="auto"]');
                    const textParts = [];
                    const actionLabels = ['Theo dõi','Follow','Trả lời','Reply','Chia sẻ','Share',
                      'Bình luận','Comment','Thích','Like','Viết bình luận',
                      'Write a comment','Tất cả cảm xúc','All reactions'];
                    let collecting = false;
                    for (const el of textEls) {
                        const t = el.textContent?.trim();
                        if (!t || t.length < 2) continue;
                        if (!collecting) {
                            if (t === 'Theo dõi' || t === 'Follow') collecting = true;
                            continue;
                        }
                        if (actionLabels.includes(t)) break;
                        if (!textParts.includes(t)) textParts.push(t);
                    }
                    let text = textParts.join('\\n');
                    if (!text || text.length < 10) continue;
                    if (text.length < 20 && !text.match(/[a-zA-ZÀ-ỹ]{10,}/)) continue;

                    // Extract post URL. The timestamp link has the canonical post href.
                    // Strip query params to get a clean canonical URL.
                    const timeLink = article.querySelector('a[href*="/posts/"]');
                    let postUrl = '';
                    let postId = '';
                    let timestamp = null;
                    if (timeLink) {
                        const raw = timeLink.href;
                        // Strip query string for canonical URL
                        const qIdx = raw.indexOf('?');
                        postUrl = qIdx > 0 ? raw.substring(0, qIdx) : raw;
                        // Extract post ID from URL path
                        let m = postUrl.match(/\/posts\/([^/]+)/);
                        if (m) postId = m[1];
                        if (!postId) {
                            m = raw.match(/story_fbid=([^&]+)/);
                            if (m) postId = m[1];
                        }
                        if (!postId) {
                            m = postUrl.match(/\/permalink\/([^/]+)/);
                            if (m) postId = m[1];
                        }
                        // Parse aria-label for timestamp (Vietnamese locale + English)
                        // "Chủ Nhật, 6 Tháng 9, 2026 lúc 00:24" or "Sunday, September 6, 2026 at 12:24 AM"
                        const label = timeLink.getAttribute('aria-label');
                        if (label) {
                            // Try Vietnamese: "lúc" separator
                            const viMatch = label.match(/(\d{1,2})\s+Tháng\s+(\d{1,2}),\s+(\d{4})\s+lúc\s+(\d{1,2}):(\d{2})/);
                            if (viMatch) {
                                // Vietnamese format: "6 Tháng 9, 2026" → day=6, month=9
                                const day = parseInt(viMatch[1]), month = parseInt(viMatch[2]), year = parseInt(viMatch[3]);
                                const hour = parseInt(viMatch[4]), min = parseInt(viMatch[5]);
                                timestamp = new Date(year, month - 1, day, hour, min).getTime() / 1000;
                            }
                            // Try English: "at" separator
                            if (!timestamp) {
                                const enMatch = label.match(/(\w+)\s+(\d{1,2}),\s+(\d{4})\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i);
                                if (enMatch) {
                                    const monthNames = ['january','february','march','april','may','june','july','august','september','october','november','december'];
                                    const mo = monthNames.indexOf(enMatch[1].toLowerCase());
                                    if (mo >= 0) {
                                        const day = parseInt(enMatch[2]), year = parseInt(enMatch[3]);
                                        let hour = parseInt(enMatch[4]), min = parseInt(enMatch[5]);
                                        if (enMatch[6].toUpperCase() === 'PM' && hour < 12) hour += 12;
                                        if (enMatch[6].toUpperCase() === 'AM' && hour === 12) hour = 0;
                                        timestamp = new Date(year, mo, day, hour, min).getTime() / 1000;
                                    }
                                }
                            }
                        }
                    }
                    // Fallback: generate a group-scoped synthetic ID. It is not
                    // a clickable URL, but cannot collide across groups.
                    if (!postId) {
                        const hash = text.substring(0, 50).replace(/[^a-zA-Z0-9]/g, '').substring(0, 20);
                        postId = 'dom_' + group_id + '_' + hash + '_' + text.length;
                    }

                    // Fallback: estimate timestamp from relative-time text
                    if (!timestamp) {
                        const relMatch = article.textContent?.match(/(\d+)\s*(giờ|phút|ngày|tuần|h|hr|hrs|min|mins|day|days|week|weeks)\s*(trước|ago)?/i);
                        if (relMatch) {
                            const num = parseInt(relMatch[1], 10);
                            const unit = relMatch[2].toLowerCase();
                            let seconds = num * 86400;
                            if (unit.startsWith('gi') || unit.startsWith('h') || unit === 'hr' || unit === 'hrs') seconds = num * 3600;
                            else if (unit.startsWith('ph') || unit.startsWith('min')) seconds = num * 60;
                            else if (unit.startsWith('tu') || unit.startsWith('we')) seconds = num * 604800;
                            timestamp = Math.floor(Date.now() / 1000) - seconds;
                        }
                    }

                    if (seenIds.has(postId)) continue;
                    seenIds.add(postId);

                    // Extract author
                    let authorName = '';
                    const authorLinks = article.querySelectorAll('a[role="link"]');
                    for (const link of authorLinks) {
                        const linkText = link.textContent?.trim();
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

                    posts.push({
                        post_id: postId,
                        group_id: group_id,
                        text: text.substring(0, 16384),
                        post_url: postUrl || null,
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
            raise RuntimeError(f"DOM extraction failed for group {group_id}") from exc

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
