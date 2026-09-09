"""FastAPI endpoints for the Facebook crawler service."""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .models import CrawlRoundResult, GroupListResponse, HealthResponse
from .settings import Settings, load_groups

router = APIRouter()


class CrawlTriggerResponse(BaseModel):
    """Response for manual crawl trigger."""
    message: str
    crawl_id: str
    groups_queued: int


class JoinGroupRequest(BaseModel):
    """Request to join a new group."""
    group_url: str = Field(..., min_length=1, max_length=2048)
    group_id: str | None = None


class JoinGroupResponse(BaseModel):
    """Response for group join request."""
    message: str
    group_url: str
    success: bool


class DiscoverResponse(BaseModel):
    """Response for group auto-discovery."""
    message: str
    groups_found: int
    groups: list[dict] = Field(default_factory=list)


# Global state (set by main.py on startup)
_crawler_state: dict[str, Any] = {
    "state": "IDLE",
    "last_crawl_at": None,
    "started_at": datetime.now(),
    "session_valid": False,
    "groups": [],
    "crawler_instance": None,
}


def set_crawler_state(key: str, value: Any) -> None:
    """Update global crawler state."""
    _crawler_state[key] = value


def get_crawler_state(key: str) -> Any:
    """Get global crawler state value."""
    return _crawler_state.get(key)


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    """Get crawler health status."""
    groups = _crawler_state.get("groups", [])
    enabled_groups = [g for g in groups if g.get("enabled", True)]

    uptime = (datetime.now() - _crawler_state.get("started_at", datetime.now())).total_seconds()

    crawler_state = _crawler_state.get("state", "IDLE")
    degraded_states = {"ERROR", "AUTH_REQUIRED", "STOPPED", "DEGRADED"}
    return HealthResponse(
        status="degraded" if crawler_state in degraded_states else "ok",
        crawler_state=crawler_state,
        last_crawl_at=_crawler_state.get("last_crawl_at"),
        groups_active=len(enabled_groups),
        groups_total=len(groups),
        session_valid=_crawler_state.get("session_valid", False),
        uptime_seconds=uptime,
    )


@router.post("/crawl", response_model=CrawlTriggerResponse)
async def trigger_crawl() -> CrawlTriggerResponse:
    """Manually trigger a crawl round."""
    current_state = _crawler_state.get("state", "IDLE")
    if current_state == "CRAWLING":
        raise HTTPException(status_code=409, detail="Crawl already in progress")

    crawler = _crawler_state.get("crawler_instance")
    if crawler is None:
        raise HTTPException(status_code=503, detail="Crawler not initialized")
    if not _crawler_state.get("session_valid", False):
        raise HTTPException(status_code=503, detail="Facebook session requires login")

    groups = _crawler_state.get("groups", [])
    enabled_groups = [g for g in groups if g.get("enabled", True)]
    crawl_id = f"crawl_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
    _crawler_state["state"] = "CRAWLING"

    async def run_and_restore_state() -> None:
        try:
            await crawler.run_crawl_round()
        finally:
            if _crawler_state.get("state") == "CRAWLING":
                _crawler_state["state"] = "RUNNING"

    asyncio.create_task(run_and_restore_state())
    return CrawlTriggerResponse(
        message="Crawl triggered",
        crawl_id=crawl_id,
        groups_queued=len(enabled_groups),
    )


@router.get("/groups", response_model=GroupListResponse)
async def list_groups() -> GroupListResponse:
    """List all configured groups."""
    from .models import GroupConfig

    groups_data = _crawler_state.get("groups", [])
    groups = [GroupConfig(**g) for g in groups_data]

    return GroupListResponse(
        groups=groups,
        total=len(groups),
    )


@router.post("/groups/join", response_model=JoinGroupResponse)
async def join_group(request: JoinGroupRequest) -> JoinGroupResponse:
    """Request to join a new Facebook group.

    This is an async operation — the crawler will attempt to join
    the group during the next browser session.
    """
    crawler = _crawler_state.get("crawler_instance")
    if crawler is None:
        raise HTTPException(status_code=503, detail="Crawler not initialized")

    # Queue the join request
    group_id = request.group_id or request.group_url.rstrip("/").split("/")[-1]
    success = await crawler.join_group(request.group_url, group_id)

    return JoinGroupResponse(
        message="Group joined" if success else "Failed to join group",
        group_url=request.group_url,
        success=success,
    )


@router.get("/crawl/last", response_model=CrawlRoundResult | None)
async def last_crawl_result() -> CrawlRoundResult | None:
    """Get the last crawl round result."""
    return _crawler_state.get("last_crawl_result")


@router.get("/stats")
async def crawler_stats() -> dict:
    """Get realtime poller statistics."""
    crawler = _crawler_state.get("crawler_instance")
    if crawler is None:
        raise HTTPException(status_code=503, detail="Crawler not initialized")
    return crawler.get_stats()


@router.post("/discover", response_model=DiscoverResponse)
async def discover_groups() -> DiscoverResponse:
    """Auto-discover large Facebook groups (>10K members) for job monitoring.

    Searches Facebook for job-related groups, filters by member count,
    and saves results to groups.yaml.
    """
    crawler = _crawler_state.get("crawler_instance")
    if crawler is None:
        raise HTTPException(status_code=503, detail="Crawler not initialized")

    try:
        groups = await crawler.discover_groups()
        return DiscoverResponse(
            message=f"Discovered {len(groups)} groups",
            groups_found=len(groups),
            groups=groups,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
