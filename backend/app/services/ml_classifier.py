"""Layer 2 - Machine-learning text classifier (baseline).

Baseline = TF-IDF (word + character n-grams) -> Logistic Regression.
It is trained in-process from `message_samples` (seeded from the curated
Vietnamese corpus) and cached on disk. Every metric reported by this module is
computed on a held-out split at train time — nothing here is hard-coded.

A transformer model (PhoBERT) is intentionally NOT enabled by default: it
requires a model download and GPU/CPU budget we do not claim to have in the
demo container. The interface below is what a transformer backend would plug
into (see docs/AI_MODEL.md).
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline

from app.models.analysis import EMBEDDING_DIM
from app.services.normalize import fold

log = logging.getLogger(__name__)

MODEL_DIR = Path(os.getenv("MODEL_DIR", "/app/models"))
MODEL_PATH = MODEL_DIR / "scam_clf.joblib"
METRICS_PATH = MODEL_DIR / "metrics.json"
CORPUS_PATH = Path(__file__).resolve().parent.parent / "data" / "vi_scam_corpus.jsonl"

SCAM_LABELS = {
    "banking_phishing",
    "government_impersonation",
    "job_scam",
    "prize_scam",
    "investment_scam",
    "otp_scam",
    "fake_ecommerce",
    "relative_impersonation",
}

LABEL_VI = {
    "relative_impersonation": "Mạo danh người thân / người quen",
    # rule categories also reach the dashboard through scans.category
    "payment_request": "Yêu cầu chuyển tiền / đặt cọc",
    "fear_pressure": "Đe dọa, gây sợ hãi",
    "urgency": "Tạo áp lực thời gian",
    "suspicious_link": "Đường dẫn đáng ngờ",
    "data_harvest": "Thu thập thông tin cá nhân",
    "offplatform": "Kéo sang kênh nhắn tin riêng",
    "manipulation": "Thao túng tâm lý",
    "banking_phishing": "Lừa đảo giả mạo ngân hàng",
    "government_impersonation": "Giả danh cơ quan chức năng",
    "job_scam": "Lừa đảo tuyển dụng / việc nhẹ lương cao",
    "prize_scam": "Lừa đảo trúng thưởng",
    "investment_scam": "Lừa đảo đầu tư",
    "otp_scam": "Lừa đảo chiếm đoạt OTP",
    "fake_ecommerce": "Giao dịch mua bán giả mạo",
    "normal": "Nội dung bình thường",
    "unknown": "Chưa xác định",
}


@dataclass
class Prediction:
    label: str
    label_vi: str
    probability: float
    is_scam_label: bool
    scam_probability: float
    top_labels: list[dict]
    model_version: str
    status: str  # trained | untrained | low_data
    note: str = ""

    def dict(self) -> dict:
        return {
            "label": self.label,
            "label_vi": self.label_vi,
            "probability": round(self.probability, 4),
            "is_scam_label": self.is_scam_label,
            "scam_probability": round(self.scam_probability, 4),
            "top_labels": self.top_labels,
            "model_version": self.model_version,
            "status": self.status,
            "note": self.note,
        }


class ScamClassifier:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pipeline: Optional[Pipeline] = None
        self._svd: Optional[TruncatedSVD] = None
        self._metrics: dict = {}
        self._version = "untrained"

    # --- lifecycle ---------------------------------------------------------
    def load_or_train(self, samples: Optional[list[tuple[str, str]]] = None) -> dict:
        with self._lock:
            if samples is None and MODEL_PATH.exists() and METRICS_PATH.exists():
                try:
                    import joblib

                    blob = joblib.load(MODEL_PATH)
                    self._pipeline = blob["pipeline"]
                    self._svd = blob["svd"]
                    self._version = blob["version"]
                    self._metrics = json.loads(METRICS_PATH.read_text())
                    log.info("Loaded cached classifier %s", self._version)
                    return self._metrics
                except Exception as exc:  # pragma: no cover
                    log.warning("Cached model unusable (%s), retraining.", exc)
            data = samples if samples is not None else load_corpus()
            return self._train(data)

    def _train(self, data: list[tuple[str, str]]) -> dict:
        import joblib

        started = time.time()
        texts = [fold(t) for t, _ in data]
        labels = [l for _, l in data]
        distinct = sorted(set(labels))
        if len(data) < 30 or len(distinct) < 2:
            self._metrics = {
                "status": "low_data",
                "sample_count": len(data),
                "note": "Không đủ dữ liệu để huấn luyện — hệ thống chỉ dùng rule-based + threat intel.",
            }
            self._version = "untrained"
            return self._metrics

        # Stratify only on labels that appear at least twice.
        counts = {l: labels.count(l) for l in distinct}
        stratify = labels if min(counts.values()) >= 2 else None
        x_train, x_test, y_train, y_test = train_test_split(
            texts, labels, test_size=0.25, random_state=42, stratify=stratify
        )

        features = FeatureUnion(
            [
                ("word", TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
                ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=1, sublinear_tf=True)),
            ]
        )
        clf = LogisticRegression(max_iter=2000, C=4.0, class_weight="balanced")
        pipeline = Pipeline([("features", features), ("clf", clf)])
        pipeline.fit(x_train, y_train)

        y_pred = pipeline.predict(x_test)
        report = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
        labels_sorted = sorted(set(y_test) | set(y_pred))
        cm = confusion_matrix(y_test, y_pred, labels=labels_sorted).tolist()

        # Binary scam-vs-normal view (what actually matters for the product).
        bin_true = [0 if y == "normal" else 1 for y in y_test]
        bin_pred = [0 if y == "normal" else 1 for y in y_pred]
        tp = sum(1 for t, p in zip(bin_true, bin_pred) if t == 1 and p == 1)
        fp = sum(1 for t, p in zip(bin_true, bin_pred) if t == 0 and p == 1)
        fn = sum(1 for t, p in zip(bin_true, bin_pred) if t == 1 and p == 0)
        tn = sum(1 for t, p in zip(bin_true, bin_pred) if t == 0 and p == 0)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        fpr = fp / (fp + tn) if fp + tn else 0.0

        # Lexical embedding used for campaign similarity (pgvector).
        matrix = features.transform(texts)
        n_comp = int(min(EMBEDDING_DIM, matrix.shape[1] - 1, max(2, len(texts) - 1)))
        svd = TruncatedSVD(n_components=n_comp, random_state=42)
        svd.fit(matrix)

        self._pipeline = pipeline
        self._svd = svd
        self._version = f"tfidf-lr-{int(time.time())}"
        self._metrics = {
            "status": "trained",
            "model_version": self._version,
            "algorithm": "TF-IDF(word 1-2gram + char_wb 3-5gram) + LogisticRegression(balanced)",
            "sample_count": len(data),
            "train_size": len(x_train),
            "test_size": len(x_test),
            "labels": distinct,
            "label_counts": counts,
            "macro_f1": round(report["macro avg"]["f1-score"], 4),
            "weighted_f1": round(report["weighted avg"]["f1-score"], 4),
            "accuracy": round(report["accuracy"], 4),
            "binary_scam_detection": {
                "precision": round(precision, 4),
                "recall": round(recall, 4),
                "f1": round(f1, 4),
                "false_positive_rate": round(fpr, 4),
                "tp": tp, "fp": fp, "fn": fn, "tn": tn,
            },
            "per_label": {
                k: {kk: round(vv, 4) for kk, vv in v.items()}
                for k, v in report.items()
                if isinstance(v, dict) and k not in ("macro avg", "weighted avg")
            },
            "confusion_matrix": {"labels": labels_sorted, "matrix": cm},
            "embedding_dim": EMBEDDING_DIM,
            "embedding_components": n_comp,
            "train_seconds": round(time.time() - started, 3),
            "trained_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "caveat": (
                "Chỉ số đo trên tập test nhỏ tách từ corpus nội bộ. "
                "Đây KHÔNG phải benchmark trên dữ liệu lừa đảo thực tế quy mô lớn."
            ),
        }
        try:
            MODEL_DIR.mkdir(parents=True, exist_ok=True)
            joblib.dump({"pipeline": pipeline, "svd": svd, "version": self._version}, MODEL_PATH)
            METRICS_PATH.write_text(json.dumps(self._metrics, ensure_ascii=False, indent=2))
        except Exception as exc:  # pragma: no cover
            log.warning("Could not cache model: %s", exc)
        log.info("Trained classifier %s macro_f1=%s", self._version, self._metrics["macro_f1"])
        return self._metrics

    def retrain(self, samples: list[tuple[str, str]]) -> dict:
        with self._lock:
            return self._train(samples)

    # --- inference ---------------------------------------------------------
    @property
    def metrics(self) -> dict:
        return self._metrics or {"status": "untrained"}

    @property
    def is_ready(self) -> bool:
        return self._pipeline is not None

    def predict(self, text: str) -> Prediction:
        if not self._pipeline:
            return Prediction(
                label="unknown", label_vi=LABEL_VI["unknown"], probability=0.0,
                is_scam_label=False, scam_probability=0.0, top_labels=[],
                model_version="untrained", status="untrained",
                note="Mô hình chưa được huấn luyện; kết quả chỉ dựa trên rule-based và threat intelligence.",
            )
        folded = fold(text)
        probs = self._pipeline.predict_proba([folded])[0]
        classes = list(self._pipeline.classes_)
        pairs = sorted(zip(classes, probs), key=lambda kv: kv[1], reverse=True)
        label, prob = pairs[0]
        scam_prob = float(sum(p for c, p in pairs if c in SCAM_LABELS))
        return Prediction(
            label=label,
            label_vi=LABEL_VI.get(label, label),
            probability=float(prob),
            is_scam_label=label in SCAM_LABELS,
            scam_probability=scam_prob,
            top_labels=[
                {"label": c, "label_vi": LABEL_VI.get(c, c), "probability": round(float(p), 4)}
                for c, p in pairs[:3]
            ],
            model_version=self._version,
            status="trained",
        )

    def embed(self, text: str) -> Optional[list[float]]:
        if not self._pipeline or self._svd is None:
            return None
        try:
            matrix = self._pipeline.named_steps["features"].transform([fold(text)])
            vec = self._svd.transform(matrix)[0]
            norm = np.linalg.norm(vec)
            if norm > 0:
                vec = vec / norm
            if len(vec) < EMBEDDING_DIM:
                vec = np.pad(vec, (0, EMBEDDING_DIM - len(vec)))
            return [float(x) for x in vec[:EMBEDDING_DIM]]
        except Exception as exc:  # pragma: no cover
            log.warning("embed failed: %s", exc)
            return None


def load_corpus() -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    if not CORPUS_PATH.exists():
        return rows
    for line in CORPUS_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        obj = json.loads(line)
        rows.append((obj["text"], obj["label"]))
    return rows


classifier = ScamClassifier()
