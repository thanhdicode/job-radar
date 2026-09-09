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
    "job_seeker": {
        "vi": ["tim viec", "can viec"],
        "en": ["looking for work", "looking for a job"],
    },
    "provider_offer": {"vi": ["nhan lam", "nhan code"], "en": ["hire me"]},
    "demand_context": {"vi": ["can", "tim", "ai nhan"], "en": ["need", "looking"]},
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


class TestDirection:
    def test_provider_self_promotion_does_not_match(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Nhận làm web WordPress, chuyên Python, giá mềm, ib báo giá")
        assert matcher.match(post) is None

    def test_customer_request_matches_when_provider_terms_are_quoted(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Cần người làm web, ai nhận làm thì ib báo giá giúp mình")
        result = matcher.match(post)
        assert result is not None
        assert any(keyword.category == "buyer_intent" for keyword in result.matched_keywords)
    def test_clean_provider_offer_does_not_match_without_hard_negative(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Nhận làm web WordPress, inbox báo giá")
        assert matcher.match(post) is None


    def test_job_seeker_does_not_match_service_and_contact(self, matcher: KeywordMatcher) -> None:
        post = _make_post("Mình tìm việc frontend, có React và Python, ai cần thì inbox")
        assert matcher.match(post) is None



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


class TestDiacriticKeywords:
    """Regression: patterns must be compiled from the *normalized* keyword.

    match() searches _normalize_text(post.text), which is accent-folded, so a
    pattern built from the raw accented keyword can never match. The fixtures
    in TEST_KEYWORDS above are all pre-folded ASCII, which is why this class
    exists: it feeds the matcher keywords the way keywords.yaml actually
    writes them.
    """

    ACCENTED_KEYWORDS = {
        "buyer_intent": {
            "vi": ["tuyển dev", "cần người code", "tuyển lập trình viên"],
            "en": [],
        },
    }

    @pytest.mark.parametrize(
        "text",
        [
            "Shop mình tuyển dev PHP làm website bán hàng, inbox nhé",
            "Cần người code cái tool crawl data, trả phí đầy đủ",
            "Tuyển lập trình viên fullstack cho dự án 3 tháng",
        ],
    )
    def test_accented_keyword_matches_accented_post(self, text: str) -> None:
        matcher = KeywordMatcher(self.ACCENTED_KEYWORDS)
        result = matcher.match(_make_post(text))
        assert result is not None, f"accented buyer-intent keyword failed to match: {text!r}"

    def test_every_shipped_keyword_matches_its_own_normalized_form(self) -> None:
        """Guard the real keywords.yaml against pattern/text normalization drift.

        Every compiled pattern must at minimum match the normalized form of the
        keyword it was built from. Anything that fails this is dead weight that
        can never fire on a real post.
        """
        import yaml

        config_path = Path(__file__).parent.parent / "config" / "keywords.yaml"
        config = yaml.safe_load(config_path.read_text(encoding="utf-8"))
        matcher = KeywordMatcher(config)

        dead: list[str] = []
        for category in (
            "buyer_intent",
            "service_skills",
            "transaction_contact",
            "urgency",
            "budget",
            "job_seeker",
            "provider_offer",
            "demand_context",
            "hard_negatives",
        ):
            for locale, entries in getattr(matcher, category).items():
                for keyword, pattern in entries:
                    if not pattern.search(keyword):
                        dead.append(f"{category}.{locale}: {keyword!r}")

        assert not dead, "keywords whose pattern cannot match their own normalized form: " + repr(
            dead
        )
