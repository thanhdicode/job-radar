"""Facebook GraphQL API client — fetch group feed posts via GraphQL.

Uses session cookies from login_manual.py to authenticate.
Polls GroupFeed query with cursor-based pagination for incremental updates.
No browser needed — pure HTTP via httpx.
"""

from __future__ import annotations

import asyncio
import json
import random
import re
from datetime import datetime, timezone
from typing import Any

import httpx
from structlog import get_logger

from ..models import FbPost

logger = get_logger(__name__)

# Facebook GraphQL endpoint
GRAPHQL_URL = "https://www.facebook.com/api/graphql/"

# User agent matching the one used during login
DEFAULT_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

# GraphQL doc_id for GroupFeed query (post + cursor)
# These are stable Facebook internal query IDs. If they break, we fall back
# to scraping the group page HTML for the initial batch of posts.
GROUP_FEED_DOC_ID = "7392377749584968"

# Fallback: scrape group page for initial posts (extracts __comet_data)
GROUP_PAGE_URL = "https://www.facebook.com/groups/{group_id}/"


class GraphQLError(Exception):
    """GraphQL API returned an error."""

    def __init__(self, message: str, status_code: int = 0) -> None:
        super().__init__(message)
        self.status_code = status_code


class SessionExpiredError(GraphQLError):
    """Facebook session cookies are no longer valid."""


class GraphQLClient:
    """Facebook GraphQL client using session cookies.

    Usage:
        client = GraphQLClient(cookies=session_cookies)
        posts, cursor = await client.fetch_group_posts(group_id, cursor=None)
    """

    def __init__(
        self,
        cookies: list[dict[str, str]],
        user_agent: str = DEFAULT_UA,
        proxy_url: str = "",
        timeout_seconds: int = 15,
    ) -> None:
        self.cookies = cookies
        self.user_agent = user_agent
        self.proxy_url = proxy_url
        self.timeout_seconds = timeout_seconds
        self._client: httpx.AsyncClient | None = None

        # Build cookie header string
        self._cookie_str = "; ".join(
            f"{c['name']}={c['value']}" for c in cookies if c.get("name") and c.get("value")
        )

        # Extract key tokens from cookies
        self._fb_dtsg = self._extract_cookie_value("fb_dtsg")
        self._lsd = self._extract_cookie_value("lsd")
        self._user_id = self._extract_cookie_value("c_user")
        self._dtsg_fetched = False

    def _extract_cookie_value(self, name: str) -> str | None:
        for c in self.cookies:
            if c.get("name") == name:
                return c.get("value")
        return None

    async def _ensure_fb_dtsg(self) -> str | None:
        """Fetch fb_dtsg token from Facebook homepage if not in cookies.

        fb_dtsg is embedded in the HTML page (not in cookies). We fetch the
        homepage once and extract it via regex.
        """
        if self._fb_dtsg and self._dtsg_fetched:
            return self._fb_dtsg

        client = await self._get_client()
        response = await client.get(
            "https://www.facebook.com/",
            headers={"Accept": "text/html"},
        )
        if response.status_code != 200:
            logger.warning("fb_dtsg_fetch_failed", status=response.status_code)
            return None

        html = response.text
        # fb_dtsg appears in HTML as: "DTSGInitialData",{"token":"..."
        match = re.search(r'"DTSGInitialData".*?"token"\s*:\s*"([^"]+)"', html)
        if match:
            self._fb_dtsg = match.group(1)
            self._dtsg_fetched = True
            logger.info("fb_dtsg_extracted_from_html")
            return self._fb_dtsg

        # Fallback: look for fb_dtsg in any input field
        match = re.search(r'name="fb_dtsg"\s+value="([^"]+)"', html)
        if match:
            self._fb_dtsg = match.group(1)
            self._dtsg_fetched = True
            logger.info("fb_dtsg_extracted_from_input")
            return self._fb_dtsg

        # Try lsd token as fallback
        lsd_match = re.search(r'"LSD".*?"token"\s*:\s*"([^"]+)"', html)
        if lsd_match:
            self._lsd = lsd_match.group(1)

        logger.warning("fb_dtsg_not_found_in_html")
        return None

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            headers = {
                "User-Agent": self.user_agent,
                "Cookie": self._cookie_str,
                "Content-Type": "application/x-www-form-urlencoded",
                "Accept": "*/*",
                "Accept-Language": "en-US,en;q=0.9",
                "Origin": "https://www.facebook.com",
                "Referer": "https://www.facebook.com/",
                "Sec-Fetch-Dest": "empty",
                "Sec-Fetch-Mode": "cors",
                "Sec-Fetch-Site": "same-origin",
            }
            kwargs: dict[str, Any] = {
                "timeout": self.timeout_seconds,
                "headers": headers,
                "follow_redirects": True,
            }
            if self.proxy_url:
                kwargs["proxy"] = self.proxy_url
            self._client = httpx.AsyncClient(**kwargs)
        return self._client

    async def close(self) -> None:
        if self._client and not self._client.is_closed:
            await self._client.aclose()

    async def fetch_group_posts(
        self,
        group_id: str,
        cursor: str | None = None,
        count: int = 20,
    ) -> tuple[list[FbPost], str | None]:
        """Fetch recent posts from a group feed.

        Uses HTML scraping (Facebook embeds post data in script tags).
        GraphQL doc_ids change frequently and are unreliable.

        Args:
            group_id: Facebook group ID (numeric or slug).
            cursor: Pagination cursor from previous fetch. None = latest posts.
            count: Max posts to fetch.

        Returns:
            Tuple of (posts, next_cursor). next_cursor is None if no more pages.
        """
        # Use HTML scraping directly — more reliable than GraphQL
        return await self._fetch_via_html(group_id, count)

    async def _fetch_via_graphql(
        self,
        group_id: str,
        cursor: str | None,
        count: int,
    ) -> tuple[list[FbPost], str | None]:
        """Fetch posts via GraphQL API."""
        # Ensure we have fb_dtsg (fetch from homepage if needed)
        if not self._fb_dtsg:
            await self._ensure_fb_dtsg()
        if not self._fb_dtsg:
            raise GraphQLError("missing fb_dtsg token — could not extract from session")

        # Build GraphQL variables
        variables: dict[str, Any] = {
            "groupID": group_id,
            "scale": 1,
            "first": count,
        }
        if cursor:
            variables["after"] = cursor

        form_data = {
            "fb_dtsg": self._fb_dtsg,
            "q": json.dumps({"doc_id": GROUP_FEED_DOC_ID, "variables": json.dumps(variables)}),
        }

        client = await self._get_client()
        try:
            response = await client.post(GRAPHQL_URL, data=form_data, timeout=10.0)
        except httpx.TimeoutException:
            raise GraphQLError("GraphQL request timed out")

        logger.info(
            "graphql_response_status",
            group_id=group_id,
            status=response.status_code,
            body_len=len(response.text),
        )

        if response.status_code == 401 or response.status_code == 302:
            raise SessionExpiredError("session expired — re-login required", response.status_code)

        response.raise_for_status()

        # Log first 500 chars for debugging
        body_preview = response.text[:500]
        logger.debug("graphql_body_preview", group_id=group_id, preview=body_preview)

        try:
            data = response.json()
        except json.JSONDecodeError:
            raise GraphQLError(f"GraphQL returned non-JSON response (len={len(response.text)})")

        if "errors" in data:
            raise GraphQLError(f"GraphQL errors: {data['errors']}")

        # Parse the response — Facebook GraphQL response structure is nested
        posts, next_cursor = self._parse_graphql_response(data, group_id)
        logger.info(
            "graphql_parsed",
            group_id=group_id,
            posts_found=len(posts),
            has_cursor=next_cursor is not None,
        )
        return posts, next_cursor

    def _parse_graphql_response(
        self,
        data: dict[str, Any],
        group_id: str,
    ) -> tuple[list[FbPost], str | None]:
        """Parse GraphQL response into FbPost objects.

        Facebook's GraphQL response structure varies — we search for
        feed units in the nested JSON.
        """
        posts: list[FbPost] = []
        next_cursor: str | None = None

        # Navigate the nested response to find feed units
        # The structure is typically: data -> group -> group_feed -> edges
        try:
            feed_data = self._find_feed_data(data)
            if not feed_data:
                return posts, None

            edges = feed_data.get("edges", [])
            page_info = feed_data.get("page_info", {})
            next_cursor = page_info.get("end_cursor")

            for edge in edges:
                node = edge.get("node", {})
                post = self._parse_post_node(node, group_id)
                if post:
                    posts.append(post)
        except Exception as exc:
            logger.warning("graphql_parse_error", group_id=group_id, error=str(exc))

        return posts, next_cursor

    def _find_feed_data(self, data: dict[str, Any]) -> dict[str, Any] | None:
        """Recursively search for feed data in GraphQL response."""
        def search(obj: Any) -> dict[str, Any] | None:
            if isinstance(obj, dict):
                # Check if this looks like a feed (has edges + page_info)
                if "edges" in obj and "page_info" in obj:
                    return obj
                # Check common key names
                for key in ("group_feed", "feed", "timeline", "posts"):
                    if key in obj and isinstance(obj[key], dict):
                        result = search(obj[key])
                        if result:
                            return result
                # Search all values
                for v in obj.values():
                    result = search(v)
                    if result:
                        return result
            return None

        return search(data)

    def _parse_post_node(self, node: dict[str, Any], group_id: str) -> FbPost | None:
        """Parse a single post node from GraphQL response."""
        post_id = node.get("id") or node.get("post_id")
        if not post_id:
            return None

        # Extract text
        text = ""
        message = node.get("message") or node.get("text")
        if isinstance(message, dict):
            text = message.get("text", "")
        elif isinstance(message, str):
            text = message

        if not text:
            # Try comet_sections / story sections
            comet = node.get("comet_sections", {})
            if isinstance(comet, dict):
                story_text = comet.get("story", {})
                if isinstance(story_text, dict):
                    text = story_text.get("text", "")

        if not text:
            return None

        # Extract author
        author_name = None
        author_url = None
        author = node.get("author") or node.get("actor")
        if isinstance(author, dict):
            author_name = author.get("name")
            author_url = author.get("url")

        # Extract timestamp
        timestamp = None
        ts = node.get("creation_time") or node.get("created_time")
        if isinstance(ts, (int, float)):
            timestamp = datetime.fromtimestamp(int(ts), tz=timezone.utc)
        elif isinstance(ts, str):
            try:
                timestamp = datetime.fromtimestamp(int(ts), tz=timezone.utc)
            except (ValueError, TypeError):
                pass

        # Extract post URL
        post_url = None
        url = node.get("url") or node.get("permalink_url")
        if isinstance(url, str):
            post_url = url
        elif isinstance(url, dict):
            post_url = url.get("uri") or url.get("url")

        if not post_url and post_id:
            post_url = f"https://www.facebook.com/groups/{group_id}/posts/{post_id}/"

        # Extract images
        images: list[str] = []
        attachments = node.get("attached_story") or node.get("attachments")
        if isinstance(attachments, list):
            for att in attachments:
                media = att.get("media", {})
                if isinstance(media, dict):
                    img_url = media.get("image", {}).get("uri") if isinstance(media.get("image"), dict) else None
                    if img_url:
                        images.append(img_url)
        elif isinstance(attachments, dict):
            media = attachments.get("media", {})
            if isinstance(media, dict):
                img = media.get("image", {})
                if isinstance(img, dict) and img.get("uri"):
                    images.append(img["uri"])

        # Extract group name
        group_name = None
        group = node.get("group")
        if isinstance(group, dict):
            group_name = group.get("name")

        # Reaction/comment counts
        reaction_count = None
        feedback = node.get("feedback") or node.get("reaction_count")
        if isinstance(feedback, dict):
            rc = feedback.get("reaction_count") or feedback.get("count")
            if isinstance(rc, dict):
                reaction_count = rc.get("count")
            elif isinstance(rc, int):
                reaction_count = rc

        comment_count = None
        comments = node.get("comments")
        if isinstance(comments, dict):
            cc = comments.get("total_count") or comments.get("count")
            if isinstance(cc, int):
                comment_count = cc

        return FbPost(
            post_id=str(post_id),
            group_id=str(group_id),
            group_name=group_name,
            author_name=author_name,
            author_profile_url=author_url,
            text=text.strip()[:16384],
            post_url=post_url,
            timestamp=timestamp,
            images=images,
            reaction_count=reaction_count,
            comment_count=comment_count,
            share_count=None,
        )

    async def _fetch_via_html(
        self,
        group_id: str,
        count: int,
    ) -> tuple[list[FbPost], str | None]:
        """Fallback: scrape group page HTML for initial posts.

        Facebook embeds initial post data in a <script> tag as JSON.
        We extract it and parse the posts.
        """
        url = GROUP_PAGE_URL.format(group_id=group_id)
        client = await self._get_client()

        # Use GET with cookies
        try:
            response = await client.get(url, headers={"Accept": "text/html"}, timeout=10.0)
        except httpx.TimeoutException:
            logger.warning("html_fetch_timeout", group_id=group_id)
            return [], None

        logger.info(
            "html_response_status",
            group_id=group_id,
            status=response.status_code,
            body_len=len(response.text),
        )

        if response.status_code == 302 or "login" in str(response.url):
            raise SessionExpiredError("session expired — redirected to login", response.status_code)

        response.raise_for_status()
        html = response.text

        posts = self._extract_posts_from_html(html, group_id)
        logger.info("html_parsed", group_id=group_id, posts_found=len(posts))
        return posts[:count], None

    def _extract_posts_from_html(self, html: str, group_id: str) -> list[FbPost]:
        """Extract posts from Facebook page HTML.

        Facebook embeds post data in large JSON blobs inside <script> tags.
        We search for post IDs and associated text fields in the raw HTML.
        """
        posts: list[FbPost] = []
        seen_ids: set[str] = set()

        # Strategy 1: Find post IDs via "top_level_post_id" or "story_id" or "post_id"
        # These appear in Facebook's embedded JSON
        post_id_pattern = re.compile(
            r'"(?:top_level_post_id|story_id|post_id)"\s*:\s*"?(\d{15,25})"?'
        )
        # Strategy 2: Find message text — Facebook stores post text in "message" or "text" fields
        # The text is JSON-encoded (escaped)
        text_pattern = re.compile(
            r'"(?:message|text|story_text)"\s*:\s*"((?:[^"\\]|\\.)*)"'
        )
        # Strategy 3: Find author names
        author_pattern = re.compile(
            r'"(?:author|actor)"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"'
        )
        # Strategy 4: Find timestamps
        timestamp_pattern = re.compile(
            r'"(?:creation_time|created_time|creation_timestamp)"\s*:\s*(\d{10})'
        )

        post_ids = post_id_pattern.findall(html)
        texts = text_pattern.findall(html)
        authors = author_pattern.findall(html)
        timestamps = timestamp_pattern.findall(html)

        logger.info(
            "html_regex_matches",
            group_id=group_id,
            post_ids=len(post_ids),
            texts=len(texts),
            authors=len(authors),
            timestamps=len(timestamps),
        )

        # Match post IDs with texts — they appear in order in the HTML
        for i, post_id in enumerate(post_ids[:100]):
            if post_id in seen_ids:
                continue
            seen_ids.add(post_id)

            # Get text — try to find the closest text to this post_id
            text = ""
            if i < len(texts):
                raw_text = texts[i]
                try:
                    text = json.loads(f'"{raw_text}"') if raw_text else ""
                except (json.JSONDecodeError, ValueError):
                    text = raw_text

            if not text or len(text) < 5:
                continue

            # Get author
            author_name = authors[i] if i < len(authors) else None

            # Get timestamp
            timestamp = None
            if i < len(timestamps):
                try:
                    timestamp = datetime.fromtimestamp(int(timestamps[i]), tz=timezone.utc)
                except (ValueError, OSError):
                    pass

            posts.append(
                FbPost(
                    post_id=post_id,
                    group_id=str(group_id),
                    author_name=author_name,
                    text=text.strip()[:16384],
                    post_url=f"https://www.facebook.com/groups/{group_id}/posts/{post_id}/",
                    timestamp=timestamp,
                )
            )

        return posts

    async def check_session(self) -> bool:
        """Check if the session is still valid by fetching the homepage."""
        client = await self._get_client()
        response = await client.get(
            "https://www.facebook.com/",
            headers={"Accept": "text/html"},
            follow_redirects=False,
        )
        # If redirected to login, session is invalid
        if response.status_code in (301, 302):
            location = response.headers.get("location", "")
            if "login" in location:
                return False
        if response.status_code == 200:
            # Check for login form
            if 'input[name="email"]' in response.text or "login_form" in response.text:
                return False
            # Try to extract fb_dtsg while we have the homepage HTML
            if not self._fb_dtsg:
                match = re.search(r'"DTSGInitialData".*?"token"\s*:\s*"([^"]+)"', response.text)
                if match:
                    self._fb_dtsg = match.group(1)
                    self._dtsg_fetched = True
                    logger.info("fb_dtsg_extracted_during_session_check")
            return True
        return False


def load_cookies_from_session(session_data: dict) -> list[dict[str, str]]:
    """Extract cookies from a Playwright storage_state JSON dict."""
    cookies = []
    for c in session_data.get("cookies", []):
        cookies.append(
            {
                "name": c.get("name", ""),
                "value": c.get("value", ""),
                "domain": c.get("domain", ""),
                "path": c.get("path", "/"),
            }
        )
    return cookies
