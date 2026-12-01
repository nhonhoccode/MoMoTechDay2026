'use client';

import { useEffect, useState } from 'react';
import Banana from '@/components/Banana';
import Reveal from '@/components/Reveal';
import { apiGet, apiPost } from '@/lib/api';
import { categoryVi, formatDate } from '@/lib/format';

const CATEGORIES = [
  'banking_phishing', 'government_impersonation', 'job_scam', 'prize_scam',
  'investment_scam', 'otp_scam', 'fake_ecommerce', 'spam_call', 'other',
];
const TYPES = [
  { key: 'phone', label: 'Số điện thoại' },
  { key: 'url', label: 'Đường dẫn' },
  { key: 'message', label: 'Tin nhắn' },
  { key: 'other', label: 'Khác' },
];

export default function CommunityPage() {
  const [entityType, setEntityType] = useState('phone');
  const [entityValue, setEntityValue] = useState('');
  const [category, setCategory] = useState('banking_phishing');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<any>(null);
  const [error, setError] = useState('');
  const [reports, setReports] = useState<any>(null);

  async function load() {
    try {
      setReports(await apiGet('/reports?limit=20'));
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function submit() {
    setSubmitting(true);
    setError('');
    setNotice(null);
    try {
      const res = await apiPost('/reports', {
        entity_type: entityType, entity_value: entityValue,
        scam_category: category, description,
      });
      setNotice(res);
      setEntityValue('');
      setDescription('');
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-12">
      <header className="animate-fade-up max-w-xl">
        <h1 className="display text-3xl sm:text-4xl">Cộng đồng</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-500">
          Báo cáo của bạn giúp cảnh báo người tiếp theo. Mọi báo cáo được kiểm duyệt trước khi hiển thị
          công khai, và danh tính người gửi không bao giờ được công bố.
        </p>
      </header>

      <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
        <Reveal>
          <section>
            <h2 className="text-sm font-medium text-white">Gửi báo cáo</h2>

            <div className="mt-5 space-y-5">
              <div>
                <label className="label">Loại</label>
                <div className="flex flex-wrap gap-2">
                  {TYPES.map((t) => (
                    <button
                      key={t.key}
                      onClick={() => setEntityType(t.key)}
                      className={`rounded-full px-3.5 py-1.5 text-xs transition-colors ${
                        entityType === t.key
                          ? 'bg-[rgb(var(--c-contrast))] text-[rgb(var(--on-accent))]'
                          : 'text-slate-500 hover:text-white'
                      }`}
                      style={
                        entityType === t.key ? undefined : { background: 'rgb(var(--line) / 0.06)' }
                      }
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="label">
                  {entityType === 'phone' ? 'Số điện thoại' : entityType === 'url' ? 'Đường dẫn' : 'Nội dung'}
                </label>
                {entityType === 'message' ? (
                  <textarea className="input min-h-[90px]" value={entityValue} onChange={(e) => setEntityValue(e.target.value)} />
                ) : (
                  <input className="input" value={entityValue} onChange={(e) => setEntityValue(e.target.value)} />
                )}
              </div>

              <div>
                <label className="label">Loại hình lừa đảo</label>
                <select className="input cursor-pointer" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{categoryVi(c)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">Mô tả</label>
                <textarea
                  className="input min-h-[90px]"
                  placeholder="Kể lại ngắn gọn điều đã xảy ra."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <p className="mt-2 text-2xs leading-relaxed text-slate-500">
                  Đừng gửi mật khẩu, mã OTP hay số thẻ — TrustLens không cần và không lưu.
                </p>
              </div>

              <button className="btn-primary w-full" disabled={!entityValue.trim() || submitting} onClick={submit}>
                {submitting && <span className="btn-spinner" />}
                {submitting ? 'Đang gửi' : 'Gửi báo cáo'}
              </button>

              {notice && (
                <div className="rounded-xl bg-[rgb(var(--green)/0.12)] p-4 text-xs leading-relaxed text-safe-400">
                  {notice.message}
                  {notice.caveat && <div className="mt-2 text-slate-500">{notice.caveat}</div>}
                </div>
              )}
              {error && (
                <div className="rounded-xl bg-[rgb(var(--critical)/0.1)] p-4 text-xs text-critical-400">{error}</div>
              )}
            </div>
          </section>
        </Reveal>

        <Reveal delay={100}>
          <section>
            <h2 className="text-sm font-medium text-white">Báo cáo đã kiểm duyệt</h2>
            {!reports && <div className="skeleton mt-5 h-64" />}
            <ul className="mt-5 divide-y divide-[rgb(var(--line)/0.08)]">
              {reports?.items.map((r: any) => (
                <li key={r.id} className="py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="chip-neutral">{categoryVi(r.scam_category)}</span>
                    {r.is_demo && <span className="chip-demo">DEMO</span>}
                    <span className="ml-auto text-2xs text-slate-500">{formatDate(r.created_at)}</span>
                  </div>
                  <div className="mt-2 break-all font-mono text-xs text-slate-300">{r.entity_display}</div>
                  {r.description && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{r.description}</p>
                  )}
                </li>
              ))}
              {reports && !reports.items.length && (
                <li className="py-12 text-center">
                  <Banana size={34} className="mx-auto opacity-45" />
                  <p className="mt-3 text-sm text-slate-500">Chưa có báo cáo nào được duyệt.</p>
                </li>
              )}
            </ul>
          </section>
        </Reveal>
      </div>
    </div>
  );
}
