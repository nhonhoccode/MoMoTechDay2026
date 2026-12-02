# TrustLens AI — Kiến trúc hệ thống

## 1. Sơ đồ tổng thể

```mermaid
flowchart TB
    subgraph Client["Người dùng"]
        B["Trình duyệt<br/>Next.js 14 (App Router)"]
    end

    subgraph Edge["Lớp vào"]
        N["Nginx reverse proxy<br/>:8080"]
    end

    subgraph App["Ứng dụng"]
        FE["Frontend container<br/>next dev / next start<br/>:3000"]
        API["Backend FastAPI<br/>uvicorn :8000"]
    end

    subgraph Engine["AI Engine (4 tầng)"]
        L1["Tầng 1 — Rule-based<br/>app/services/rules.py"]
        L2["Tầng 2 — ML Classifier<br/>TF-IDF + LogisticRegression"]
        L3["Tầng 3 — Threat Intelligence<br/>app/integrations/*"]
        L4["Tầng 4 — LLM Explanation<br/>template | anthropic | openai"]
        RS["Risk Scoring Engine<br/>khử trùng lặp + noisy-OR"]
        CAMP["Campaign Intelligence<br/>pgvector cosine + entity overlap"]
    end

    subgraph Data["Dữ liệu"]
        PG[("PostgreSQL 16 + pgvector")]
        RD[("Redis<br/>rate limiting")]
        MV[["Volume: mô hình đã train"]]
    end

    subgraph Ext["Nguồn bên ngoài"]
        OP["OpenPhish feed"]
        UH["URLhaus API<br/>(cần Auth-Key)"]
        PT["PhishTank<br/>(cần App Key)"]
        GSB["Google Safe Browsing<br/>(cần API Key)"]
    end

    B --> N
    N -->|"/"| FE
    N -->|"/api, /docs"| API
    FE -.->|"fetch /api/v1/*"| N

    API --> L1 --> RS
    API --> L2 --> RS
    API --> L3 --> RS
    RS --> L4 --> API
    RS --> CAMP --> PG

    L2 <--> MV
    L3 <--> PG
    API <--> PG
    API <--> RD

    ING["Feed ingestion job<br/>(lifespan + /admin/sources/refresh)"] --> PG
    ING --> OP
    ING --> UH
    ING --> PT
    L3 --> GSB
```

## 2. Luồng xử lý một lượt quét tin nhắn

```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng
    participant N as Nginx
    participant A as FastAPI /scan/message
    participant R as Rule Engine
    participant M as ML Classifier
    participant T as Threat Intel
    participant S as Risk Scoring
    participant L as LLM Explainer
    participant D as PostgreSQL

    U->>N: POST /api/v1/scan/message
    N->>A: proxy
    A->>A: Rate limit (Redis) + validate (Pydantic)
    A->>R: detect_signals(text)
    R-->>A: Signal[] (code, severity, đoạn văn bản khớp)
    A->>M: predict(text)
    M-->>A: nhãn + xác suất + model_version
    A->>A: extract_urls / extract_phones
    A->>T: lookup_local(url) + domain_heuristics + Safe Browsing
    T->>D: SELECT url_intelligence (indexed)
    T-->>A: IntelResult[] (kèm status thật của từng nguồn)
    A->>S: build_contributions + score
    Note over S: Gom theo "family", chỉ lấy tín hiệu mạnh nhất mỗi nhóm<br/>Kết hợp noisy-OR, chặn trần khi bằng chứng yếu
    S-->>A: RiskResult (score, level, sufficiency, breakdown)
    A->>L: explain(evidence bundle)
    Note over L: Nội dung người dùng được bọc trong &lt;user_content&gt;<br/>và xử lý như DỮ LIỆU, không phải mệnh lệnh
    L-->>A: summary, indicators, verification, actions, uncertainty
    A->>D: INSERT scan_history + ai_analysis (+ embedding)
    A->>D: campaign.assign() nếu risk ≥ 40
    A-->>U: JSON đầy đủ bằng chứng
```

## 3. Nguyên tắc kiến trúc

| Nguyên tắc | Hiện thực trong code |
|---|---|
| Không tầng nào tự kết luận | `rules.py` chỉ trả về `Signal`; `risk_engine.score()` mới ra quyết định |
| Không cộng điểm trùng | `RULE_FAMILY` gom tín hiệu vào nhóm; mỗi nhóm chỉ tính tín hiệu mạnh nhất, phần bị loại được trả về trong `discarded_duplicate_evidence` |
| Thiếu dữ liệu ≠ an toàn | `evidence_sufficiency = "insufficient"` và `risk_level = "insufficient_evidence"` |
| Điểm rủi ro ≠ xác suất | `calibrated: false` trong mọi response; `model_confidence` tách riêng |
| LLM không bịa bằng chứng | `llm.py` chỉ nhận evidence bundle; provider mặc định `template` là bộ diễn giải xác định |
| Chống prompt injection | Nội dung người dùng bọc trong `<user_content>`, system prompt cấm thi hành lệnh bên trong |
| Chống SSRF | `url_scanner.resolve_safely()` phân giải DNS trước, chặn private/loopback/link-local/metadata, kiểm tra lại ở mỗi hop chuyển hướng |
| Quyền riêng tư | Số điện thoại chỉ lưu HMAC có khóa (`phone_hmac`) + dạng che; endpoint công khai luôn mask |

## 4. Cấu trúc thư mục

```
momo/
├── docker-compose.yml          # 5 service, code map volume vào container
├── .env.example                # mọi biến môi trường, không hardcode secret
├── nginx/nginx.conf            # một cổng vào duy nhất :8080
├── scripts/init-db.sql         # bật extension pgcrypto + vector
├── backend/
│   ├── Dockerfile              # python 3.11 + tesseract-ocr-vie
│   ├── entrypoint.sh           # chờ DB → alembic upgrade head → uvicorn
│   ├── alembic/versions/       # 0001 extensions, 0002 core schema (13 bảng)
│   └── app/
│       ├── main.py             # FastAPI app + bootstrap nền
│       ├── core/               # config, security, logging, rate_limit
│       ├── db/session.py       # engine + Base + get_db
│       ├── models/             # 13 bảng SQLAlchemy 2.0
│       ├── schemas/            # Pydantic request/response
│       ├── api/v1/routers/     # health, auth, scan, reports, intelligence, campaigns, dashboard, admin
│       ├── services/
│       │   ├── normalize.py    # chuẩn hóa text/url/phone, trích xuất thực thể
│       │   ├── rules.py        # TẦNG 1
│       │   ├── ml_classifier.py# TẦNG 2 (+ embedding cho pgvector)
│       │   ├── url_scanner.py  # SSRF guard + domain heuristics
│       │   ├── phone_service.py# community phone intel (HMAC)
│       │   ├── ocr.py          # Tesseract vie+eng
│       │   ├── risk_engine.py  # bộ tính điểm
│       │   ├── llm.py          # TẦNG 4
│       │   ├── campaign.py     # clustering pgvector
│       │   └── scanner.py      # orchestrator
│       ├── integrations/       # feeds.py (OpenPhish/URLhaus/PhishTank), google_safe_browsing.py
│       ├── seeds/seed.py       # corpus + DEMO DATA (có cờ is_demo)
│       ├── data/vi_scam_corpus.jsonl
│       └── tests/              # 21 test, chạy không cần DB
└── frontend/
    ├── Dockerfile
    ├── app/                    # landing, scanner, dashboard, intelligence, community, admin, login
    ├── components/             # NavBar, RiskGauge, ResultView
    └── lib/                    # api client, format helpers
```

## An Tâm AI — phiên xác minh

```mermaid
flowchart LR
  Sender[Người gửi đăng nhập] --> Draft[Bản nháp giao dịch và câu hỏi]
  Draft --> Publish[Phát hành và khóa dữ liệu]
  Publish --> Invite[Link fragment hoặc QR dùng một lần]
  Invite --> Recipient[Tài khoản được mời hoặc khách]
  Recipient --> Responses[Phản hồi được khóa]
  Responses --> Analysis[Phân tích structured output]
  Analysis --> Review[Người gửi xem căn cứ]
  Review --> Decision[Chấp thuận hoặc từ chối]
  Clock[Đồng hồ PostgreSQL và khóa row] --> Publish
  Clock --> Responses
  Clock --> Decision
```

Ba bảng mới: `verification_sessions`, `verification_invitations`, `verification_events`. Câu hỏi/phản hồi lưu JSON giới hạn số lượng trong bản ghi phiên để khóa nguyên tử cùng trạng thái. Polling thay cho Realtime; không thêm Supabase. AI chạy ngoài khóa, kết quả phải qua kiểm tra lại version/hạn/trạng thái trước khi ghi. Phiên riêng không được đưa vào campaign công khai. Chi tiết: [bàn giao triển khai](AN_TAM_IMPLEMENTATION.md).

## Luồng realtime hiện hành

```mermaid
flowchart LR
    S[Trình duyệt người gửi] <-->|WebSocket / WSS| N[Nginx / TLS proxy]
    R[Trình duyệt người nhận] <-->|WebSocket / WSS| N
    N <--> W[FastAPI room connections]
    W <--> P[(PostgreSQL: sessions + messages)]
    W <-->|Commit invalidations, typing, presence| B[(Redis Pub/Sub)]
    H[HTTP: publish / analyze / decision / cancel] --> P
    P --> C[After commit hook]
    C --> B
```

Phòng chat thay bộ phản hồi một lần ở giao diện và polling 4 giây. Protocol, phục hồi kết nối và kiểm thử: [REALTIME_CHAT.md](REALTIME_CHAT.md).
