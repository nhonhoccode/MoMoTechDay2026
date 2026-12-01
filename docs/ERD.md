# TrustLens AI — Database ERD

PostgreSQL 16 + pgvector. Mọi bảng dùng UUID làm khóa chính, có `created_at` / `updated_at`;
các bảng dữ liệu nghiệp vụ có `deleted_at` (soft delete).

```mermaid
erDiagram
    users ||--o{ phone_reports : "reporter_id"
    users ||--o{ user_reports : "reporter_id"
    users ||--o{ scan_history : "user_id"
    users ||--o{ audit_logs : "actor_id"

    phone_intelligence ||--o{ phone_reports : "phone_id"
    phone_reports ||--o| phone_reports : "is_duplicate_of"

    scan_history ||--|| ai_analysis : "scan_id"
    scan_history ||--o{ image_analysis : "scan_id"
    scam_campaigns ||--o{ campaign_entities : "campaign_id"
    scam_campaigns ||--o{ ai_analysis : "campaign_id"
    scan_history ||--o{ campaign_entities : "linked_scan_id"

    users {
        uuid id PK
        string email UK
        string display_name
        string password_hash
        string role "user|analyst|admin"
        bool is_active
        bool is_demo
        timestamptz deleted_at
    }

    threat_sources {
        uuid id PK
        string slug UK
        string name
        string kind "url|phone|mixed"
        string status "available|unconfigured|unavailable|error"
        text status_detail
        bool requires_api_key
        text license_note
        timestamptz last_sync_at
        int record_count
    }

    url_intelligence {
        uuid id PK
        text url
        string url_sha256 "idx"
        string host "idx"
        string registered_domain "idx"
        string source_slug "idx, UQ(url_sha256,source_slug)"
        string verdict "phishing|malware|suspicious|clean|unknown"
        string threat_type
        int confidence
        jsonb evidence
        timestamptz first_seen
        timestamptz last_seen
        bool is_demo
    }

    phone_intelligence {
        uuid id PK
        string phone_hmac UK "HMAC-SHA256 có khóa, KHÔNG lưu số thật"
        string masked_number "+8490***4567"
        string country_code
        string carrier_hint
        string line_type
        int report_count
        int verified_report_count
        int distinct_reporters
        string status "unreported→verified_threat"
        int community_confidence
        timestamptz first_reported_at
        timestamptz last_reported_at
        bool is_demo
    }

    phone_reports {
        uuid id PK
        uuid phone_id FK
        uuid reporter_id FK "nullable"
        string reporter_fingerprint "hash IP+UA"
        string scam_category
        text description
        string description_sha256 "phát hiện trùng lặp"
        string status
        text moderation_note
        uuid moderated_by FK
        uuid is_duplicate_of FK
        int trust_weight
        bool is_demo
    }

    message_samples {
        uuid id PK
        text content
        string content_sha256 "idx"
        string label
        string language
        string source "curated_synthetic|public_dataset|community_report"
        string source_licence
        bool verified
        int confidence
        string split "train|test"
    }

    scan_history {
        uuid id PK
        uuid user_id FK "nullable"
        string session_fingerprint
        string scan_type "message|url|phone|image"
        string input_preview
        string input_sha256
        int risk_score
        string risk_level
        string category
        int evidence_count
        int duration_ms
    }

    ai_analysis {
        uuid id PK
        uuid scan_id FK
        string scan_type
        text normalized_input
        jsonb rule_signals
        jsonb ml_result
        jsonb intel_results
        jsonb score_breakdown
        int risk_score
        string risk_level
        float model_confidence
        string evidence_sufficiency
        string llm_provider
        jsonb llm_explanation
        vector embedding "256 chiều, pgvector"
        uuid campaign_id FK
    }

    image_analysis {
        uuid id PK
        uuid scan_id FK
        string file_name
        string mime_type
        int file_size
        string file_sha256
        string ocr_engine
        string ocr_language
        text ocr_text
        float ocr_confidence
        jsonb extracted_urls
        jsonb extracted_phones
        string ocr_status
        timestamptz retained_until
    }

    user_reports {
        uuid id PK
        uuid reporter_id FK "nullable"
        string reporter_fingerprint
        string entity_type "message|url|phone|other"
        text entity_value
        string entity_hash "idx"
        string scam_category
        text description
        string status
        text moderation_note
        uuid moderated_by FK
        int duplicate_count
        bool is_public "chỉ hiện công khai khi true"
        bool is_demo
    }

    scam_campaigns {
        uuid id PK
        string code UK "CMP-0001"
        string name
        string scam_category
        text summary
        vector centroid "256 chiều"
        int member_count
        string confidence_level "low|medium|high"
        jsonb evidence
        timestamptz first_seen
        timestamptz last_seen
        bool is_demo
    }

    campaign_entities {
        uuid id PK
        uuid campaign_id FK
        string entity_type "message|url|phone|domain"
        text entity_value
        string entity_hash "UQ(campaign_id,entity_type,entity_hash)"
        string display_value
        int similarity
        jsonb evidence "lý do liên kết"
        uuid linked_scan_id FK
    }

    audit_logs {
        uuid id PK
        uuid actor_id FK "nullable"
        string actor_role
        string action "idx"
        string entity_type
        string entity_id
        string ip_hash "không lưu IP thô"
        jsonb detail
    }
```

## Ghi chú thiết kế

**Quyền riêng tư số điện thoại.** `phone_intelligence` không có cột chứa số thật.
Tra cứu dùng `phone_hmac = HMAC-SHA256(PHONE_HMAC_KEY, E164)`; hiển thị dùng `masked_number`.
Đổi `PHONE_HMAC_KEY` sẽ làm mọi bản ghi cũ không tra cứu được nữa — đây là hành vi cố ý
(tương đương thu hồi khả năng đối chiếu).

**Data retention.** `image_analysis.retained_until` dành cho job dọn dẹp ảnh/OCR.
Soft delete (`deleted_at`) được mọi query đọc tôn trọng, nên yêu cầu xóa dữ liệu
có thể xử lý mà không phá vỡ khóa ngoại.

**Dữ liệu DEMO.** Mọi bản ghi do `app/seeds/seed.py` tạo để minh họa đều có `is_demo = true`
và được API trả về kèm cờ này; UI hiển thị nhãn `DEMO`. Xóa bằng:
`docker compose exec backend python -m app.seeds.seed --purge-demo`.

**Chỉ mục quan trọng.**
`url_intelligence(url_sha256, source_slug)` UNIQUE — upsert feed không tạo bản ghi trùng;
`url_intelligence(registered_domain, verdict)` — tra cứu theo tên miền gốc;
`scan_history(created_at, scan_type)` — truy vấn dashboard;
`ai_analysis.embedding` — truy vấn cosine `<=>` của pgvector.
