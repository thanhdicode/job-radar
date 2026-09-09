"""Webhook notifier — send matched posts to the Node.js server.

The Node.js server receives matched posts via POST /api/internal/fb-event
and processes them through the existing pipeline (FastScore, dedup, Telegram).
"""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
from structlog import get_logger
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from ..models import MatchedJob, WebhookPayload

logger = get_logger(__name__)


class WebhookNotifier:
    """Send matched job posts to the Node.js server via HTTP webhook."""

    def __init__(
        self,
        webhook_url: str,
        webhook_secret: str,
        timeout_seconds: int = 10,
        max_retries: int = 3,
    ) -> None:
        self.webhook_url = webhook_url
        self.webhook_secret = webhook_secret
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries
        self._client: httpx.AsyncClient | None = None

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                timeout=self.timeout_seconds,
                headers={
                    "Content-Type": "application/json",
                    "X-OpenJob-FB-Webhook-Secret": self.webhook_secret,
                },
            )
        return self._client

    @retry(
        retry=retry_if_exception_type((httpx.HTTPError, asyncio.TimeoutError)),
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        reraise=True,
    )
    async def _send_with_retry(self, payload: dict[str, Any]) -> httpx.Response:
        client = await self._get_client()
        response = await client.post(self.webhook_url, json=payload)
        response.raise_for_status()
        return response

    async def send_matched_jobs(
        self,
        source_id: str,
        matched_jobs: list[MatchedJob],
    ) -> bool:
        """Send a batch of matched jobs to the Node.js server.

        Args:
            source_id: Source identifier (e.g., "facebook_browser").
            matched_jobs: List of matched job posts.

        Returns:
            True if sent successfully, False otherwise.
        """
        if not matched_jobs:
            return True

        payload = WebhookPayload(
            source_id=source_id,
            posts=matched_jobs,
        )

        data = payload.model_dump(mode="json")

        # Sanitize: ensure URL fields are valid URLs or None (Zod .url() validation)
        data = self._sanitize_payload(data)

        # Debug: log first post to diagnose schema validation errors
        if data.get("posts"):
            first = data["posts"][0]
            logger.info(
                "webhook_payload_debug",
                post_url=first.get("post", {}).get("post_url"),
                author_profile_url=first.get("post", {}).get("author_profile_url"),
                timestamp=first.get("post", {}).get("timestamp"),
                images=first.get("post", {}).get("images"),
                schema_version=data.get("schema_version"),
            )

        try:
            response = await self._send_with_retry(data)
            logger.info(
                "webhook_sent",
                source_id=source_id,
                post_count=len(matched_jobs),
                status_code=response.status_code,
            )
            return True
        except Exception as exc:
            logger.error(
                "webhook_send_failed",
                source_id=source_id,
                post_count=len(matched_jobs),
                error=str(exc),
            )
            return False

    async def close(self) -> None:
        """Close the HTTP client."""
        if self._client and not self._client.is_closed:
            await self._client.aclose()

    @staticmethod
    def _sanitize_payload(data: dict[str, Any]) -> dict[str, Any]:
        """Sanitize payload to pass Node.js Zod validation.

        Zod .optional() rejects null — only accepts undefined/missing.
        So we remove keys with null values entirely.
        URL fields: must be valid http(s) URLs or removed.
        timestamp: must be ISO 8601 datetime string with Z suffix or removed.
        images: array of valid URLs only.
        """
        def clean_url(val: Any) -> str | None:
            if not val or not isinstance(val, str):
                return None
            if val.startswith("http://") or val.startswith("https://"):
                return val
            return None

        def clean_timestamp(val: Any) -> str | None:
            if not val:
                return None
            if isinstance(val, str):
                if val.endswith("+00:00"):
                    return val[:-6] + "Z"
                if "T" in val and ("+" in val[10:] or "Z" in val):
                    return val
                if "T" in val:
                    return val + "Z"
            return None

        # Keys that Zod expects as optional (remove if null)
        OPTIONAL_STRING_KEYS = {"group_name", "author_name", "author_profile_url", "post_url", "timestamp"}
        OPTIONAL_INT_KEYS = {"reaction_count", "comment_count", "share_count"}

        for post_entry in data.get("posts", []):
            post = post_entry.get("post", {})

            # Clean URL fields
            url = clean_url(post.get("post_url"))
            if url:
                post["post_url"] = url
            else:
                post.pop("post_url", None)

            author_url = clean_url(post.get("author_profile_url"))
            if author_url:
                post["author_profile_url"] = author_url
            else:
                post.pop("author_profile_url", None)

            # Clean timestamp
            ts = clean_timestamp(post.get("timestamp"))
            if ts:
                post["timestamp"] = ts
            else:
                post.pop("timestamp", None)

            # Remove null optional string fields
            for key in OPTIONAL_STRING_KEYS:
                if key in post and post[key] is None:
                    post.pop(key, None)

            # Remove null optional int fields
            for key in OPTIONAL_INT_KEYS:
                if key in post and post[key] is None:
                    post.pop(key, None)

            # Clean images: only keep valid URLs
            raw_images = post.get("images") or []
            post["images"] = [u for u in raw_images if isinstance(u, str) and u.startswith("http")]

        return data
