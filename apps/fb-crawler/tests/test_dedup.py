"""Tests for the post deduplicator."""

from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from fb_crawler.models import FbPost
from fb_crawler.scraper.dedup import PostDeduplicator


def _make_post(post_id: str, group_id: str = "g1", timestamp: datetime | None = None) -> FbPost:
    return FbPost(
        post_id=post_id,
        group_id=group_id,
        text="test post",
        timestamp=timestamp,
    )


class TestDedup:
    def test_new_post_not_seen(self) -> None:
        d = PostDeduplicator()
        assert not d.is_seen("p1")

    def test_mark_seen_then_seen(self) -> None:
        d = PostDeduplicator()
        post = _make_post("p1")
        d.mark_seen(post)
        assert d.is_seen("p1")

    def test_different_posts_independent(self) -> None:
        d = PostDeduplicator()
        d.mark_seen(_make_post("p1"))
        assert not d.is_seen("p2")

    def test_group_checkpoint_stored(self) -> None:
        d = PostDeduplicator()
        ts = datetime(2024, 1, 1, 12, 0, 0)
        d.mark_seen(_make_post("p1", "g1", ts))
        cp = d.get_group_checkpoint("g1")
        assert cp is not None
        assert cp["last_post_id"] == "p1"
        assert cp["last_post_timestamp"] == ts.isoformat()

    def test_is_post_newer_than_checkpoint(self) -> None:
        d = PostDeduplicator()
        old_ts = datetime(2024, 1, 1, 12, 0, 0)
        d.mark_seen(_make_post("p1", "g1", old_ts))

        newer = _make_post("p2", "g1", datetime(2024, 1, 1, 13, 0, 0))
        older = _make_post("p3", "g1", datetime(2024, 1, 1, 11, 0, 0))

        assert d.is_post_newer_than_checkpoint(newer)
        assert not d.is_post_newer_than_checkpoint(older)

    def test_no_checkpoint_returns_true(self) -> None:
        d = PostDeduplicator()
        post = _make_post("p1", "g_new")
        assert d.is_post_newer_than_checkpoint(post)

    def test_stats(self) -> None:
        d = PostDeduplicator()
        d.mark_seen(_make_post("p1", "g1"))
        d.mark_seen(_make_post("p2", "g2"))
        stats = d.get_stats()
        assert stats["total_seen"] == 2
        assert stats["groups_tracked"] == 2
