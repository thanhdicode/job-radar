"""Tests for Facebook realtime polling delivery semantics."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone

import pytest

from fb_crawler.api import get_crawler_state
from fb_crawler.models import FbPost, GroupConfig, GroupLocale, MatchedJob, MatchedKeyword
from fb_crawler.realtime_poller import RealtimePoller
from fb_crawler.scraper.dedup import PostDeduplicator
from fb_crawler.settings import CrawlerSettings


class _FakeBrowser:
    def __init__(self, posts: list[FbPost]) -> None:
        self.posts = posts
        self.saved_sessions = 0

    async def fetch_group_posts(self, group_id: str, count: int = 20) -> list[FbPost]:
        return self.posts

    async def save_session(self) -> bool:
        self.saved_sessions += 1
        return True


class _FakeMatcher:
    def match(self, post: FbPost) -> MatchedJob:
        return MatchedJob(
            post=post,
            matched_keywords=[MatchedKeyword(keyword="need developer", category="buyer_intent", locale="en")],
            buyer_intent_score=30,
            locale="en",
        )


class _FakeNotifier:
    def __init__(self, sent: bool) -> None:
        self.sent = sent

    async def send_matched_jobs(self, source_id: str, matched_jobs: list[MatchedJob]) -> bool:
        return self.sent


def _make_poller(tmp_path, posts: list[FbPost], sent: bool = True) -> RealtimePoller:
    return RealtimePoller(
        browser=_FakeBrowser(posts),
        groups=[GroupConfig(id="group-1", url="https://www.facebook.com/groups/group-1", locale=GroupLocale.EN)],
        matcher=_FakeMatcher(),
        dedup=PostDeduplicator(state_file=str(tmp_path / "dedup.json")),
        notifier=_FakeNotifier(sent=sent),
        settings=CrawlerSettings(),
    )


@pytest.mark.asyncio
async def test_matched_post_is_retried_when_webhook_delivery_fails(tmp_path) -> None:
    post = FbPost(
        post_id="post-1",
        group_id="group-1",
        text="Need developer to build a website",
        timestamp=datetime.now(timezone.utc),
    )
    poller = _make_poller(tmp_path, [post], sent=False)

    await poller._poll_group(poller.groups[0])

    assert not poller.dedup.is_seen(post.post_id)


@pytest.mark.asyncio
async def test_manual_round_retries_matched_post_when_webhook_delivery_fails(tmp_path) -> None:
    post = FbPost(
        post_id="post-2",
        group_id="group-1",
        text="Need developer to build an app",
        timestamp=datetime.now(timezone.utc),
    )
    poller = _make_poller(tmp_path, [post], sent=False)

    await poller.run_single_round()

    assert not poller.dedup.is_seen(post.post_id)



@pytest.mark.asyncio
async def test_future_timestamp_is_not_delivered(tmp_path) -> None:
    post = FbPost(
        post_id="future-post",
        group_id="group-1",
        text="Need developer to build a website",
        timestamp=datetime.now(timezone.utc).replace(microsecond=0).replace(year=2035),
    )
    poller = _make_poller(tmp_path, [post])

    await poller._poll_group(poller.groups[0])

    assert poller.dedup.is_seen(post.post_id)


@pytest.mark.asyncio
async def test_fetch_failure_does_not_mark_unseen_posts(tmp_path) -> None:
    class _FailingBrowser(_FakeBrowser):
        async def fetch_group_posts(self, group_id: str, count: int = 20) -> list[FbPost]:
            raise RuntimeError("render failed")

    post = FbPost(post_id="unseen-post", group_id="group-1", text="Need developer")
    poller = RealtimePoller(
        browser=_FailingBrowser([post]),
        groups=[GroupConfig(id="group-1", url="https://www.facebook.com/groups/group-1", locale=GroupLocale.EN)],
        matcher=_FakeMatcher(),
        dedup=PostDeduplicator(state_file=str(tmp_path / "dedup.json")),
        notifier=_FakeNotifier(sent=True),
        settings=CrawlerSettings(),
    )

    with pytest.raises(RuntimeError):
        await poller._poll_group(poller.groups[0])

    assert not poller.dedup.is_seen(post.post_id)

@pytest.mark.asyncio
async def test_worker_loop_checkpoints_session_on_periodic_check(tmp_path) -> None:
    """The periodic session check must also persist Facebook's rotated cookies.

    Facebook rotates xs/fr/datr while the account browses. Those refreshed
    values live only in the browser context, so without a checkpoint the
    session file stays frozen at login time and decays until Facebook rejects
    it — which is what forces a manual re-login.
    """

    class _SessionBrowser(_FakeBrowser):
        def __init__(self) -> None:
            super().__init__([])
            self.saved = asyncio.Event()

        async def is_session_valid(self) -> bool:
            return True

        async def save_session(self) -> bool:
            self.saved.set()
            return await super().save_session()

    browser = _SessionBrowser()
    poller = RealtimePoller(
        browser=browser,
        groups=[GroupConfig(id="group-1", url="https://www.facebook.com/groups/group-1", locale=GroupLocale.EN)],
        matcher=_FakeMatcher(),
        dedup=PostDeduplicator(state_file=str(tmp_path / "dedup.json")),
        notifier=_FakeNotifier(sent=True),
        settings=CrawlerSettings(),
    )
    poller._running = True
    poller._round_count = 9  # next increment trips the every-10-rounds check

    task = asyncio.create_task(poller._worker_loop(worker_id=0, groups=[]))
    try:
        await asyncio.wait_for(browser.saved.wait(), timeout=2)
    finally:
        poller._running = False
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    assert browser.saved_sessions == 1


@pytest.mark.asyncio
async def test_manual_round_updates_last_crawl_health_timestamp(tmp_path) -> None:
    post = FbPost(
        post_id="post-3",
        group_id="group-1",
        text="Need developer to build a tool",
        timestamp=datetime.now(timezone.utc),
    )
    poller = _make_poller(tmp_path, [post])

    await poller.run_single_round()

    assert get_crawler_state("last_crawl_at") is not None
