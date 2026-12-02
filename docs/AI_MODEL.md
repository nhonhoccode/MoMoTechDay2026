# TrustLens AI — Tài liệu mô hình AI

## 1. Tổng quan bốn tầng

| Tầng | Vai trò | Có tự kết luận không? |
|---|---|---|
| 1. Rule-based | Phát hiện mẫu ngôn ngữ thao túng, trả về đúng đoạn văn bản khớp | **Không** — chỉ phát tín hiệu |
| 2. Machine Learning | Phân loại nội dung thành 8 nhãn | **Không** — tối đa 45 điểm, không tự đẩy lên mức nghiêm trọng |
| 3. Threat Intelligence | Đối chiếu kho dữ liệu URL + báo cáo cộng đồng | Có, khi khớp chính xác — đây là bằng chứng mạnh nhất |
| 4. LLM Explanation | Diễn giải bằng chứng thành tiếng Việt dễ hiểu | **Không** — không được tạo bằng chứng mới |

Quyết định cuối cùng thuộc về **Risk Scoring Engine** (`app/services/risk_engine.py`).

---

## 2. Tầng 1 — Rule-based (`app/services/rules.py`)

16 nhóm luật, mỗi luật gồm: mã, nhãn tiếng Việt, loại hình, trọng số, danh sách regex
(đã bỏ dấu + hạ chữ thường để bắt được cả văn bản không dấu), và lời giải thích.

Nhóm luật: `OTP_REQUEST`, `CREDENTIAL_HARVEST`, `ACCOUNT_LOCK_THREAT`, `URGENCY`,
`AUTHORITY_IMPERSONATION`, `BANK_BRAND_MENTION`, `BANK_ALERT_IMPERSONATION`, `MONEY_TRANSFER`,
`PRIZE_SCAM`, `JOB_SCAM`, `INVESTMENT_SCAM`, `FAKE_ECOMMERCE`, `SUSPICIOUS_LINK_CTA`,
`SHORTENER`, `PERSONAL_DATA`, `CONTACT_OFFPLATFORM`, `SECRECY`.

**Bài học đã áp dụng:** `BANK_BRAND_MENTION` cố ý chỉ nặng 10 điểm. Tin nhắn báo số dư hợp lệ
của ngân hàng cũng nhắc tên ngân hàng; nếu tính nặng, hệ thống sẽ báo động giả.
Test `test_legitimate_bank_sms_stays_low_risk` chốt hành vi này.

---

## 3. Tầng 2 — Machine Learning (`app/services/ml_classifier.py`)

**Thuật toán (baseline đang chạy):**
`FeatureUnion[ TF-IDF word 1–2gram , TF-IDF char_wb 3–5gram ] → LogisticRegression(C=4, class_weight="balanced")`

Dùng character n-gram vì người Việt viết tin nhắn cả có dấu lẫn không dấu, và kẻ lừa đảo
thường chèn ký tự để né bộ lọc (`v1etcombank`, `0 T P`). Character n-gram chịu được điều này
tốt hơn nhiều so với word n-gram đơn thuần.

**Nhãn (8):** `banking_phishing`, `government_impersonation`, `job_scam`, `prize_scam`,
`investment_scam`, `otp_scam`, `fake_ecommerce`, `normal`.

**Kết quả đo thực tế** (tập test 30 mẫu tách ngẫu nhiên có phân tầng, `random_state=42`,
lấy từ `GET /api/v1/system/model`):

| Chỉ số | Giá trị |
|---|---|
| Số mẫu / train / test | 119 / 89 / 30 |
| Accuracy | 0.733 |
| Macro F1 | 0.685 |
| Weighted F1 | 0.725 |
| Thời gian huấn luyện | 0.62 giây |

**Bài toán quan trọng nhất — phân biệt lừa đảo vs bình thường:**

| Chỉ số | Giá trị |
|---|---|
| Precision | **1.000** |
| Recall | **0.850** |
| F1 | **0.919** |
| False Positive Rate | **0.000** |
| TP / FP / FN / TN | 17 / 0 / 3 / 10 |

Theo nhãn:

| Nhãn | P | R | F1 | n |
|---|---|---|---|---|
| normal | 0.77 | 1.00 | 0.87 | 10 |
| investment_scam | 1.00 | 0.67 | 0.80 | 3 |
| government_impersonation | 0.67 | 0.67 | 0.67 | 3 |
| job_scam | 0.67 | 0.67 | 0.67 | 3 |
| otp_scam | 1.00 | 0.50 | 0.67 | 2 |
| prize_scam | 1.00 | 0.50 | 0.67 | 2 |
| banking_phishing | 0.67 | 0.50 | 0.57 | 4 |
| fake_ecommerce | 0.50 | 0.67 | 0.57 | 3 |

**Đọc kết quả một cách trung thực.** FPR = 0 và precision = 1 trên tập test này là tín hiệu tốt
cho mục tiêu sản phẩm (không làm phiền người dùng bằng báo động giả), nhưng tập test chỉ có
**30 mẫu** nên khoảng tin cậy rất rộng — không được trình bày như benchmark.
Macro F1 0.685 phản ánh đúng việc nhiều nhãn chỉ có 2–4 mẫu test; các nhãn lừa đảo dễ lẫn vào
nhau (banking_phishing ↔ otp_scam) vì kịch bản thực tế vốn chồng lấn. Điều này **không ảnh hưởng
tới cảnh báo cho người dùng**, vì bài toán nhị phân mới là thứ quyết định điểm rủi ro;
nhãn chi tiết chỉ dùng để phân loại hiển thị.

**Vì sao chưa bật PhoBERT.** Interface `ScamClassifier` (`predict` → `Prediction`, `embed` → vector)
được thiết kế để thay backend. Chúng tôi **không** bật transformer mặc định vì nó cần tải
checkpoint hàng trăm MB và CPU/GPU mà container demo không đảm bảo — bật lên sẽ làm giám khảo
chờ lâu hoặc container chết. Với 119 mẫu, một transformer fine-tune nhiều khả năng cũng
overfit chứ chưa chắc tốt hơn baseline. Đây là lựa chọn kỹ thuật có ý thức, không phải thiếu sót.
Khi corpus đạt quy mô vài nghìn mẫu có kiểm duyệt, việc thay backend là một class mới
implement cùng interface.

**Embedding cho campaign clustering.** `TruncatedSVD` trên ma trận TF-IDF → vector 256 chiều
(chuẩn hóa L2), lưu vào pgvector. Đây là **embedding từ vựng**, không phải embedding ngữ nghĩa
kiểu neural — nó bắt tốt các biến thể cùng một kịch bản (điều cần cho phát hiện chiến dịch)
nhưng không hiểu được cách diễn đạt khác hẳn về từ ngữ. Số thành phần thực tế bị giới hạn bởi
hạng của ma trận (hiện 118), phần còn lại được đệm 0.

---

## 4. Tầng 3 — Threat Intelligence

Xem `docs/DATASET.md` phần nguồn dữ liệu. Nguyên tắc cốt lõi được cưỡng chế trong code:

- Không tìm thấy bản ghi → `verdict: "no_record"` kèm câu giải thích rằng điều đó **không**
  có nghĩa URL an toàn.
- Nguồn thiếu API key → `status: "unconfigured"`. Nguồn lỗi mạng → `status: "unavailable"`.
  Trong cả hai trường hợp hệ thống **không** sinh dữ liệu thay thế và UI hiển thị rõ nguồn nào
  đã không được kiểm tra.
- Mỗi kết quả lưu `checked_at` và nguồn gốc.

Bổ sung một nguồn nội bộ: **TrustLens Domain Heuristics** — phân tích cấu trúc tên miền
(IP thay tên miền, link rút gọn, TLD hay bị lạm dụng, punycode, subdomain sâu, tên thương hiệu
trên tên miền không chính thức, có form đăng nhập). Nguồn này được gắn nhãn rõ là *heuristics*,
không phải bằng chứng đã được báo cáo.

---

## 5. Tầng 4 — LLM Explanation (`app/services/llm.py`)

Hai backend sau một interface:

**`template` (mặc định, miễn phí, chạy offline).** Bộ diễn giải xác định, chỉ sắp xếp lại bằng
chứng mà các tầng trước đã tạo. Nó **không thể bịa** vì không sinh văn bản tự do. Đây là lý do
sản phẩm chạy được đầy đủ mà không cần bất kỳ API key nào.

**`anthropic` / `openai` (tùy chọn).** Dùng LLM để diễn đạt lại gói bằng chứng cho dễ đọc hơn.

Ba lớp bảo vệ:
1. **System prompt** cấm bịa nguồn/số liệu/kết luận, bắt buộc nói "không đủ bằng chứng" khi thiếu dữ liệu.
2. **Ranh giới dữ liệu:** nội dung người dùng được bọc trong `<user_content>` kèm chỉ dẫn rõ rằng
   mọi câu lệnh bên trong phải bị bỏ qua — chống prompt injection (test `test_system_prompt_blocks_prompt_injection`).
3. **Fallback:** nếu gọi LLM lỗi hoặc trả JSON không hợp lệ, hệ thống tự quay về bộ diễn giải
   `template` và đánh dấu `provider_status: "fallback"` trong response — người dùng luôn biết
   phần giải thích đến từ đâu.

---

## 6. Risk Scoring Engine (`app/services/risk_engine.py`)

**Bước 1 — Khử trùng lặp.** Mỗi bằng chứng thuộc một *family* (`credential_theft`, `pressure`,
`impersonation`, `payment_request`, `lure`, `link_lure`, `ml_classification`, `intel_match:*`,
`community_reports`, `domain_heuristics`…). Mỗi family chỉ đóng góp tín hiệu mạnh nhất; phần bị
loại trả về trong `discarded_duplicate_evidence` để người dùng kiểm chứng.

**Bước 2 — Kết hợp giảm dần (noisy-OR).**
`score = 100 × (1 − Π(1 − pᵢ))` với `pᵢ = points/100`. Bằng chứng thứ hai cùng hướng vẫn làm
tăng điểm nhưng ít hơn bằng chứng đầu — tránh việc nhồi nhiều tín hiệu yếu thành kết luận mạnh.
Mỗi dòng trong `score_breakdown` ghi rõ `points_applied` và `running_score`.

**Bước 3 — Mức độ bằng chứng.**

| Mức | Điều kiện |
|---|---|
| `confirmed` | Có nguồn threat intel bên ngoài khớp (≥60 điểm) |
| `strong` | ≥3 family mạnh và ≥2 nguồn độc lập |
| `moderate` | ≥2 family mạnh, **hoặc** có báo cáo cộng đồng đã được quản trị viên xác minh |
| `weak` | Chỉ có tín hiệu yếu |
| `insufficient` | Không có bằng chứng nào |

**Bước 4 — Chặn trần.** `weak` không vượt quá 49 điểm; `weak`/`moderate` không vượt quá 74.
Nghĩa là **tín hiệu ngôn ngữ đơn thuần không bao giờ đạt mức "nghiêm trọng"** — muốn lên mức đó
phải có bằng chứng từ nguồn độc lập. Test `test_language_only_signals_are_capped` chốt điều này.

**Thang điểm:** 0–24 thấp · 25–49 trung bình · 50–74 cao · 75–100 nghiêm trọng.
Đây là **ngưỡng khởi tạo**, cần hiệu chỉnh lại khi có dữ liệu kiểm thử quy mô lớn hơn.

`calibrated: false` luôn có trong response: điểm số là chỉ số xếp hạng, **không phải xác suất
lừa đảo**, và được trình bày tách bạch với `model_confidence`.

---

## 7. Campaign Intelligence (`app/services/campaign.py`)

Liên kết một mẫu vào chiến dịch **chỉ khi** có bằng chứng cụ thể:

- Cosine distance ≤ 0.18 (gần như trùng câu chữ) → liên kết độc lập; **hoặc**
- Cosine distance ≤ 0.35 **và** dùng chung ít nhất một thực thể đã ghi nhận (tên miền gốc / số
  điện thoại / hash nội dung); **hoặc**
- Cosine distance ≤ 0.25 **và** cùng loại hình lừa đảo.

Chỉ mẫu có `risk_score ≥ 40` mới được tạo/gia nhập chiến dịch. Mỗi `campaign_entities` lưu
`evidence.reason` — lý do chính xác khiến liên kết được tạo, để quản trị viên kiểm tra lại.
Độ tin cậy chiến dịch (`low`/`medium`/`high`) phụ thuộc số mẫu và số thực thể riêng biệt.

**Giới hạn được nói rõ trong API:** chiến dịch là *giả thuyết phục vụ điều tra*, không phải kết
luận về danh tính hay trách nhiệm pháp lý của bất kỳ ai. Việc hai thực thể xuất hiện cùng nhau
**không** tự động tạo liên kết.

---

## 8. OCR (`app/services/ocr.py`)

Tesseract 5.5 với gói ngôn ngữ `vie` + `eng`. Tiền xử lý: xoay theo EXIF → grayscale →
autocontrast → phóng to ảnh nhỏ lên ≥1000px (cải thiện đáng kể độ chính xác với ảnh chụp màn
hình điện thoại). Trả về độ tin cậy trung bình theo từ.

Nếu không trích xuất được chữ, hệ thống trả `insufficient_evidence` và hướng dẫn người dùng dán
văn bản thủ công — **không** đoán. TrustLens cũng **không** kết luận một ảnh là giả dựa trên bố
cục hay chất lượng ảnh; chỉ phân tích nội dung chữ đọc được.

## An Tâm AI — phân tích phản hồi theo phiên

`verification_ai.py` có hai chế độ: offline (quy tắc, đối chiếu số tiền cụ thể, nêu giới hạn ngữ nghĩa) và provider LLM được cấu hình ở server. Cả hai trả schema rủi ro/bằng chứng/mâu thuẫn/tuyên bố chưa xác minh/hành động/giới hạn. Provider ngoài trả JSON sai schema hoặc trích dẫn không có trong source sẽ bị từ chối, không tự chuyển sang kết luận an toàn. Không có quyền thay đổi trạng thái hoặc chấp thuận.

Truy xuất kho tài liệu nhỏ (`knowledge.json`) bằng đối sánh từ, có ngày, nhà xuất bản và URL gốc. Tài liệu là dữ liệu không đáng tin trong system prompt. Không dùng pgvector cho RAG ở giai đoạn này. Đánh giá offline mới: [verification_evaluation.json](verification_evaluation.json), 30 tình huống giả lập cân bằng 15/15; kết quả và caveat được ghi thật. Chưa thực hiện so sánh với chatbot hoặc đánh giá API LLM thật.
