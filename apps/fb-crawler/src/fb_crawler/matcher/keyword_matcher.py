"""Keyword matcher — detect job postings matching buyer-intent keywords.

Pre-filters posts before sending to the Node.js pipeline.
Uses bilingual (Vietnamese + English) keyword packs.

Scoring model (simplified, mirrors FastScore in MASTER_PLAN.md):
- Buyer intent: 30 points (any match in this category)
- Service/skill match: 25 points
- Transaction/contact: 15 points
- Urgency: 10 points
- Budget/commercial: 10 points
Total: 100 points

Hard negatives suppress the score to 0.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from ..models import FbPost, MatchedJob, MatchedKeyword


def _fold_accents(text: str) -> str:
    """Normalize Unicode and fold accents for matching.

    Vietnamese: 'cần' → 'can', 'tìm' → 'tim', etc.
    """
    normalized = unicodedata.normalize("NFKD", text)
    without_marks = "".join(c for c in normalized if not unicodedata.combining(c))
    # đ/Đ are standalone Vietnamese letters, not a base letter plus a
    # combining mark, so NFKD leaves them untouched. Fold them explicitly so
    # posts written with diacritics and the common ASCII style used in
    # Facebook groups match the same keyword ("đang" == "dang").
    return without_marks.translate(str.maketrans({"đ": "d", "Đ": "D"}))


def _normalize_text(text: str) -> str:
    """Normalize text for keyword matching: lowercase, fold accents, collapse whitespace."""
    text = text.lower().strip()
    text = _fold_accents(text)
    text = re.sub(r"\s+", " ", text)
    return text

def _keyword_pattern(kw: str) -> re.Pattern[str]:
    """Compile a keyword into a token-bounded match pattern.

    Bound the start/end when they are word characters, including multi-word
    phrases. Without the trailing boundary, Vietnamese ``can dev`` also
    matches the English supply-side phrase ``I can develop websites``.
    Punctuation-led terms such as ``$`` remain literal substring matches.
    """
    escaped = re.escape(kw)
    start = r"(?<!\w)" if kw and kw[0].isalnum() else ""
    end = r"(?!\w)" if kw and kw[-1].isalnum() else ""
    return re.compile(f"{start}{escaped}{end}")


# Category scores (mirrors FastScore in MASTER_PLAN.md section 12)
CATEGORY_SCORES: dict[str, int] = {
    "buyer_intent": 30,
    "service_skills": 25,
    "transaction_contact": 15,
    "urgency": 10,
    "budget": 10,
}


class KeywordMatcher:
    """Match posts against keyword packs for job posting detection."""

    def __init__(self, keywords_config: dict[str, Any]) -> None:
        """Initialize with keywords config from keywords.yaml.

        Expected structure:
            buyer_intent:
              vi: [...]
              en: [...]
            service_skills:
              vi: [...]
              en: [...]
            ...
            hard_negatives:
              vi: [...]
              en: [...]
        """
        self.buyer_intent = self._load_category(keywords_config, "buyer_intent")
        self.service_skills = self._load_category(keywords_config, "service_skills")
        self.transaction_contact = self._load_category(keywords_config, "transaction_contact")
        self.urgency = self._load_category(keywords_config, "urgency")
        self.budget = self._load_category(keywords_config, "budget")
        self.job_seeker = self._load_category(keywords_config, "job_seeker")
        self.provider_offer = self._load_category(keywords_config, "provider_offer")
        self.provider_override_context = self._load_category(
            keywords_config, "provider_override_context"
        )
        self.generic_employment = self._load_category(keywords_config, "generic_employment")
        self.hard_negatives = self._load_category(keywords_config, "hard_negatives")

    def _load_category(
        self, config: dict[str, Any], category: str
    ) -> dict[str, list[tuple[str, re.Pattern[str]]]]:
        """Load a keyword category, returning {locale: [(keyword, compiled pattern)]}."""
        raw = config.get(category, {})
        result: dict[str, list[tuple[str, re.Pattern[str]]]] = {}
        for locale in ("vi", "en"):
            keywords = raw.get(locale, [])
            # Patterns must be built from the normalized keyword: match() runs
            # against _normalize_text(post.text), so a pattern compiled from the
            # raw accented form can never match ("tuyển dev" vs "tuyen dev").
            normalized = [_normalize_text(kw) for kw in keywords if kw]
            result[locale] = [(kw, _keyword_pattern(kw)) for kw in normalized]
        return result

    def match(self, post: FbPost) -> MatchedJob | None:
        """Check if a post matches keyword criteria.

        Returns MatchedJob if the post is a candidate, None otherwise.
        A post is a candidate if:
        1. No hard negatives match
        2. Buyer intent matches (any locale), OR
        3. Service/skill matches + at least one supporting signal (transaction/urgency/budget)
        """
        text = _normalize_text(post.text)
        if not text:
            return None

        # A job-seeker post is never a buyer lead, even if it mentions a
        # service and contact channel (for example, "tìm việc frontend, inbox").
        for locale in ("vi", "en"):
            for _kw, pattern in self.job_seeker.get(locale, []):
                if pattern.search(text):
                    return None

        provider_entries = [
            (keyword, pattern)
            for locale in ("vi", "en")
            for keyword, pattern in self.provider_offer.get(locale, [])
        ]
        buyer_patterns = [
            pattern
            for locale in ("vi", "en")
            for _kw, pattern in self.buyer_intent.get(locale, [])
        ]
        override_patterns = [
            pattern
            for locale in ("vi", "en")
            for _kw, pattern in self.provider_override_context.get(locale, [])
        ]
        service_patterns = [
            pattern
            for locale in ("vi", "en")
            for _kw, pattern in self.service_skills.get(locale, [])
        ]
        has_provider_offer = any(pattern.search(text) for _, pattern in provider_entries)
        has_override_context = any(pattern.search(text) for pattern in override_patterns)

        # A provider-led clause is supply-side even when it ends in a
        # buyer-shaped CTA. The exception is a complete buyer request in an
        # earlier clause (buyer grammar + software service), followed by wording
        # such as "nhận làm được thì inbox". This is clause-local on purpose:
        # global first/last-occurrence rules misclassify both seller CTAs and
        # buyers describing a failed provider.
        seller_prefix = re.compile(
            r"^(?:em|minh|toi|ben em|ben minh|team em|we|i|our team)\s+"
            r"(?:(?:la|am|are)\s+)?(?:a\s+)?"
        )
        ambiguous_nouns = {"freelancer", "outsource"}
        prior_buyer_request = False
        for raw_clause in re.split(r"[.!?\n]+", text):
            clause = raw_clause.strip(" \t\"'“”‘’")
            if not clause:
                continue
            stripped = seller_prefix.sub("", clause, count=1)
            had_self_prefix = stripped != clause
            seller_led = any(
                pattern.match(stripped)
                and (keyword not in ambiguous_nouns or had_self_prefix)
                for keyword, pattern in provider_entries
            )
            if seller_led and not prior_buyer_request:
                return None
            clause_has_buyer = any(pattern.search(clause) for pattern in buyer_patterns)
            clause_has_override = any(pattern.search(clause) for pattern in override_patterns)
            clause_has_service = any(pattern.search(clause) for pattern in service_patterns)
            if (clause_has_buyer or clause_has_override) and clause_has_service:
                prior_buyer_request = True

        # Check hard negatives first
        for locale in ("vi", "en"):
            for _kw, pattern in self.hard_negatives.get(locale, []):
                if pattern.search(text):
                    return None
        matched_keywords: list[MatchedKeyword] = []
        score = 0

        # Check buyer intent (highest weight)
        has_buyer_intent = False
        buyer_intent_locale = "en"
        for locale in ("vi", "en"):
            for kw, pattern in self.buyer_intent.get(locale, []):
                if pattern.search(text):
                    matched_keywords.append(
                        MatchedKeyword(keyword=kw, category="buyer_intent", locale=locale)
                    )
                    has_buyer_intent = True
                    buyer_intent_locale = locale
                    break
            if has_buyer_intent:
                break

        # A generic override ("ai nhận", "bên nào nhận") is buyer intent only
        # with a software-service object. Without that constraint, ordinary
        # requests such as "ai nhận ship đơn này" become software leads.
        has_service_context = any(pattern.search(text) for pattern in service_patterns)
        if not has_buyer_intent and has_override_context and has_service_context:
            for locale in ("vi", "en"):
                for kw, pattern in self.provider_override_context.get(locale, []):
                    if pattern.search(text):
                        matched_keywords.append(
                            MatchedKeyword(keyword=kw, category="buyer_intent", locale=locale)
                        )
                        has_buyer_intent = True
                        buyer_intent_locale = locale
                        break
                if has_buyer_intent:
                    break

        # A provider mention that is neither seller-led nor part of an explicit
        # demand phrase is ambiguous supply, not enough to enter through the
        # broad service+contact fallback.
        if has_provider_offer and not has_buyer_intent:
            return None

        if has_buyer_intent:
            score += CATEGORY_SCORES["buyer_intent"]
        else:
            # Generic staff ads can mention incidental technology (a cashier
            # using a POS tool, content staff posting to WordPress). They must
            # not enter through the service+contact fallback; specific IT
            # recruitment phrases above still enter as buyer intent.
            generic_employment = any(
                pattern.search(text)
                for locale in ("vi", "en")
                for _kw, pattern in self.generic_employment.get(locale, [])
            )
            if generic_employment:
                return None

            # Check service/skill match — only admitted with supporting signal
            has_service = False
            for locale in ("vi", "en"):
                for kw, pattern in self.service_skills.get(locale, []):
                    if pattern.search(text):
                        has_service = True
                        matched_keywords.append(
                            MatchedKeyword(keyword=kw, category="service_skills", locale=locale)
                        )
                        break
                if has_service:
                    break

            if not has_service:
                return None

            # Check for supporting signals (transaction, urgency, budget)
            has_supporting = False
            for category_name, category_kws in [
                ("transaction_contact", self.transaction_contact),
                ("urgency", self.urgency),
                ("budget", self.budget),
            ]:
                for locale in ("vi", "en"):
                    for kw, pattern in category_kws.get(locale, []):
                        if pattern.search(text):
                            matched_keywords.append(
                                MatchedKeyword(
                                    keyword=kw,
                                    category=category_name,
                                    locale=locale,
                                )
                            )
                            has_supporting = True
                            break
                    if has_supporting:
                        break
                if has_supporting:
                    break

            if not has_supporting:
                return None

            score += CATEGORY_SCORES["service_skills"]

        # Add supporting category scores
        for category_name, category_kws, score_key in [
            ("transaction_contact", self.transaction_contact, "transaction_contact"),
            ("urgency", self.urgency, "urgency"),
            ("budget", self.budget, "budget"),
        ]:
            for locale in ("vi", "en"):
                for kw, pattern in category_kws.get(locale, []):
                    if pattern.search(text):
                        if not any(
                            mk.category == category_name and mk.keyword == kw
                            for mk in matched_keywords
                        ):
                            matched_keywords.append(
                                MatchedKeyword(
                                    keyword=kw,
                                    category=category_name,
                                    locale=locale,
                                )
                            )
                        score += CATEGORY_SCORES.get(score_key, 0)
                        break
                else:
                    continue
                break

        # Determine locale from matched keywords
        locale = "en"
        vi_count = sum(1 for mk in matched_keywords if mk.locale == "vi")
        en_count = sum(1 for mk in matched_keywords if mk.locale == "en")
        if vi_count > en_count:
            locale = "vi"
        elif has_buyer_intent:
            locale = buyer_intent_locale

        score = min(score, 100)

        return MatchedJob(
            post=post,
            matched_keywords=matched_keywords,
            buyer_intent_score=score,
            locale=locale,
        )
