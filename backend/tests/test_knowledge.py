"""Ranking regressions for the articles the assistant cites.

A citation under an answer is a claim that the article supports it, so the two
failure modes here are not symmetric: citing the wrong article is worse than
citing none. The off-topic cases below are the ones that matter most.
"""

import pytest

from app.services.knowledge import ARTICLES, retrieve

# question -> the article a reader would expect at the top
EXPECTED_TOP = [
    ("cộng tác viên chốt đơn nạp tiền", "job-scam"),
    ("tự xưng công an bắt chuyển tiền vào tài khoản tạm giữ", "authority-impersonation"),
    ("Tôi lỡ chuyển tiền cho kẻ lừa đảo rồi, làm sao để lấy lại tiền?", "after-transfer"),
    ("trúng thưởng phải nộp phí nhận giải", "prize-scam"),
    ("Có nên bấm vào link ngân hàng gửi trong tin nhắn không?", "phishing-link"),
    ("Tôi có nên chuyển tiền không?", "verify-channel"),
    ("shipper báo đơn hàng sai địa chỉ đòi phí giao lại", "delivery-scam"),
    ("sàn đầu tư cam kết lãi 30% mỗi tháng", "investment-scam"),
    ("có người xin mã OTP của tôi", "otp"),
    ("đặt cọc thuê phòng trọ qua mạng", "bca-20260626"),
]

OFF_TOPIC = [
    "hôm nay trời đẹp quá",
    "công thức nấu phở bò",
    "mấy giờ rồi bạn",
    "",
]


@pytest.mark.parametrize("question,expected", EXPECTED_TOP)
def test_the_expected_article_is_ranked_first(question, expected):
    assert [a["id"] for a in retrieve(question)][:1] == [expected]


@pytest.mark.parametrize("question", OFF_TOPIC)
def test_an_off_topic_question_is_cited_nothing(question):
    # Accent folding makes unrelated syllables collide ("quá" meets "quà
    # tặng"), which used to be enough to attach a citation to small talk.
    assert retrieve(question) == []


def test_a_related_question_also_surfaces_the_specific_article():
    # Both answers are defensible here, so only membership is pinned.
    assert "deepfake-call" in [
        a["id"] for a in retrieve("Mẹ gọi video bảo chuyển tiền gấp, mặt hơi mờ")
    ]


def test_ranking_is_stable_for_the_same_question():
    question = "cộng tác viên chốt đơn nạp tiền"
    assert [a["id"] for a in retrieve(question)] == [
        a["id"] for a in retrieve(question)
    ]


def test_retrieve_respects_the_limit():
    assert len(retrieve("chuyển tiền lừa đảo ngân hàng otp", limit=2)) <= 2


def test_every_article_carries_what_a_citation_needs():
    seen = set()
    for article in ARTICLES:
        for field in ("id", "title", "url", "publisher", "excerpt"):
            assert article.get(field), f"{article.get('id')} thiếu {field}"
        assert article["id"] not in seen
        seen.add(article["id"])
        assert isinstance(article.get("tags"), list) and article["tags"]
