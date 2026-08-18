'use client';

import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { CopyButton } from '@/components/CopyButton';

interface ReplyTemplate {
  id: string;
  lang: 'vi' | 'en';
  label: string;
  body: string;
}

const TEMPLATES: readonly ReplyTemplate[] = [
  {
    id: 'vi-intro',
    lang: 'vi',
    label: 'Vietnamese — Initial outreach',
    body:
      'Chào bạn, mình thấy bài đăng tuyển dụng của bạn. Mình đại diện cho một nhóm kỹ sư và muốn tìm hiểu thêm về vị trí này. Bạn có thể chia sẻ JD chi tiết và mức lương không? Cảm ơn!',
  },
  {
    id: 'vi-followup',
    lang: 'vi',
    label: 'Vietnamese — Follow-up',
    body:
      'Chào bạn, mình nhắn lại về vị trí tuyển dụng trước đó. Bạn có thể cập nhật tình trạng chưa ạ? Nếu vị trí vẫn mở, mình rất muốn trao đổi thêm. Cảm ơn!',
  },
  {
    id: 'en-intro',
    lang: 'en',
    label: 'English — Initial outreach',
    body:
      'Hi, I saw your job post and would love to learn more. Could you share the full JD and compensation range? We represent a small team of engineers and can move quickly. Thanks!',
  },
  {
    id: 'en-followup',
    lang: 'en',
    label: 'English — Follow-up',
    body:
      'Hi, following up on the role you posted earlier. Is it still open? If so, I would be glad to discuss next steps. Thank you!',
  },
];

export default function RepliesPage() {
  return (
    <AuthGuard>
      <RepliesContent />
    </AuthGuard>
  );
}

function RepliesContent() {
  const vi = TEMPLATES.filter((t) => t.lang === 'vi');
  const en = TEMPLATES.filter((t) => t.lang === 'en');

  const renderGroup = (title: string, items: readonly ReplyTemplate[]) => (
    <div className="card">
      <div className="card-title">{title}</div>
      <div className="col">
        {items.map((t) => (
          <div key={t.id} className="card" style={{ background: 'var(--bg)', padding: 12 }}>
            <div className="row" style={{ marginBottom: 8 }}>
              <strong>{t.label}</strong>
              <span className="spacer" />
              <CopyButton text={t.body} label={t.label} />
            </div>
            <pre className="code">{t.body}</pre>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <Shell title="Replies" subtitle="Vietnamese / English reply templates with copy-to-clipboard">
      <div className="grid grid-2">
        {renderGroup('Vietnamese (Tiếng Việt)', vi)}
        {renderGroup('English', en)}
      </div>
      <p className="faint" style={{ marginTop: 12, fontSize: 12 }}>
        Templates are static for now. Always review before sending; never send spammy or automated bulk replies.
      </p>
    </Shell>
  );
}
