import json
from pathlib import Path
from app.services.normalize import fold

ARTICLES = json.loads(
    (Path(__file__).resolve().parents[1] / "data" / "knowledge.json").read_text()
)


def retrieve(query: str, limit: int = 3):
    tokens = set(fold(query).split())
    ranked = []
    for article in ARTICLES:
        score = len(
            tokens
            & set(
                fold(
                    article["title"]
                    + " "
                    + article["excerpt"]
                    + " "
                    + " ".join(article["tags"])
                ).split()
            )
        )
        if score:
            ranked.append((score, article))
    return [a for _, a in sorted(ranked, key=lambda row: row[0], reverse=True)[:limit]]
