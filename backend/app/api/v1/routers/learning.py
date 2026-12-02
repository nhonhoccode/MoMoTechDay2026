import json
from pathlib import Path
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from app.services.normalize import fold

router = APIRouter(tags=["knowledge"])
ARTICLES = json.loads(
    (Path(__file__).resolve().parents[3] / "data" / "knowledge.json").read_text()
)
QUIZ = [
    {
        "id": "identity",
        "question": "Người nhận mở link và trả lời đúng câu hỏi. Bạn có thể kết luận gì?",
        "options": [
            "Danh tính đã được xác minh",
            "Chỉ biết có người trả lời; cần xác nhận qua kênh đã biết",
            "Có thể chuyển tiền ngay",
        ],
        "answer": 1,
        "explanation": "Quyền mở link và câu trả lời đúng chưa chứng minh danh tính thật.",
        "category": "government_impersonation",
    },
    {
        "id": "otp",
        "question": "Người tự xưng nhân viên ngân hàng yêu cầu đọc mã OTP để nhận hoàn tiền. Bạn làm gì?",
        "options": [
            "Đọc mã để xử lý nhanh",
            "Gửi ảnh chụp màn hình",
            "Dừng và gọi lại tổng đài chính thức",
        ],
        "answer": 2,
        "explanation": "Giữ riêng OTP; tự tìm và liên hệ kênh chính thức.",
        "category": "otp_scam",
    },
    {
        "id": "job",
        "question": "Việc làm yêu cầu nạp 300.000đ để mở nhiệm vụ và hứa trả 700.000đ/ngày. Bước tiếp theo?",
        "options": [
            "Nạp thử một khoản nhỏ",
            "Xác minh nhà tuyển dụng và điều kiện công việc, chưa chuyển tiền",
            "Rủ thêm người tham gia",
        ],
        "answer": 1,
        "explanation": "Đặt cọc để mở nhiệm vụ và hứa thu nhập cao là tín hiệu cần xác minh.",
        "category": "job_scam",
    },
    {
        "id": "expiry",
        "question": "Phiên xác minh hết hạn. Cách xử lý đúng là gì?",
        "options": [
            "Tạo phiên mới với thông tin hiện tại",
            "Dùng lại kết quả cũ cho số tiền mới",
            "Nhờ người nhận tự duyệt",
        ],
        "answer": 0,
        "explanation": "Phiên hết hạn hoặc thay đổi giao dịch cần xác minh bằng phiên mới.",
        "category": "unknown",
    },
    {
        "id": "normal",
        "question": "Người thân gọi từ số đã lưu, xác nhận mục đích và số tiền qua kênh độc lập. AI không có dấu hiệu rõ. Bạn nên làm gì?",
        "options": [
            "Coi AI bảo đảm giao dịch an toàn",
            "Tự xem xét thông tin và quyết định, vẫn giữ riêng thông tin bảo mật",
            "Cung cấp mật khẩu để xác nhận thêm",
        ],
        "answer": 1,
        "explanation": "Con người quyết định cuối; công cụ không bảo đảm giao dịch an toàn.",
        "category": "normal",
    },
]


@router.get("/knowledge")
def knowledge(q: str = Query(default="", max_length=2000)):
    tokens = set(fold(q).split())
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
        if not tokens or score:
            ranked.append((score, article))
    ranked.sort(key=lambda row: row[0], reverse=True)
    return {
        "items": [a for _, a in ranked[:3]],
        "note": "Truy xuất kho nội bộ và bản tóm tắt cảnh báo công khai đã biên tập; mỗi mục có ngày và nguồn, không tra cứu trực tiếp tại thời điểm quét."
        if ranked
        else "Không tìm thấy nội dung phù hợp trong kho kiến thức.",
    }


@router.get("/academy")
def academy(category: str = Query(default="", max_length=48)):
    quiz = sorted(QUIZ, key=lambda row: row["category"] != category)
    return {
        "lessons": ARTICLES,
        "quiz": [
            {k: v for k, v in row.items() if k not in ("answer", "explanation")}
            for row in quiz
        ],
        "note": "Tình huống giả lập để học; gợi ý theo loại hình bạn tự chọn.",
    }


class QuizSubmission(BaseModel):
    answers: dict[str, int] = Field(max_length=10)


@router.post("/academy/grade")
def grade(p: QuizSubmission):
    rows = [
        {
            "id": row["id"],
            "correct": p.answers.get(row["id"]) == row["answer"],
            "answer": row["answer"],
            "explanation": row["explanation"],
        }
        for row in QUIZ
        if row["id"] in p.answers
    ]
    return {
        "score": sum(row["correct"] for row in rows),
        "total": len(rows),
        "results": rows,
    }
