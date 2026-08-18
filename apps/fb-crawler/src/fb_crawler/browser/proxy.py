"""Residential proxy manager for Facebook traffic.

All Facebook traffic must go through a residential proxy.
Datacenter IPs will be blocked by Facebook.
"""

from __future__ import annotations

import random
from typing import Any

from structlog import get_logger

from ..settings import ProxySettings

logger = get_logger(__name__)


class ProxyManager:
    """Manages proxy configuration for browser sessions.

    Supports:
    - Single proxy URL from config/env
    - Multiple proxy URLs for rotation
    - Sticky session (same proxy for duration of a session)
    """

    def __init__(self, settings: ProxySettings) -> None:
        self.settings = settings
        self._proxies: list[str] = []
        self._current_proxy: str | None = None

        # Parse proxy URL(s) — support comma-separated for rotation
        raw_url = settings.url.strip()
        if raw_url:
            self._proxies = [p.strip() for p in raw_url.split(",") if p.strip()]

    def add_proxy(self, proxy_url: str) -> None:
        """Add a proxy URL to the rotation pool."""
        if proxy_url and proxy_url not in self._proxies:
            self._proxies.append(proxy_url)

    def get_proxy(self, sticky: bool = False) -> str | None:
        """Get a proxy URL.

        Args:
            sticky: If True, returns the same proxy for the current session.
                    If False, rotates to a new proxy.
        """
        if not self._proxies:
            logger.warning("no_proxy_configured")
            return None

        if sticky and self._current_proxy:
            return self._current_proxy

        self._current_proxy = random.choice(self._proxies)
        logger.info("proxy_selected", proxy=self._current_proxy[:20] + "...")
        return self._current_proxy

    def clear_sticky(self) -> None:
        """Clear the sticky proxy, allowing rotation on next get_proxy()."""
        self._current_proxy = None

    def get_launch_args(self, sticky: bool = False) -> dict[str, Any]:
        """Get proxy configuration for Playwright browser launch.

        Returns a dict with 'proxy' key for Playwright, or empty dict
        if no proxy is configured.
        """
        proxy_url = self.get_proxy(sticky=sticky)
        if not proxy_url:
            return {}

        proxy_config: dict[str, str] = {"server": proxy_url}

        # Parse user:pass@host:port if present
        if "@" in proxy_url:
            # Format: http://user:pass@host:port
            auth_part = proxy_url.split("@")[0].split("://")[1] if "://" in proxy_url else proxy_url.split("@")[0]
            if ":" in auth_part:
                username, password = auth_part.split(":", 1)
                proxy_config["username"] = username
                proxy_config["password"] = password

        return {"proxy": proxy_config}

    def has_proxy(self) -> bool:
        """Check if any proxy is configured."""
        return len(self._proxies) > 0
