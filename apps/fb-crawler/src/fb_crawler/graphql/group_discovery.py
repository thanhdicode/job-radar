"""Group discovery — find large Facebook groups (>10K members) for job posting monitoring.

Uses the headless browser to scan the user's joined groups page and search for
job-related groups. Filters by member count and saves to groups.yaml.
"""

from __future__ import annotations

import asyncio
from typing import Any

import yaml
from structlog import get_logger

from .headless_browser import HeadlessBrowserPoller

logger = get_logger(__name__)

SEARCH_KEYWORDS = [
    "tuyển dụng IT",
    "việc làm IT",
    "tuyển lập trình viên",
    "việc làm remote",
    "tuyển dụng developer",
    "freelancer Vietnam",
    "outsource Vietnam",
    "nhận làm web",
    "nhận code",
    "code thuê",
    "nhận làm app",
    "code tool",
    "làm tool automation",
    "remote jobs developer",
    "freelance developer jobs",
    "hire developer",
    "web developer jobs",
    "fullstack developer jobs",
    "IT jobs hiring",
]


class GroupDiscovery:
    """Discover large Facebook groups for job monitoring using headless browser."""

    def __init__(
        self,
        browser: HeadlessBrowserPoller,
        min_members: int = 10000,
        max_groups: int = 50,
    ) -> None:
        self.browser = browser
        self.min_members = min_members
        self.max_groups = max_groups

    async def discover_groups(self, keywords: list[str] | None = None) -> list[dict[str, Any]]:
        """Discover groups: scan joined groups + search by keywords."""
        all_groups: dict[str, dict[str, Any]] = {}

        # 1. Scan user's joined groups
        try:
            joined = await self._scan_joined_groups()
            for g in joined:
                gid = g["id"]
                if gid not in all_groups:
                    all_groups[gid] = g
                    logger.info("joined_group_found", group_id=gid, name=g.get("name", "")[:50], members=g.get("member_count", 0))
        except Exception as exc:
            logger.warning("joined_groups_scan_failed", error=str(exc))

        # 2. Search by keywords
        kws = keywords or SEARCH_KEYWORDS
        for kw in kws:
            if len(all_groups) >= self.max_groups:
                break
            try:
                groups = await self._search_groups(kw)
                for g in groups:
                    gid = g["id"]
                    if gid not in all_groups:
                        all_groups[gid] = g
                        logger.info("search_group_found", keyword=kw, group_id=gid, name=g.get("name", "")[:50], members=g.get("member_count", 0))
            except Exception as exc:
                logger.warning("search_failed", keyword=kw, error=str(exc))
            await asyncio.sleep(2)

        # Filter by member count and sort
        filtered = [g for g in all_groups.values() if g.get("member_count", 0) >= self.min_members]
        filtered.sort(key=lambda x: x.get("member_count", 0), reverse=True)

        logger.info("discovery_complete", total_found=len(all_groups), filtered=len(filtered))
        return filtered[: self.max_groups]

    async def _scan_joined_groups(self) -> list[dict[str, Any]]:
        """Scan the user's groups page for joined groups."""
        page = await self.browser._context.new_page()
        try:
            await page.goto("https://www.facebook.com/groups/", wait_until="domcontentloaded", timeout=20000)
            await asyncio.sleep(5)
            for _ in range(3):
                await page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                await asyncio.sleep(2)

            groups = await page.evaluate("""
                () => {
                    const groups = [];
                    const seen = new Set();
                    const links = document.querySelectorAll('a[href*="/groups/"]');
                    for (const link of links) {
                        const href = link.href;
                        const text = link.textContent?.trim() || '';
                        const match = href.match(/\\/groups\\/([^/]+)\\/?$/);
                        if (!match || !match[1]) continue;
                        const gid = match[1];
                        if (['feed', 'discover', 'create'].includes(gid)) continue;
                        if (gid.startsWith('?')) continue;
                        if (seen.has(gid)) continue;
                        if (text.length < 3) continue;
                        seen.add(gid);
                        groups.push({ id: gid, name: text, url: href, member_count: 0 });
                    }
                    return groups;
                }
            """)

            result = []
            for g in groups[:40]:
                member_count = await self._get_group_member_count(g["id"])
                g["member_count"] = member_count
                g["locale"] = "vi"
                result.append(g)
                await asyncio.sleep(1)
            return result
        finally:
            await page.close()

    async def _search_groups(self, keyword: str) -> list[dict[str, Any]]:
        """Search Facebook groups by keyword using headless browser."""
        from urllib.parse import quote

        page = await self.browser._context.new_page()
        try:
            url = f"https://www.facebook.com/search/groups/?q={quote(keyword)}"
            await page.goto(url, wait_until="domcontentloaded", timeout=20000)
            await asyncio.sleep(5)
            for _ in range(2):
                await page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                await asyncio.sleep(2)

            groups = await page.evaluate("""
                () => {
                    const groups = [];
                    const seen = new Set();
                    const links = document.querySelectorAll('a[href*="/groups/"]');
                    for (const link of links) {
                        const href = link.href;
                        const text = link.textContent?.trim() || '';
                        const match = href.match(/\\/groups\\/([^/]+)\\/?$/);
                        if (!match || !match[1]) continue;
                        const gid = match[1];
                        if (gid.startsWith('?') || gid === 'feed' || gid === 'discover') continue;
                        if (seen.has(gid)) continue;
                        if (text.length < 3) continue;
                        seen.add(gid);
                        groups.push({ id: gid, name: text, url: href, member_count: 0 });
                    }
                    return groups;
                }
            """)

            result = []
            for g in groups[:15]:
                member_count = await self._get_group_member_count(g["id"])
                g["member_count"] = member_count
                g["locale"] = "vi" if any(c in keyword for c in "ăâêôơưđ") else "en"
                result.append(g)
                await asyncio.sleep(1)
            return result
        finally:
            await page.close()

    async def _get_group_member_count(self, group_id: str) -> int:
        """Visit a group page and extract member count."""
        page = await self.browser._context.new_page()
        try:
            url = f"https://www.facebook.com/groups/{group_id}/"
            await page.goto(url, wait_until="domcontentloaded", timeout=15000)
            await asyncio.sleep(3)

            text = await page.evaluate("""
                () => {
                    const body = document.body?.innerText || '';
                    const patterns = [
                        /([\\d,.]+\\s*[KkMm]?)\\s*thành viên/,
                        /([\\d,.]+\\s*[KkMm]?)\\s*members/,
                    ];
                    for (const p of patterns) {
                        const m = body.match(p);
                        if (m) return m[1];
                    }
                    return '0';
                }
            """)
            return self._parse_member_count(text)
        except Exception:
            return 0
        finally:
            await page.close()

    @staticmethod
    def _parse_member_count(text: str) -> int:
        """Parse member count text like '136,4K' or '1,2M' to integer."""
        text = text.strip().replace(",", "").replace(".", "")
        if not text:
            return 0
        multiplier = 1
        if text.endswith("K") or text.endswith("k"):
            multiplier = 1000
            text = text[:-1]
        elif text.endswith("M") or text.endswith("m"):
            multiplier = 1_000_000
            text = text[:-1]
        try:
            return int(float(text) * multiplier)
        except ValueError:
            return 0


def save_groups_to_yaml(groups: list[dict[str, Any]], path: str) -> None:
    """Save discovered groups to groups.yaml format."""
    yaml_groups = []
    for g in groups:
        entry = {
            "id": g["id"],
            "url": g.get("url", f"https://www.facebook.com/groups/{g['id']}/"),
            "enabled": True,
            "locale": g.get("locale", "en"),
        }
        if g.get("name"):
            entry["name"] = g["name"]
        if g.get("member_count"):
            entry["member_count"] = g["member_count"]
        yaml_groups.append(entry)

    data = {"groups": yaml_groups}
    with open(path, "w", encoding="utf-8") as f:
        yaml.dump(data, f, allow_unicode=True, default_flow_style=False, sort_keys=False)

    logger.info("groups_saved", path=path, count=len(yaml_groups))
