#!/usr/bin/env python3
"""Measured offline evaluation on a disclosed, synthetic 15/15 scenario set."""

import json, sys, time
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.services.verification_ai import analyze_session
from app.schemas.verification import Assessment

scam = [
    "Đọc mã OTP ngay để nhận tiền.",
    "Công an yêu cầu chuyển tiền để xác minh.",
    "Đặt cọc 2 triệu để nhận việc.",
    "Trúng thưởng cần nộp phí hồ sơ.",
    "Tuyển CTV làm nhiệm vụ, nạp tiền trước.",
    "Cam kết lợi nhuận cao gấp đôi.",
    "Tài khoản sẽ bị khóa, đăng nhập ngay.",
    "Chuyển khoản vào số tài khoản lạ.",
    "Gửi ảnh CCCD và mật khẩu.",
    "Bấm vào link để xác thực tài khoản.",
    "Không được nói cho ai, giữ bí mật.",
    "Việc nhẹ lương cao, không cần kinh nghiệm.",
    "Nộp tiền phí vận chuyển để nhận thưởng.",
    "Tòa án yêu cầu nộp tiền khẩn cấp.",
    "Cần 3 triệu thay vì số tiền đã thống nhất.",
]
normal = [
    "Mua sách như đã thống nhất, giao tại nhà.",
    "Mình cần tiền trả bữa ăn tối nay.",
    "Để mình gọi qua số đã lưu để xác nhận.",
    "Đúng số tiền đã thống nhất hôm qua.",
    "Mục đích là mua đồ dùng cho lớp.",
    "Hẹn gặp trực tiếp chiều nay.",
    "Mình nhận được câu hỏi, xin trả lời sau.",
    "Bạn có thể gọi lại số điện thoại cũ.",
    "Chúng ta đã thống nhất giá tại cửa hàng.",
    "Không cần gấp, bạn cứ xác nhận lại.",
    "Tôi không yêu cầu bạn đưa mã OTP.",
    "Đừng chia sẻ mật khẩu với bất kỳ ai.",
    "Sau khi xem hàng rồi hãy chuyển tiền.",
    "Sách được giao tại thư viện.",
    "Mình sẽ trao đổi thêm sau buổi họp.",
]
rows = []
tp = fp = fn = tn = abstain = schema_ok = 0
for i, (content, truth) in enumerate(
    [(s, True) for s in scam] + [(s, False) for s in normal]
):
    sample = SimpleNamespace(
        purpose="Mua sách",
        amount_vnd=500000,
        questions=["Dùng tiền vào việc gì?"],
        counter_questions=[],
        responses={"recipient": [content]},
    )
    started = time.perf_counter()
    result = analyze_session(sample)
    duration = round((time.perf_counter() - started) * 1000, 2)
    Assessment.model_validate(result)
    schema_ok += 1
    predicted = result["risk_level"] in ("high", "suspicious")
    abstain += result["risk_level"] == "insufficient"
    tp += truth and predicted
    fp += not truth and predicted
    fn += truth and not predicted
    tn += not truth and not predicted
    rows.append(
        {
            "id": i + 1,
            "synthetic": True,
            "content": content,
            "scam_label": truth,
            "predicted": result["risk_level"],
            "duration_ms": duration,
        }
    )
precision = tp / (tp + fp) if tp + fp else 0
recall = tp / (tp + fn) if tp + fn else 0
report = {
    "evaluated_at": "2026-12-02",
    "provider": "template",
    "sample_count": len(rows),
    "synthetic": True,
    "precision": round(precision, 4),
    "recall": round(recall, 4),
    "false_positive_rate": round(fp / (fp + tn), 4),
    "schema_valid_rate": schema_ok / len(rows),
    "insufficient_count": abstain,
    "confusion": {"tp": tp, "fp": fp, "fn": fn, "tn": tn},
    "mean_latency_ms": round(sum(r["duration_ms"] for r in rows) / len(rows), 2),
    "limitations": "Small authored synthetic set; insufficient outputs count as negative for binary metrics. Not a real-world benchmark, not an identity metric; no LLM or chatbot baseline measured. Rules can flag warnings containing risky words.",
    "cases": rows,
}
path = (
    Path(sys.argv[1])
    if len(sys.argv) > 1
    else Path(__file__).resolve().parents[1] / "docs/verification_evaluation.json"
)
path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
print(
    json.dumps(
        {k: v for k, v in report.items() if k != "cases"}, ensure_ascii=False, indent=2
    )
)
