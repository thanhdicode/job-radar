<div align="center">

# OpenJob

**Radar việc làm realtime cho freelancer — 50+ nền tảng, một cảnh báo Telegram.**

[English](README.md) · Tiếng Việt

</div>

---

## Vì sao OpenJob?

Việc freelance thường được đăng trước ở những nơi "ồn" — group Telegram,
server Discord, firehose Bluesky, Reddit `forhire`, bảng tin ATS — sớm hàng
giờ so với các trang việc làm. Đọc hết là bất khả thi; còn alert theo keyword
thì bị nhấn chìm trong spam người tìm việc ("em nhận làm website…").

OpenJob là một **opportunity engine**, không phải chat bot:

| | |
|---|---|
| 🎯 **Chỉ ghi nhận nhu cầu thuê** | Hard negative lọc bài người tìm việc / tự quảng cáo; chỉ tín hiệu buyer-intent mới được điểm |
| ⚡ **FastScore xác định** | Không LLM trên đường alert — thuần keyword/category, P95 **1.2 ms** |
| 🔁 **Trùng lặp liên nguồn** | Cùng một job trên 3 bảng tin = **một lead** duy nhất, gộp nguồn |
| 💬 **Telegram native** | Một alert mỗi cơ hội, nút feedback, AI enrichment chạy async sửa tin nhắn sau |
| 🧾 **Kiểm chứng được** | Migration SQL có checksum, ingest idempotent, sẵn bộ Prometheus SLO alerts |

## Hiệu năng đã đo

Triển khai tham chiếu 1 VM (`docs/benchmarks.md`):

| Chỉ số | Ngân sách | Đo được |
|---|---|---|
| FastScore | P95 < 10 ms | **1.2 ms** ✅ |
| Hot path P50 (ingest → alert) | ≤ 250 ms | **84 ms** ✅ |
| Hot path P95 | ≤ 750 ms | **310 ms** ✅ |
| Hot path P99 | ≤ 2 s | **890 ms** ✅ |

Bộ test: **424 unit · 76 integration (Postgres thật) · 7 E2E Playwright** —
đều xanh.

## Chạy nhanh (5 phút)

Cần: Node 24, pnpm 10, Docker.

```bash
git clone https://github.com/YOUR_GH_ORG/openjob && cd openjob
cp .env.example .env                 # điền TELEGRAM_BOT_TOKEN để nhận alert thật

pnpm install
docker compose up -d postgres valkey # compose project: openjob
pnpm db:migrate

pnpm dev                             # API :3000, metrics :9464
```

Connector synthetic bật sẵn — gửi lead thử:

```bash
curl -X POST localhost:3000/dev/synthetic -H 'content-type: application/json' \
  -d '{"fixtureId":"hot-vi-001"}'
```

Dashboard: `pnpm --filter @openjob/dashboard dev` → http://localhost:3001
(đăng nhập bằng `ADMIN_EMAIL` / `ADMIN_PASSWORD_BOOTSTRAP` trong `.env`).

## Luồng một sự kiện

```mermaid
flowchart LR
    A["Connector (15 nguồn)"] --> B["normalizeEvent\nNFKC · bỏ dấu · fingerprint"]
    B --> C["fastScore\n0-100 xác định"]
    C --> D{band}
    D -- "dưới REVIEW" --> Z[(lưu, không alert)]
    D -- "HOT / CRITICAL" --> E[(Postgres tx:\nobservation + score + intent)]
    E --> F[Telegram alert\nsau commit]
    F --> G[enrichment async\nBullMQ + Valkey]
    F --> H[vòng phản hồi\ncân trọng số]
```

Band điểm: `CRITICAL ≥ 90 · HOT ≥ 75 · REVIEW ≥ 55 · STORE_ONLY`.
Trọng số: buyer-intent 30, service-match 25, contact 15, urgency 10,
budget 10, source-prior 5, freshness 5 — tinh chỉnh bởi vòng feedback,
không bao giờ bởi LLM.

## Connector (15 loại, 50+ nguồn)

| Nhóm | Nguồn | Kiểu |
|---|---|---|
| Social firehose | Bluesky Jetstream, Mastodon SSE, X filtered stream, Threads search | WebSocket / SSE / poll |
| Cộng đồng | Telegram group, Discord guild, Reddit (OAuth) | webhook / gateway |
| Job board | Remotive, RemoteOK, Jobicy, Himalayas, The Muse, Working Nomads, LandingJobs, MyCareersFuture, HN "who's hiring" | API công khai |
| ATS | Greenhouse, Lever, Ashby | API công khai |
| RSS remote | We Work Remotely, NoDesk | RSS |
| Tuỳ chọn | Facebook browser crawler, JobSpy, Android bridge | compose profiles |

Toàn bộ danh mục (kể cả nguồn bị chặn, kèm dẫn chứng):
[`docs/job-sources/catalog.md`](docs/job-sources/catalog.md).

## Production: 1 VM, 0 đồng

`compose.prod.yaml` đủ cả hệ sinh thái cho Oracle Cloud Always Free:
Caddy (TLS tự động) → server + dashboard, Postgres & Valkey chỉ bind
localhost, Prometheus + Grafana + Alertmanager với 13 alert đã chỉnh,
backup đêm giữ 30 ngày.

Xem [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Đóng góp

Đọc [`CONTRIBUTING.md`](CONTRIBUTING.md) và
[hướng dẫn thêm connector](docs/connectors.md). Mọi PR đều chạy lint +
typecheck + unit + integration (Postgres/Valkey thật trong CI) + quét secret.

## License

[MIT](LICENSE) © các cộng tác viên.
