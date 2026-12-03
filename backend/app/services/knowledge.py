"""Knowledge lookup behind the assistant's citations.

Ranking is IDF-weighted, not a raw token overlap. Vietnamese is written in
syllables, and the common ones ("toi", "la", "co", "khong", "cua") appear in
almost every question and almost every article, so counting shared tokens
ranks on filler: "Tôi có nên chuyển tiền không?" scores against whichever
article happens to be wordiest rather than the one about transfers.

Meaning lives mostly in pairs — "chuyen tien", "ma xac thuc", "viec nhe luong
cao" — so adjacent syllable pairs are indexed next to single syllables and
weighted higher, because a matching pair is far more specific than a syllable
two articles happen to share.
"""

import json
import math
from pathlib import Path

from app.services.normalize import fold

ARTICLES = json.loads(
    (Path(__file__).resolve().parents[1] / "data" / "knowledge.json").read_text(
        encoding="utf-8"
    )
)

# Function syllables carry no topic. Folding strips accents, so anything
# ambiguous once unaccented is deliberately left out: "ma" is both "mà" and
# "mã" (the code in "mã xác thực"), and dropping it would blind the index to
# the single most important topic here.
STOPWORDS = frozenset(
    """
    toi la co khong cua va duoc cho mot nhung nay do khi neu thi de voi cac
    nguoi bi da se dang rat cung nen phai hay hoac trong ngoai tren duoi tu
    den ve o ra vao len xuong gi sao ai nao ban minh em anh chi no ho ta
    chung moi con nua cai ma_khong thi_la boi vi nhu nhung_gi hon kem
    """.split()
)

# A matching pair is worth more than a matching syllable: "chuyen tien" is a
# topic, "tien" on its own is in half the corpus.
BIGRAM_WEIGHT = 2.0
# Below this, the best article shares only filler with the question. Returning
# it anyway would put a citation under an answer it does not support.
MIN_SCORE = 6.0


def _terms(text: str) -> set[str]:
    tokens = [t for t in fold(text).split() if t and not t.isdigit()]
    unigrams = {t for t in tokens if len(t) > 1 and t not in STOPWORDS}
    pairs = {
        f"{a} {b}"
        for a, b in zip(tokens, tokens[1:])
        if not (a in STOPWORDS and b in STOPWORDS)
    }
    return unigrams | pairs


# Tags are a curated topic label, the title is the editor's one-line summary,
# and the excerpt is prose that mentions neighbouring topics in passing. An
# article about phishing links says "tin nhắn" as scenery; the one tagged
# "đường dẫn" is about them. Weighting the fields keeps scenery from winning.
FIELD_WEIGHTS = (("tags", 2.5), ("title", 2.0), ("excerpt", 1.0))


def _document_terms(article: dict) -> dict[str, float]:
    """Each term mapped to the summed weight of the fields it appears in.

    Summing rather than taking the strongest field is what separates an
    article that is *about* a topic from one that merely mentions it: the
    transfer guide carries "chuyển tiền" in its tag, its title and its text,
    while a bulletin on rental deposits carries it once in passing.
    """
    weighted: dict[str, float] = {}
    for field, weight in FIELD_WEIGHTS:
        value = article.get(field, "")
        text = " ".join(value) if isinstance(value, list) else value
        for term in _terms(text):
            weighted[term] = weighted.get(term, 0.0) + weight
    return weighted


_DOC_TERMS = [(article, _document_terms(article)) for article in ARTICLES]

_IDF: dict[str, float] = {}
for _, _terms_in_doc in _DOC_TERMS:
    for _term in _terms_in_doc:
        _IDF[_term] = _IDF.get(_term, 0.0) + 1.0
for _term, _df in list(_IDF.items()):
    # Smoothed, so a term in every article still scores above zero rather than
    # dropping out of the index entirely.
    _IDF[_term] = math.log((len(_DOC_TERMS) + 1) / (_df + 1)) + 1.0


def retrieve(query: str, limit: int = 3):
    asked = _terms(query or "")
    if not asked:
        return []
    ranked = []
    for article, terms in _DOC_TERMS:
        matched = asked & terms.keys()
        if not matched:
            continue
        # Folding away accents makes unrelated syllables collide: "quá" in a
        # question meets "quà" in "quà tặng". One such hit is not a topic, so
        # an article has to share either a pair or two separate syllables
        # before it is allowed to be cited.
        if not any(" " in term for term in matched) and len(matched) < 2:
            continue
        score = sum(
            _IDF.get(term, 1.0)
            * terms[term]
            * (BIGRAM_WEIGHT if " " in term else 1.0)
            for term in matched
        )
        if score >= MIN_SCORE:
            ranked.append((score, article["id"], article))
    # Tie-break on id so the same question always cites the same articles.
    ranked.sort(key=lambda row: (-row[0], row[1]))
    return [article for _, _, article in ranked[:limit]]
