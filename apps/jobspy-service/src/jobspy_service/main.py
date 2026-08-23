"""
JobRadar JobSpy sidecar service.

Wraps the open-source `jobspy` scraper library behind a small, bounded HTTP
API so the Node.js server can pull aggregated listings from job boards that
do NOT offer public APIs (Indeed, Glassdoor, ZipRecruiter, Google, Bayt,
Naukri).

OPERATOR NOTICE — Terms-of-Service risk:
These boards prohibit automated access in their ToS. This service exists for
PERSONAL, low-volume job hunting only. Keep results_wanted and poll interval
small, never deploy this as a multi-tenant SaaS feature, and be prepared to
disable it (JOBSPY_ENABLED=false) if a board blocks your egress IP.
"""

from __future__ import annotations

import logging
import time
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger("jobspy_service")
logging.basicConfig(level=logging.INFO)

app = FastAPI(title="jobradar-jobspy-service", version="0.1.0")

STARTED_AT = time.time()


class SearchSpec(BaseModel):
    """A single search to run through jobspy."""

    term: str = Field(min_length=1, max_length=200)
    location: str = Field(default="", max_length=120)
    country_indeed: str = Field(default="USA", max_length=40)
    sites: list[
        Literal["indeed", "glassdoor", "zip_recruiter", "google", "bayt", "naukri"]
    ] = Field(default_factory=lambda: ["indeed", "glassdoor"])
    results_wanted: int = Field(default=15, ge=1, le=50)
    hours_old: int = Field(default=72, ge=1, le=336)
    is_remote: bool = False


class SearchRequest(BaseModel):
    searches: list[SearchSpec] = Field(min_length=1, max_length=10)


class HealthResponse(BaseModel):
    status: str
    uptime_seconds: float


@app.get("/health")
def health() -> HealthResponse:
    return HealthResponse(status="ok", uptime_seconds=round(time.time() - STARTED_AT, 1))


@app.post("/search")
def search(req: SearchRequest) -> dict[str, Any]:
    """Run bounded searches and return normalized job rows."""
    from jobspy import scrape_jobs  # imported lazily so /health stays cheap

    jobs: list[dict[str, Any]] = []
    errors: list[dict[str, str]] = []

    for spec in req.searches:
        started = time.monotonic()
        try:
            df = scrape_jobs(
                site_name=spec.sites,
                search_term=spec.term,
                location=spec.location or None,
                country_indeed=spec.country_indeed,
                results_wanted=spec.results_wanted,
                hours_old=spec.hours_old,
                is_remote=spec.is_remote,
            )
        except Exception as exc:  # noqa: BLE001 — surface per-search failure, keep others alive
            logger.warning("search failed term=%r err=%s", spec.term, exc)
            errors.append({"term": spec.term, "error": str(exc)[:300]})
            continue

        duration_ms = int((time.monotonic() - started) * 1000)
        logger.info(
            "search term=%r sites=%s rows=%d ms=%d",
            spec.term,
            ",".join(spec.sites),
            len(df.index),
            duration_ms,
        )

        for row in df.to_dict(orient="records"):
            date_posted = row.get("date_posted")
            if hasattr(date_posted, "isoformat"):
                date_posted = date_posted.isoformat()
            elif date_posted is not None:
                date_posted = str(date_posted)

            job_type = row.get("job_type") or None
            if not isinstance(job_type, str):
                job_type = ";".join(str(t) for t in job_type) if job_type else None

            description = row.get("description")
            jobs.append(
                {
                    # Stable id: board + company + title hash fallback via URL
                    "external_id": f"{row.get('site', 'unknown')}:{abs(hash((str(row.get('company')), str(row.get('title')), str(row.get('job_url'))))) & 0xFFFFFFFF:08x}",
                    "site": str(row.get("site") or "unknown"),
                    "title": str(row.get("title") or "")[:300],
                    "company": _opt_str(row.get("company")),
                    "location": _opt_str(row.get("location")),
                    "url": _opt_str(row.get("job_url")),
                    "description": _truncate(_clean(description), 8000),
                    "job_type": job_type,
                    "is_remote": bool(row.get("is_remote") or False),
                    "date_posted": date_posted,
                    "min_amount": _num(row.get("min_amount")),
                    "max_amount": _num(row.get("max_amount")),
                    "currency": _opt_str(row.get("currency")),
                    "emails_present": _has_emails(row.get("emails")),
                }
            )

    return {"jobs": jobs, "errors": errors, "count": len(jobs)}


def _opt_str(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    return s[:200] if s else None


def _clean(html: Any) -> str | None:
    if html is None:
        return None
    text = str(html)
    # crude tag strip; full normalization happens on the Node side
    for tag in ("<br>", "<br/>", "<br />"):
        text = text.replace(tag, "\n")
    return text


def _truncate(v: str | None, limit: int) -> str | None:
    if v is None:
        return None
    return v[:limit]


def _num(v: Any) -> float | None:
    try:
        return float(v) if v is not None else None  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _has_emails(emails: Any) -> bool:
    return isinstance(emails, list) and len(emails) > 0
