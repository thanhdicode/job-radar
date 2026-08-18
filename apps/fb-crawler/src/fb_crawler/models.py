"""Pydantic models for the Facebook crawler."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class GroupLocale(str, Enum):
    VI = "vi"
    EN = "en"


class GroupConfig(BaseModel):
    id: str = Field(..., min_length=1, max_length=128)
    url: str = Field(..., min_length=1, max_length=2048)
    enabled: bool = True
    locale: GroupLocale = GroupLocale.EN


class FbPost(BaseModel):
    """A scraped Facebook group post."""
    post_id: str = Field(..., min_length=1, max_length=256)
    group_id: str = Field(..., min_length=1, max_length=128)
    group_name: str | None = None
    author_name: str | None = None
    author_profile_url: str | None = None
    text: str = Field(default="", max_length=16384)
    post_url: str | None = None
    timestamp: datetime | None = None
    images: list[str] = Field(default_factory=list)
    reaction_count: int | None = None
    comment_count: int | None = None
    share_count: int | None = None
    raw_html: str | None = None


class MatchedKeyword(BaseModel):
    keyword: str
    category: str
    locale: str


class MatchedJob(BaseModel):
    """A post that matched keyword criteria — sent to the Node.js server."""
    post: FbPost
    matched_keywords: list[MatchedKeyword]
    buyer_intent_score: int = Field(..., ge=0, le=100)
    locale: str


class CrawlResult(BaseModel):
    group_id: str
    posts_fetched: int
    posts_matched: int
    duration_seconds: float
    errors: list[str] = Field(default_factory=list)
    last_post_timestamp: datetime | None = None


class CrawlRoundResult(BaseModel):
    started_at: datetime
    completed_at: datetime
    groups_crawled: int
    total_posts_fetched: int
    total_posts_matched: int
    matched_jobs: list[MatchedJob] = Field(default_factory=list)
    group_results: list[CrawlResult] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    crawler_state: str
    last_crawl_at: datetime | None = None
    groups_active: int = 0
    groups_total: int = 0
    session_valid: bool = False
    uptime_seconds: float = 0.0


class WebhookPayload(BaseModel):
    """Payload sent to the Node.js server webhook."""
    schema_version: int = 1
    source_id: str
    posts: list[MatchedJob]


class GroupListResponse(BaseModel):
    groups: list[GroupConfig]
    total: int
