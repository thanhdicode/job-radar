"""Main entry point — FastAPI app + realtime GraphQL poller.

The crawler uses Facebook's GraphQL API (via session cookies) to poll
group feeds concurrently. No browser needed during normal operation.
Only login_manual.py uses Playwright to obtain the session.
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from structlog import get_logger

from .api import router, set_crawler_state, get_crawler_state
from .graphql.group_discovery import GroupDiscovery, save_groups_to_yaml
from .graphql.headless_browser import HeadlessBrowserPoller
from .matcher.keyword_matcher import KeywordMatcher
from .models import (
    CrawlRoundResult,
    GroupConfig,
    GroupLocale,
)
from .notifier.webhook import WebhookNotifier
from .realtime_poller import RealtimePoller
from .scraper.dedup import PostDeduplicator
from .settings import Settings, load_groups, load_keywords, load_settings

logger = get_logger(__name__)

SOURCE_ID = "facebook_browser"


class FbCrawler:
    """Facebook realtime crawler — GraphQL polling, no browser needed.

    Manages:
    - Session cookie loading from login_manual.py
    - GraphQL client for API calls
    - Realtime concurrent poller
    - Keyword matching + webhook notification
    - Deduplication
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.session_file = Path(settings.crawler.session_file)

        # Headless browser poller (uses saved session)
        self.browser = HeadlessBrowserPoller(
            session_file=str(self.session_file),
            proxy_url=settings.proxy.url,
            headless=True,
            viewport_width=settings.crawler.viewport_width,
            viewport_height=settings.crawler.viewport_height,
            locale=settings.crawler.locale,
            timezone=settings.crawler.timezone,
            timeout_seconds=20,
        )

        # Dedup
        self.dedup = PostDeduplicator(
            state_file=str(self.session_file.parent / "dedup_state.json"),
        )

        # Notifier
        self.notifier = WebhookNotifier(
            webhook_url=settings.crawler.webhook_url,
            webhook_secret=settings.crawler.webhook_secret,
            timeout_seconds=settings.crawler.webhook_timeout_seconds,
            max_retries=settings.crawler.webhook_max_retries,
        )

        # Keyword matcher
        keywords_config = load_keywords()
        self.matcher = KeywordMatcher(keywords_config)

        # Groups
        groups_data = load_groups()
        self.groups: list[GroupConfig] = [
            GroupConfig(
                id=g["id"],
                url=g["url"],
                enabled=g.get("enabled", True),
                locale=GroupLocale(g.get("locale", "en")),
            )
            for g in groups_data
        ]

        # Realtime poller
        self.poller = RealtimePoller(
            browser=self.browser,
            groups=self.groups,
            matcher=self.matcher,
            dedup=self.dedup,
            notifier=self.notifier,
            settings=settings.crawler,
        )

        self._session_valid = False

    async def start(self) -> None:
        """Start the crawler — start headless browser and begin polling."""
        set_crawler_state("state", "STARTING")

        if not self.session_file.exists():
            logger.error("session_file_not_found", path=str(self.session_file))
            set_crawler_state("state", "AUTH_REQUIRED")
            set_crawler_state("session_valid", False)
            return

        # Start realtime poller (starts browser + checks session)
        await self.poller.start()

        self._session_valid = self.poller.session_valid
        set_crawler_state("session_valid", self._session_valid)

        if not self._session_valid:
            logger.error("session_invalid_relogin_required")
            set_crawler_state("state", "AUTH_REQUIRED")
            return

        logger.info("session_valid")
        set_crawler_state("state", "RUNNING")
        set_crawler_state("groups", [g.model_dump() for g in self.groups])
        set_crawler_state("crawler_instance", self)

    async def stop(self) -> None:
        """Stop the crawler gracefully."""
        logger.info("stopping_crawler")
        await self.poller.stop()
        await self.notifier.close()
        set_crawler_state("state", "STOPPED")

    async def discover_groups(self) -> list[dict[str, Any]]:
        """Auto-discover large groups using headless browser and save to config."""
        discovery = GroupDiscovery(
            browser=self.browser,
            min_members=self.settings.crawler.min_group_members,
            max_groups=self.settings.crawler.max_groups,
        )
        groups = await discovery.discover_groups()

        # Save to groups.yaml
        config_dir = self.settings.config_dir
        groups_path = str(Path(config_dir) / "groups.yaml")
        save_groups_to_yaml(groups, groups_path)

        # Update in-memory groups
        self.groups = [
            GroupConfig(
                id=g["id"],
                url=g.get("url", f"https://www.facebook.com/groups/{g['id']}/"),
                enabled=True,
                locale=GroupLocale(g.get("locale", "en")),
            )
            for g in groups
        ]
        # Reload poller groups
        self.poller.reload_groups(self.groups)
        set_crawler_state("groups", [g.model_dump() for g in self.groups])

        return groups

    async def run_crawl_round(self) -> CrawlRoundResult:
        """Run a single poll round (manual trigger via /crawl)."""
        return await self.poller.run_single_round()

    async def join_group(self, group_url: str, group_id: str) -> bool:
        """Join a group — requires browser (not implemented in GraphQL mode).

        Use login_manual.py + join_groups.py for joining groups.
        """
        logger.warning("join_group_not_supported_graphql_mode")
        return False

    def get_stats(self) -> dict[str, Any]:
        """Get crawler statistics."""
        return self.poller.get_stats()


# --- FastAPI app ---

def create_app(settings: Settings | None = None) -> FastAPI:
    """Create the FastAPI application."""
    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        s = settings or load_settings()
        crawler = FbCrawler(s)
        await crawler.start()
        yield
        await crawler.stop()

    app = FastAPI(
        title="FB Crawler",
        description="Facebook group realtime crawler via GraphQL polling",
        version="0.2.0",
        lifespan=lifespan,
    )
    app.include_router(router)

    return app


app = create_app()
