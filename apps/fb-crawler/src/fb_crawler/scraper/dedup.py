"""Content-based deduplication for scraped posts.

Tracks seen post IDs to prevent duplicate processing.
Uses an in-memory set with optional persistence.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from structlog import get_logger

from ..models import FbPost

logger = get_logger(__name__)


class PostDeduplicator:
    """Track seen post IDs to prevent duplicate processing.

    Maintains:
    - A set of seen post IDs (global)
    - Per-group last seen post ID + timestamp (for incremental scraping)
    """

    def __init__(self, state_file: str | None = None) -> None:
        self._seen_ids: set[str] = set()
        self._group_state: dict[str, dict[str, Any]] = {}
        self._state_file = Path(state_file) if state_file else None

        if self._state_file and self._state_file.exists():
            self._load_state()

    def is_seen(self, post_id: str) -> bool:
        """Check if a post ID has already been processed."""
        return post_id in self._seen_ids

    def mark_seen(self, post: FbPost) -> None:
        """Mark a post as seen and update per-group state."""
        self._seen_ids.add(post.post_id)

        group_state = self._group_state.setdefault(post.group_id, {})
        group_state["last_post_id"] = post.post_id
        if post.timestamp:
            group_state["last_post_timestamp"] = post.timestamp.isoformat()

        self._save_state()

    def get_group_checkpoint(self, group_id: str) -> dict[str, Any] | None:
        """Get the last checkpoint for a group (post_id + timestamp)."""
        return self._group_state.get(group_id)

    def is_post_newer_than_checkpoint(self, post: FbPost) -> bool:
        """Check if a post is newer than the group's last checkpoint."""
        checkpoint = self._group_state.get(post.group_id)
        if not checkpoint:
            return True

        last_ts_str = checkpoint.get("last_post_timestamp")
        if not last_ts_str or not post.timestamp:
            return True

        try:
            from datetime import datetime
            last_ts = datetime.fromisoformat(last_ts_str)
            return post.timestamp > last_ts
        except (ValueError, TypeError):
            return True

    def _load_state(self) -> None:
        """Load dedup state from file."""
        if not self._state_file or not self._state_file.exists():
            return

        try:
            data = json.loads(self._state_file.read_text(encoding="utf-8"))
            self._seen_ids = set(data.get("seen_ids", []))
            self._group_state = data.get("group_state", {})
            logger.info(
                "dedup_state_loaded",
                seen_count=len(self._seen_ids),
                groups=len(self._group_state),
            )
        except (json.JSONDecodeError, OSError) as exc:
            logger.error("dedup_state_load_failed", error=str(exc))

    def _save_state(self) -> None:
        """Save dedup state to file."""
        if not self._state_file:
            return

        try:
            self._state_file.parent.mkdir(parents=True, exist_ok=True)
            data = {
                "seen_ids": list(self._seen_ids),
                "group_state": self._group_state,
            }
            self._state_file.write_text(
                json.dumps(data, indent=2, default=str),
                encoding="utf-8",
            )
        except OSError as exc:
            logger.error("dedup_state_save_failed", error=str(exc))

    def get_stats(self) -> dict[str, int]:
        """Get dedup statistics."""
        return {
            "total_seen": len(self._seen_ids),
            "groups_tracked": len(self._group_state),
        }
