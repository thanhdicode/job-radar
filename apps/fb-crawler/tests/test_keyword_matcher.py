"""Tests for the keyword matcher."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

# Add src to path
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from fb_crawler.matcher.keyword_matcher import KeywordMatcher, _normalize_text
from fb_crawler.models import FbPost, GroupLocale

# Minimal keyword config for testing
TEST_KEYWORDS = {
    "buyer_intent": {
        "vi": ["can nguoi lam web", "tim dev", "tuyen dev"],
        "en": ["looking for developer", "need a dev", "hiring developer"],
    },
    "service_skills": {
        "vi": ["website", "react", "python"],
        "en": ["website", "react", "python", "api"],
    },
    "transaction_contact": {
        "vi": ["lien he", "inbox"],
        "en": ["contact me", "dm me", "send cv"],
    },
    "urgency": {
        "vi": ["gap", "asap"],
        "en": ["urgent", "asap"],
    },
    "budget": {
        "vi": ["vnd", "trieu"],
        "en": ["usd", "$"],
    },
    "hard_negatives": {
        "vi": ["khoa hoc", "dao tao"],
        "en": ["course", "tutorial", "bootcamp"],
    },
}


@pytest.fixture
def matcher() -> KeywordMatcher:
    return KeywordMatcher(TEST_KEYWORDS)


def _make_post(text: str, group_id: str = "test_group") -> FbPost:
    return FbPost(
        post_id=f"post_{abs(hash(text)) % 10000}",
        group_id=group_id,
        text=text,
    )


class TestNormalizeText:
    def test_folds_vietnamese_accents(self) -> None:
        assert _normalize_text("cần người làm web") == "can nguoi lam web"

    def test_lowercases(self) -> None:
        assert _normalize_text("LOOKING FOR DEVELOPER") == "looking for developer"

    def test_collapses_whitespace(self) -> None:
        assert _normalize_text("hello   world") == "hello world"


class TestBuyerIntentMatch:
    def test_vi_buyer_intent_matches(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Cần người làm web gấp, inbox nhé")
        result = matcher.match(post)
        assert result is not None
        assert result.buyer_intent_score >= 30
        assert any(kw.category == "buyer_intent" for kw in result.matched_keywords)

    def test_en_buyer_intent_matches(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Looking for developer to build a React website. Contact me!")
        result = matcher.match(post)
        assert result is not None
        assert result.buyer_intent_score >= 30

    def test_tuyendung_matches(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Tuyển dev React, lương 20 triệu, gửi CV")
        result = matcher.match(post)
        assert result is not None
        assert result.locale == "vi"


class TestHardNegatives:
    def test_vi_hard_negative_suppresses(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Khóa học lập trình web, cần người làm web")
        result = matcher.match(post)
        assert result is None

    def test_en_hard_negative_suppresses(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Check out my course on how to hire a developer")
        result = matcher.match(post)
        assert result is None

    def test_tutorial_suppresses(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Tutorial: how to build a website with React")
        result = matcher.match(post)
        assert result is None


class TestServiceSkillWithSupporting:
    def test_service_alone_does_not_match(self, matcher: KeywordMatcher) -> None:
        post = _make_post("I love building websites with React and Python")
        result = matcher.match(post)
        assert result is None

    def test_service_with_transaction_matches(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Building a React website, DM me if interested")
        result = matcher.match(post)
        assert result is not None
        assert result.buyer_intent_score >= 25

    def test_service_with_budget_matches(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Need a Python API built, budget $500")
        result = matcher.match(post)
        assert result is not None


class TestEmptyAndEdgeCases:
    def test_empty_text_returns_none(self, matcher: KeywordMatcher) -> None:
        post = _make_post("")
        result = matcher.match(post)
        assert result is None

    def test_no_keywords_returns_none(self, matcher: KeywordMatcher) -> None:
        post = _make_post("The weather is nice today")
        result = matcher.match(post)
        assert result is None

    def test_score_capped_at_100(self, matcher: KeywordMatcher) -> None:
        post = _make_post(
            "Looking for developer to build a React website API. "
            "Contact me urgently! Budget $5000 USD. Send CV ASAP."
        )
        result = matcher.match(post)
        assert result is not None
        assert result.buyer_intent_score <= 100
