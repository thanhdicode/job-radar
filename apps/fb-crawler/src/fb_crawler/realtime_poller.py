"""Realtime poller — concurrent group monitoring with near-instant post detection.

Uses a headless Playwright browser to render Facebook group pages and extract
posts from the DOM. Runs N concurrent workers that each poll a subset of groups.
"""

from __future__ import annotations

import asyncio
import random
import time
from datetime import datetime
from typing import Any

from structlog import get_logger

from .graphql.headless_browser import HeadlessBrowserPoller
from .matcher.keyword_matcher import KeywordMatcher
from .models import CrawlResult, CrawlRoundResult, FbPost, GroupConfig, MatchedJob
from .notifier.webhook import WebhookNotifier
from .scraper.dedup import PostDeduplicator
from .settings import CrawlerSettings

logger = get_logger(__name__)

SOURCE_ID = "facebook_browser"


class RealtimePoller:
    """Concurrent realtime group poller using headless browser."""

    def __init__(
        self,
        browser: HeadlessBrowserPoller,
        groups: list[GroupConfig],
        matcher: KeywordMatcher,
        dedup: PostDeduplicator,
        notifier: WebhookNotifier,
        settings: CrawlerSettings,
    ) -> None:
        self.browser = browser
        self.groups = [g for g in groups if g.enabled]
        self.matcher = matcher
        self.dedup = dedup
        self.notifier = notifier
        self.settings = settings

        self._running = False
        self._tasks: list[asyncio.Task] = []
        self._last_round_result: CrawlRoundResult | None = None
        self._total_posts_detected = 0
        self._total_matched = 0
        self._total_sent = 0
        self._session_valid = True
        self._round_count = 0
        self.max_posts_age_hours = getattr(settings, 'max_posts_age_hours', 48)

    @property
    def session_valid(self) -> bool:
        return self._session_valid

    async def start(self) -> None:
        """Start headless browser and concurrent pollers."""
        await self.browser.start()

        self._session_valid = await self.browser.is_session_valid()
        if not self._session_valid:
            logger.error("session_invalid_headless_browser")
            return

        self._running = True
        max_concurrent = getattr(self.settings, "max_concurrent_polls", 10)
        chunks = self._distribute_groups(max_concurrent)

        self._tasks = []
        for i, chunk in enumerate(chunks):
            task = asyncio.create_task(self._worker_loop(i, chunk))
            self._tasks.append(task)

        logger.info(
            "realtime_poller_started",
            workers=len(chunks),
            groups=len(self.groups),
            interval=self.settings.poll_interval_seconds,
        )

    async def stop(self) -> None:
        """Stop all pollers and close browser gracefully."""
        self._running = False
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks = []
        await self.browser.stop()
        logger.info("realtime_poller_stopped")

    def _distribute_groups(self, num_workers: int) -> list[list[GroupConfig]]:
        chunks: list[list[GroupConfig]] = [[] for _ in range(num_workers)]
        for i, group in enumerate(self.groups):
            chunks[i % num_workers].append(group)
        chunks = [c for c in chunks if c]
        return chunks

    async def _worker_loop(self, worker_id: int, groups: list[GroupConfig]) -> None:
        logger.info("worker_started", worker_id=worker_id, groups=len(groups))

        while self._running:
            # Periodic session check every 10 rounds
            self._round_count += 1
            if self._round_count % 10 == 0:
                try:
                    valid = await self.browser.is_session_valid()
                    if not valid:
                        logger.error("session_expired_during_polling")
                        self._session_valid = False
                        self._running = False
                        from .api import set_crawler_state
                        set_crawler_state("session_valid", False)
                        set_crawler_state("state", "AUTH_REQUIRED")
                        break
                    # Still authenticated — checkpoint Facebook's rotated
                    # cookies so the file ages forward with the live session
                    # even if this process is killed without a clean stop().
                    await self.browser.save_session()
                except Exception as exc:
                    logger.warning("session_check_failed", error=str(exc))

            for group in groups:
                if not self._running:
                    break
                try:
                    await self._poll_group(group)
                except Exception as exc:
                    logger.warning(
                        "poll_error",
                        worker_id=worker_id,
                        group_id=group.id,
                        error=str(exc),
                    )
                jitter = random.uniform(1, 3)
                await asyncio.sleep(jitter)

            interval = self.settings.poll_interval_seconds
            wait = interval + random.uniform(-interval * 0.1, interval * 0.1)
            await asyncio.sleep(max(wait, 5))

    async def _poll_group(self, group: GroupConfig) -> None:
        """Poll a single group for new posts."""
        t0 = time.monotonic()
        posts = await self.browser.fetch_group_posts(group.id, count=20)
        elapsed = time.monotonic() - t0
        from .api import set_crawler_state

        set_crawler_state("last_crawl_at", datetime.now())

        if not posts:
            logger.debug("no_posts_found", group_id=group.id, elapsed=round(elapsed, 2))
            return

        logger.info(
            "posts_fetched",
            group_id=group.id,
            posts=len(posts),
            elapsed=round(elapsed, 2),
        )

        new_posts: list[MatchedJob] = []
        matched_posts: list[FbPost] = []
        max_age_seconds = self.max_posts_age_hours * 3600
        from datetime import timezone
        for post in posts:
            if self.dedup.is_seen(post.post_id):
                continue

            # Skip posts older than max-age threshold. Facebook pages only
            # show relative-time labels (no absolute timestamps), so this
            # guard applies to posts where we could extract a timestamp.
            if post.timestamp:
                age = (datetime.now(timezone.utc) - post.timestamp).total_seconds()
                if age < -300:
                    logger.warning("post_future_timestamp_skipped", post_id=post.post_id, age_seconds=round(age))
                    self.dedup.mark_seen(post)
                    continue
                if age > max_age_seconds:
                    logger.debug("post_too_old_skipped", post_id=post.post_id, age_hours=round(age / 3600, 1))
                    self.dedup.mark_seen(post)
                    continue

            self._total_posts_detected += 1
            matched = self.matcher.match(post)
            if matched:
                new_posts.append(matched)
                matched_posts.append(post)
                self._total_matched += 1
                logger.info(
                    "matched_post_found",
                    group_id=group.id,
                    post_id=post.post_id,
                    score=matched.buyer_intent_score,
                    text_preview=post.text[:80],
                )
            else:
                # Unmatched posts have no downstream delivery to wait for.
                self.dedup.mark_seen(post)

        if new_posts:
            sent = await self.notifier.send_matched_jobs(SOURCE_ID, new_posts)
            if sent:
                for post in matched_posts:
                    self.dedup.mark_seen(post)
                self._total_sent += len(new_posts)
                logger.info(
                    "webhook_sent_realtime",
                    group_id=group.id,
                    matched=len(new_posts),
                    total_sent=self._total_sent,
                )

    async def run_single_round(self) -> CrawlRoundResult:
        """Run a single poll round across all groups (for manual /crawl trigger)."""
        started_at = datetime.now()
        all_matched: list[MatchedJob] = []
        group_results: list[CrawlResult] = []
        errors: list[str] = []

        max_concurrent = getattr(self.settings, "max_concurrent_polls", 10)
        semaphore = asyncio.Semaphore(max_concurrent)

        async def poll_one(group: GroupConfig) -> None:
            async with semaphore:
                try:
                    t0 = time.monotonic()
                    posts = await self.browser.fetch_group_posts(group.id, count=20)
                    elapsed = time.monotonic() - t0

                    matched_in_group: list[MatchedJob] = []
                    matched_posts: list[FbPost] = []
                    max_age_seconds = getattr(self, 'max_posts_age_hours', 48) * 3600
                    from datetime import timezone
                    for post in posts:
                        if self.dedup.is_seen(post.post_id):
                            continue
                        if post.timestamp:
                            age_s = (datetime.now(timezone.utc) - post.timestamp).total_seconds()
                            if age_s < -300 or age_s > max_age_seconds:
                                logger.debug("post_outside_age_window_skipped", post_id=post.post_id, age_seconds=round(age_s))
                                self.dedup.mark_seen(post)
                                continue
                        matched = self.matcher.match(post)
                        if matched:
                            matched_in_group.append(matched)
                            matched_posts.append(post)
                            all_matched.append(matched)
                        else:
                            self.dedup.mark_seen(post)

                    delivered = True
                    if matched_in_group:
                        delivered = await self.notifier.send_matched_jobs(SOURCE_ID, matched_in_group)
                    if delivered:
                        for post in matched_posts:
                            self.dedup.mark_seen(post)

                    group_results.append(CrawlResult(
                        group_id=group.id,
                        posts_fetched=len(posts),
                        posts_matched=len(matched_in_group),
                        duration_seconds=elapsed,
                        errors=[],
                        last_post_timestamp=max(
                            (p.timestamp for p in posts if p.timestamp), default=None
                        ) if posts else None,
                    ))
                except Exception as exc:
                    errors.append(f"{group.id}: {exc}")

        await asyncio.gather(*[poll_one(g) for g in self.groups])
        completed_at = datetime.now()
        result = CrawlRoundResult(
            started_at=started_at,
            completed_at=completed_at,
            groups_crawled=len(self.groups),
            total_posts_fetched=sum(gr.posts_fetched for gr in group_results),
            total_posts_matched=len(all_matched),
            matched_jobs=all_matched,
            group_results=group_results,
            errors=errors,
        )
        self._last_round_result = result
        from .api import set_crawler_state
        set_crawler_state("last_crawl_at", completed_at)
        set_crawler_state("last_crawl_result", result)
        return result

    def reload_groups(self, new_groups: list[GroupConfig]) -> None:
        """Replace groups and redistribute workers without stale group lists."""
        self.groups = [g for g in new_groups if g.enabled]
        if not self._running:
            logger.info("groups_reloaded", groups=len(self.groups))
            return
        for task in self._tasks:
            task.cancel()
        self._tasks = []
        max_concurrent = getattr(self.settings, "max_concurrent_polls", 10)
        for i, chunk in enumerate(self._distribute_groups(max_concurrent)):
            self._tasks.append(asyncio.create_task(self._worker_loop(i, chunk)))
        logger.info("groups_reloaded", groups=len(self.groups), workers=len(self._tasks))

    def get_stats(self) -> dict[str, Any]:
        return {
            "total_posts_detected": self._total_posts_detected,
            "total_matched": self._total_matched,
            "total_sent": self._total_sent,
            "session_valid": self._session_valid,
            "groups_monitored": len(self.groups),
        }
