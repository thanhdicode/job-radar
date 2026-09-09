"""Browser session management — login, save/load state."""

from __future__ import annotations

import json
from pathlib import Path

from playwright.async_api import BrowserContext, Page
from structlog import get_logger

logger = get_logger(__name__)


class SessionManager:
    """Manages Facebook browser session (cookies + localStorage)."""

    def __init__(self, session_file: str) -> None:
        self.session_file = Path(session_file)
        self.session_file.parent.mkdir(parents=True, exist_ok=True)

    async def save_state(self, context: BrowserContext) -> None:
        """Save browser context state to file."""
        state = await context.storage_state()
        self.session_file.write_text(json.dumps(state, indent=2), encoding="utf-8")
        logger.info("session_saved", path=str(self.session_file))

    async def load_state(self) -> dict | None:
        """Load saved browser state. Returns None if no session exists."""
        if not self.session_file.exists():
            logger.warning("session_file_not_found", path=str(self.session_file))
            return None

        try:
            data = json.loads(self.session_file.read_text(encoding="utf-8"))
            logger.info("session_loaded", path=str(self.session_file))
            return data
        except (json.JSONDecodeError, OSError) as exc:
            logger.error("session_load_failed", error=str(exc))
            return None

    def session_exists(self) -> bool:
        """Check if a session file exists."""
        return self.session_file.exists()

    def delete_session(self) -> None:
        """Delete the session file (force re-login)."""
        if self.session_file.exists():
            self.session_file.unlink()
            logger.info("session_deleted", path=str(self.session_file))

    async def is_logged_in(self, page: Page) -> bool:
        """Check if the current session is still authenticated on Facebook."""
        try:
            cookies = await page.context.cookies("https://www.facebook.com")
            has_c_user = any(c["name"] == "c_user" for c in cookies)
            await page.goto(
                "https://www.facebook.com/",
                wait_until="domcontentloaded",
                timeout=30000,
            )
            # If we see login form, session is invalid
            login_form = await page.query_selector('form[action*="login"], input[name="email"]')
            if login_form:
                logger.warning("session_expired_login_form_detected")
                return False
            if not has_c_user:
                logger.warning("session_expired_no_c_user_cookie")
                return False
            # Check for typical logged-in elements
            nav = await page.query_selector('[role="navigation"], div[role="banner"]')
            return nav is not None
        except Exception as exc:
            logger.error("session_check_failed", error=str(exc))
            return False
