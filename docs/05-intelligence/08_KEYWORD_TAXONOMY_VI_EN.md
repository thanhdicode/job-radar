# Keyword Taxonomy — Vietnamese / English

This is the seed taxonomy, not immutable truth. All terms are editable/versioned and evaluated against a labeled corpus.

## 1. Normalization

For matching:
- lowercase;
- Unicode NFKC;
- collapse whitespace;
- preserve original accents form;
- generate accent-folded Vietnamese search form;
- preserve original source text separately.

Do not globally expand ambiguous chat abbreviations. `ib` is useful as contact evidence; `k/kh` are too ambiguous to automatically rewrite everywhere.

## 2. BUYER_INTENT — Vietnamese

Strong phrases:
- cần người làm
- cần người code
- cần dev
- cần coder
- cần freelancer
- cần bên làm
- cần team làm
- cần thuê dev
- thuê freelancer
- tìm người làm
- tìm dev
- tìm coder
- tìm freelancer
- tìm bên làm
- tìm team làm
- ai nhận làm
- ai làm được
- ai code được
- bên nào nhận làm
- có ai nhận không
- có ai làm không
- nhờ làm giúp
- cần hỗ trợ làm
- cần hỗ trợ code
- cần hỗ trợ fix
- cần fix
- cần sửa
- cần triển khai
- cần outsource
- báo giá giúp
- xin báo giá

Accentless variants should be generated, not duplicated manually in config.

## 3. BUYER_INTENT — English

- need someone to build
- looking for a developer
- looking for a freelancer
- looking for someone to build
- need a developer
- need a web developer
- need help building
- need help fixing
- hiring a freelancer
- seeking a developer
- seeking a freelancer
- anyone available to build
- who can build
- can someone build
- can someone fix
- looking to hire
- outsource this project
- need this developed
- need an app built
- need a website built

## 4. SERVICE — Websites

- website / web site / web
- landing page
- trang web
- web bán hàng
- website bán hàng
- web giới thiệu
- website giới thiệu công ty
- ecommerce / e-commerce
- Shopify
- WordPress
- WooCommerce
- Next.js / NextJS
- frontend
- backend
- fullstack / full-stack
- dashboard
- admin dashboard
- CMS
- booking website
- portfolio website
- company website
- redesign website
- responsive website

## 5. SERVICE — App / software / automation

- mobile app
- ứng dụng
- app Android
- app iOS
- Flutter
- React Native
- tool
- phần mềm
- desktop app
- automation
- workflow automation
- bot
- chatbot
- Telegram bot
- Zalo bot
- Discord bot
- crawl data
- crawler
- scraper
- data pipeline
- API integration
- tích hợp API
- webhook
- payment integration
- thanh toán
- AI agent
- AI chatbot
- RPA

A relevance word like `scraper` does not authorize JobRadar itself to scrape restricted platforms.

## 6. SERVICE — Fix / maintenance

- fix bug
- sửa lỗi
- fix lỗi
- lỗi website
- web bị lỗi
- deploy lỗi
- server lỗi
- API lỗi
- database lỗi
- optimize website
- tối ưu web
- tăng tốc web
- maintenance
- bảo trì
- migrate
- migration
- nâng cấp source
- update source
- sửa source

## 7. CONTACT / transaction

- ib
- inbox
- DM
- direct message
- liên hệ
- contact me
- ping me
- nhắn mình
- nhắn em
- Zalo
- Telegram
- WhatsApp
- phone
- số điện thoại
- sđt
- email
- báo giá
- quote
- quotation
- estimate
- proposal

## 8. BUDGET / commercial

- budget
- ngân sách
- chi phí
- giá
- báo giá
- fee
- paid
- trả phí
- payment
- mức giá
- khoảng giá
- triệu
- tr
- USD
- VND / VNĐ
- `$`

Numbers/currency require amount-pattern extraction, not arbitrary “number means budget”.

## 9. URGENCY

- gấp
- cần gấp
- urgent
- ASAP
- càng sớm càng tốt
- làm ngay
- cần ngay
- hôm nay
- today
- tonight
- this week
- trong tuần
- deadline
- kịp deadline
- trước ngày
- within 24h
- within 48h

## 10. HARD NEGATIVE — job seeker / self-promotion

- em đang tìm việc
- mình đang tìm việc
- mình cần tìm job
- em cần tìm job
- nhận làm website
- nhận code web
- nhận job freelance
- looking for work
- looking for a job
- open to work
- available for freelance
- my portfolio
- portfolio của mình
- website em vừa làm
- project mình vừa làm

Context matters: a quoted phrase must not trigger a hard negative blindly.

## 11. HARD NEGATIVE — education/content

- khóa học
- course
- tutorial
- hướng dẫn
- học lập trình
- bootcamp
- roadmap học
- source code miễn phí
- free source code
- GitHub repo hay
- chia sẻ kiến thức
- review công nghệ
- tin tức công nghệ

## 12. Recruitment mode

Configuration:
- `FREELANCE_ONLY`
- `FREELANCE_PLUS_CONTRACT` — MVP default
- `ALL_DEV_OPPORTUNITIES`

Terms such as `full-time`, `intern`, `salary`, `lương`, `onsite` are not universal negatives; they route according to mode.

## 13. Strong templates

Vietnamese:
- `(cần|tìm|thuê) ... (người|dev|coder|freelancer|team|bên) ... (làm|code|fix|sửa|triển khai)`
- `(ai|bên nào|team nào) ... (nhận|làm được|code được)`
- `(cần|tìm) ... (website|landing page|app|tool|bot|automation)`

English:
- `(need|looking for|seeking|hiring) ... (developer|freelancer|agency|someone)`
- `(need|want) ... (website|app|tool|automation) ... (built|developed|fixed)`

Implement as composable token/phrase rules, not a mega-regex.

## 14. Seed tests

Positive:
- `Cần người làm landing page chạy ads, budget 5tr, cần trong tuần, ib mình.`
- `Ai nhận fix lỗi thanh toán Shopify không? Cần gấp.`
- `Looking for a freelancer to build a small internal dashboard. DM with quote.`

Negative:
- `Em nhận làm website giá sinh viên, ib em.`
- `Mình đang tìm job React frontend.`
- `Khóa học build landing page từ A-Z.`
- `Website này đẹp, mọi người tham khảo.`

Ambiguous:
- `Cần dev React.`
- `Ai biết bên làm web uy tín giới thiệu mình.`
- `Có tool nào crawl data không?`

These ambiguous examples must appear in the evaluation corpus and be tuned from real feedback.
