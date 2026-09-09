"""Application settings loaded from environment variables."""

from __future__ import annotations

import os
from pathlib import Path

import yaml
from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings


class CrawlerSettings(BaseModel):
    # Realtime polling interval (seconds between polls per group)
    poll_interval_seconds: int = 300
    # Max concurrent group pollers
    max_concurrent_polls: int = 10
    # Max posts to fetch per poll
    max_posts_per_group: int = 20
    # Max age of posts to process (older posts skipped)
    max_posts_age_hours: int = 48
    # Minimum group members for auto-discovery
    min_group_members: int = 10000
    # Max groups to monitor
    max_groups: int = 50
    # Browser settings (only used for login_manual.py)
    browser_type: str = "chromium"
    headless: bool = False
    viewport_width: int = 1366
    viewport_height: int = 768
    locale: str = "en-US"
    timezone: str = "America/New_York"
    session_file: str = "data/sessions/fb_session.json"
    webhook_url: str = "http://localhost:3000/api/internal/fb-event"
    webhook_secret: str = ""
    webhook_timeout_seconds: int = 10
    webhook_max_retries: int = 3


class ProxySettings(BaseModel):
    url: str = ""
    sticky_session_seconds: int = 600


class AntiDetectionSettings(BaseModel):
    action_delay_min: int = 8
    action_delay_max: int = 22
    action_delay_mode: int = 12
    typing_delay_min: int = 50
    typing_delay_max: int = 150
    mouse_frames: int = 30
    scroll_pause_min: int = 2
    scroll_pause_max: int = 5
    scroll_back_probability: float = 0.15
    backspace_probability: float = 0.05


class ServerSettings(BaseModel):
    host: str = "0.0.0.0"
    port: int = 8100


class LoggingSettings(BaseModel):
    level: str = "info"
    format: str = "json"


class Settings(BaseSettings):
    """Top-level settings, loaded from config YAML + env overrides."""

    crawler: CrawlerSettings = Field(default_factory=CrawlerSettings)
    proxy: ProxySettings = Field(default_factory=ProxySettings)
    anti_detection: AntiDetectionSettings = Field(default_factory=AntiDetectionSettings)
    server: ServerSettings = Field(default_factory=ServerSettings)
    logging: LoggingSettings = Field(default_factory=LoggingSettings)

    config_dir: str = Field(default="config", alias="FB_CRAWLER_CONFIG_DIR")


def load_settings(config_dir: str | None = None) -> Settings:
    """Load settings from YAML config file, with env var overrides."""
    cfg_dir = config_dir or os.environ.get("FB_CRAWLER_CONFIG_DIR", "config")
    cfg_path = Path(cfg_dir) / "crawler_config.yaml"

    data: dict = {}
    if cfg_path.exists():
        with open(cfg_path, encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}

    settings = Settings.model_validate(data)

    proxy_url = os.environ.get("FB_PROXY_URL", "")
    if proxy_url:
        settings.proxy.url = proxy_url

    webhook_url = os.environ.get("FB_WEBHOOK_URL", "")
    if webhook_url:
        settings.crawler.webhook_url = webhook_url

    webhook_secret = os.environ.get("FB_WEBHOOK_SECRET", "")
    if webhook_secret:
        settings.crawler.webhook_secret = webhook_secret

    session_file = os.environ.get("FB_SESSION_PATH", "")
    if session_file:
        settings.crawler.session_file = session_file

    return settings


def load_groups(config_dir: str | None = None) -> list[dict]:
    """Load group configuration from YAML."""
    cfg_dir = config_dir or os.environ.get("FB_CRAWLER_CONFIG_DIR", "config")
    cfg_path = Path(cfg_dir) / "groups.yaml"

    if not cfg_path.exists():
        return []

    with open(cfg_path, encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}

    return data.get("groups", [])


def load_keywords(config_dir: str | None = None) -> dict:
    """Load keyword configuration from YAML."""
    cfg_dir = config_dir or os.environ.get("FB_CRAWLER_CONFIG_DIR", "config")
    cfg_path = Path(cfg_dir) / "keywords.yaml"

    if not cfg_path.exists():
        return {}

    with open(cfg_path, encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}

    return data
