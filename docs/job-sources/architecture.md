# Unified Job Aggregation Architecture — Cổng job portal realtime

> Mục tiêu: quét **một lần** toàn bộ 20+ nền tảng (xem `catalog.md`), tổng hợp về một mô
> hình chuẩn, giữ deep link gốc, và đẩy lead tới user trong vài giây–vài phút tuỳ tier.

## 1. Nguyên tắc thiết kế

1. **Một mô hình canonical duy nhất** — mọi nguồn map về `RawOpportunityEvent` hiện có;
   hot path không đổi: `normalize → fastScore → dedup → tx → alert` (đã chứng minh P95 < 750ms).
2. **Deep-link contract**: `content.openAction = { kind: 'url', url }` LUÔN trỏ tới bài đăng
   gốc trên nền tảng nguồn. Portal chỉ trung gian hiển thị — không wrap/redirect qua mình,
   không cache nội dung thay thế.
3. **Khai báo thay vì code lặp** — thêm nguồn mới = thêm 1 dòng config JSON, không viết connector mới.
4. **Realtime theo tier** — nguồn có stream/webhook dùng ngay; nguồn poll được chia tầng tần suất.
5. **Không LLM trên hot path** — enrichment chạy sau alert (giữ nguyên kiến trúc đã audit).

## 2. Kiến trúc tổng thể

```
                    ┌──────────────────────────────────────────────┐
                    │        SOURCE REGISTRY (declarative)         │
                    │  sources DB table + JOBBOARDS/RSS/ATS JSON   │
                    │  mỗi source: provider, url, tier, basis      │
                    └───────────────┬──────────────────────────────┘
                                    │
              ┌─────────────────────┼─────────────────────────┐
              ▼                     ▼                         ▼
   ┌────────────────┐    ┌──────────────────┐    ┌─────────────────────┐
   │ TIER S · STREAM│    │ TIER A/B · POLL  │    │ TIER C · RSS        │
   │ X, Bluesky,    │    │ JSON APIs + ATS  │    │ WWR, feeds...       │
   │ Mastodon, TG,  │    │ 9 providers      │    │ ETag conditional GET│
   │ Discord        │    │ scheduler chung  │    │                     │
   └───────┬────────┘    └────────┬─────────┘    └──────────┬──────────┘
           │                      │                          │
           └────────────► processOpportunity ◄───────────────┘
                          (normalize → fastScore → dedup → PG tx)
                                    │
                     ┌──────────────┴──────────────┐
                     ▼                             ▼
            Telegram alert (<250ms)        PostgreSQL portal store
                                           opportunities + scores
                                                  │
                                     ┌────────────┼────────────┐
                                     ▼            ▼            ▼
                              Dashboard UI   Search API    Analytics
                              (job portal)   /api/leads    funnel
```

## 3. Phân tầng realtime

| Tier | Độ trễ mục tiêu | Nguồn | Cơ chế |
|------|-----------------|-------|--------|
| **S** | giây | X filtered stream, Bluesky Jetstream, Telegram, Discord, Mastodon SSE | stream/webhook bền vững, reconnect backoff (đã có) |
| **A** | ≤ 5 phút | Remotive, RemoteOK, Jobicy, Himalayas, HN search_by_date | poll nhanh, sort-by-date, checkpoint overlap |
| **B** | ≤ 15 phút | TheMuse, WorkingNomads, SmartRecruiters, ATS boards, RSS | poll chuẩn, ETag/If-Modified-Since |
| **C** | ≤ 60 phút | nguồn lớn ít biến động, key-tier sau khi đăng ký | poll nền |

## 4. Dedup đa nền tảng (chống 1 job xuất hiện 5 nguồn)

1. **Exact**: `sourceEventId = provider:externalId` (đã có).
2. **Canonical company+title key**: `lower(strip(company)) + lower(normalize(title))`
   → phát hiện cùng job đăng nhiều nơi; giữ bản từ nguồn có publishedAt sớm nhất,
   merge danh sách `sourceRefs[]`.
3. **Simhash near-dup** (đã có sẵn v1.2): bắt variant title kiểu "Senior Dev (Remote)" vs "Senior Dev Remote".
4. Kết quả: user không bao giờ thấy trùng lead, nhưng biết job này có trên mấy nền tảng.

## 5. Portal layer (dashboard)

- `/leads` đã là inbox — nâng cấp thành **portal view**: filter band/source/location/remote,
  sort theo score + freshness, nút **OPEN POST** mở deep link gốc (tab mới).
- API server-side đọc thẳng bảng `opportunities` (đã có `dashboard-api.ts`) — không chạm hot path.
- Feedback loop (SAVE / NOT RELEVANT / CONTACTED) đã có — dữ liệu này tinh chỉnh FastScore.

## 6. Vận hành & an toàn

- Checkpoint per-source lưu DB → restart không mất vị trí (G4 MASTER_PLAN).
- Adaptive backoff + state gauge per source (RUNNING/DEGRADED/RATE_LIMITED) — đã có cho jobboards/reddit/ats.
- Attribution: RemoteOK yêu cầu link-back — portal luôn hiển thị tên nguồn + link gốc thoả điều khoản.
- Không scraping bị cấm; chỉ API công khai có terms hoặc RSS chính thức.

## 7. Roadmap triển khai

| Phase | Nội dung | Trạng thái |
|-------|----------|------------|
| P0 | 9 JSON providers + ATS + RSS + social streams | ✅ Hoàn thành |
| P1 | Cross-source canonical dedup key + sourceRefs merge | ✅ Hoàn thành — migration 021/022, E2E verified trên PostgreSQL thật (3 events → 1 lead, 1 alert) |
| P1b | Portal UI: sort/filter/debounce + OPEN POST + source badges | ✅ Hoàn thành |
| P2 | Key-tier connectors (Adzuna, Jooble, Reed…) sau khi đăng ký key | ⬜ |
| P3 | Portal view nâng cao: saved searches, alerts per filter | ⬜ |
| P4 | Precision tuning bằng feedback corpus thật (≥85% HOT) | ⬜ |
