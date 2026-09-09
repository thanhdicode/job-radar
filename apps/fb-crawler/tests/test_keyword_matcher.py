"""Tests for the keyword matcher."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

# Add src to path
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from fb_crawler.matcher.keyword_matcher import KeywordMatcher, _normalize_text
from fb_crawler.models import FbPost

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
    "provider_override_context": {"vi": ["ai nhan"], "en": ["can someone build"]},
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

    @pytest.mark.parametrize(
        ("accented", "ascii_text"),
        [
            ("đang tìm việc", "dang tim viec"),
            ("đào tạo", "dao tao"),
            ("đồ án", "do an"),
            ("cần người đi chơi", "can nguoi di choi"),
        ],
    )
    def test_folds_vietnamese_d_stroke(self, accented: str, ascii_text: str) -> None:
        assert _normalize_text(accented) == ascii_text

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
            "provider_override_context",
            "generic_employment",
            "hard_negatives",
        ):
            for locale, entries in getattr(matcher, category).items():
                for keyword, pattern in entries:
                    if not pattern.search(keyword):
                        dead.append(f"{category}.{locale}: {keyword!r}")

        assert not dead, "keywords whose pattern cannot match their own normalized form: " + repr(
            dead
        )


class TestProductionKeywordCorpus:
    """Directionality regression corpus using the shipped production config.

    These sentence shapes mirror the project's Vietnamese taxonomy: employer
    demand must match, while provider offers, job seekers, education, student
    work and non-tech recruiting must not. Using the real YAML here closes the
    gap left by the small synthetic fixture above.
    """

    @pytest.fixture(scope="class")
    def production_matcher(self) -> KeywordMatcher:
        import yaml

        config_path = Path(__file__).parent.parent / "config" / "keywords.yaml"
        config = yaml.safe_load(config_path.read_text(encoding="utf-8"))
        return KeywordMatcher(config)

    @pytest.mark.parametrize(
        "text",
        [
            "Cần người làm landing page chạy ads, budget 5tr, cần trong tuần, ib mình.",
            "Ai nhận fix lỗi thanh toán Shopify không? Cần gấp.",
            "Tuyển dụng lập trình viên backend cho dự án 3 tháng, gửi CV.",
            "Tuyen dung dev React, remote, inbox ngay.",
            "Cần thuê freelancer làm automation tool, ngân sách 10 triệu.",
            "Có ai nhận code tool crawl data YouTube không, báo giá giúp.",
            "Can dev lam website ban hang, can gap, inbox bao gia.",
            "Thuê coder sửa lỗi API thanh toán, trả theo dự án.",
            "Cần người hỗ trợ fix web WordPress hôm nay.",
            "Tuyển nhân viên IT quản trị hệ thống, gửi CV.",
            "Ai làm được landing page tích hợp thanh toán không?",
            "Cần người nhận làm website bán hàng, budget 5 triệu, inbox mình.",
            "Cần người nhận làm web bán hàng, ai quan tâm inbox.",
            "Looking for a freelancer to build a small dashboard. DM me.",
            "Need to outsource a React website. Contact me with a quote.",
            "Team trước nhận làm nhưng bỏ dự án, cần người nhận làm tiếp website, inbox mình.",
            "Freelancer cũ bỏ dự án, cần freelancer làm tiếp website, inbox mình.",
            "Cần người nhận làm web gấp. Có bên nhắn em nhận làm nhưng báo giá quá cao, ai làm được inbox.",
            "Cần freelancer làm website. Freelancer cũ nói available for hire nhưng giờ không phản hồi, inbox mình.",
            "Cần freelancer làm website. Nhận làm được dự án này thì inbox báo giá.",
        ],
    )
    def test_buyer_and_employer_posts_match(
        self, production_matcher: KeywordMatcher, text: str
    ) -> None:
        assert production_matcher.match(_make_post(text)) is not None, text

    @pytest.mark.parametrize(
        "text",
        [
            "Em nhận làm website giá sinh viên, ib em.",
            "Nhận làm web WordPress, chuyên Python, giá mềm, ib báo giá.",
            "Nhận code tool, nhận fix bug, inbox báo giá.",
            "Chuyên làm web bán hàng, giá rẻ, inbox ngay.",
            "Nhận làm website, có dự án dài hạn cho bên nào cần.",
            "Dịch vụ tuyển dụng IT uy tín cho doanh nghiệp.",
            "Mình đang tìm job React frontend.",
            "Em đang tìm việc backend, có kinh nghiệm Node.js.",
            "Mình cần tìm job remote Python, open to work.",
            "Khóa học build landing page từ A-Z.",
            "Đào tạo lập trình web miễn phí, tutorial React.",
            "Source code miễn phí, github repo hay, học lập trình.",
            "Shop tuyển nhân viên bán hàng, lương 10 triệu, inbox.",
            "Tuyển kế toán tổng hợp, biết Excel, inbox gửi CV.",
            "Có dự án bất động sản, cần cộng tác viên bán hàng, inbox báo giá.",
            "Cần người đi chơi tối nay, ai rảnh không.",
            "Tìm bạn đi cafe, không phải tuyển dụng.",
            "Code đồ án giúp mình với, bài tập lớn môn web.",
            "I can develop websites and APIs, DM me for affordable rates.",
            "Freelancer web developer specializing in React, DM me.",
            "Bên em nhận làm mọi loại web. Có ai nhận không ạ, ib em.",
            "Em nhận làm web WordPress nha. 'Có ai nhận làm app không?' - em nhận luôn.",
            "Tuyển nhân viên bán hàng quản lý website, lương 10 triệu, inbox gửi CV.",
            "Tuyển nhân viên bán hàng, biết tool Excel, inbox gửi CV.",
            "Tuyển nhân viên content, đăng bài WordPress hàng ngày, lương 8 triệu.",
            "Tuyển vận hành fanpage, dùng bot chat trả lời khách, inbox.",
            "Ai rảnh ghé shop mình chơi, inbox nha.",
            "Cần người nhận làm. Em nhận làm web WordPress, inbox báo giá.",
            "Cần freelancer. Freelancer nhận dự án, inbox.",
            "Need a freelancer. I am a freelancer, DM me.",
            "Tuyển nhân viên thu ngân, dùng tool POS, inbox.",
            "Tuyển nhân viên hành chính, biết tool Excel, inbox.",
            "Tuyển nhân viên sales, dùng tool CRM, inbox.",
            "Tuyển nhân viên kho, dùng tool quản lý kho, inbox.",
            "Cần thuê nhân viên thu ngân dùng tool POS, inbox.",
            "Cần nhân viên hành chính biết tool Excel, inbox.",
            "Cần thuê nhân viên kho dùng tool quản lý, inbox.",
            "Em nhận làm web WordPress. Khách nào cần người nhận làm website thì inbox em.",
            "Nhận làm web uy tín. Bạn đang cần người nhận làm website? Inbox mình ngay.",
            "I am a freelancer. Need a freelancer for your website? DM me.",
            "Ai nhận ship đơn hàng này giúp mình, inbox nhé.",
        ],
    )
    def test_non_buyer_posts_are_rejected(
        self, production_matcher: KeywordMatcher, text: str
    ) -> None:
        assert production_matcher.match(_make_post(text)) is None, text
