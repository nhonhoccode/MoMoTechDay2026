'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Banana from '@/components/Banana';
import Reveal from '@/components/Reveal';
import { apiGet } from '@/lib/api';
import { SOURCE_STATUS_VI, VERDICT_VI, categoryVi, formatDate } from '@/lib/format';

type Tab = 'urls' | 'phones' | 'campaigns' | 'sources' | 'model';

const TABS: { key: Tab; label: string }[] = [
  { key: 'urls', label: 'URL' },
  { key: 'phones', label: 'Số điện thoại' },
  { key: 'campaigns', label: 'Chiến dịch' },
  { key: 'sources', label: 'Nguồn' },
  { key: 'model', label: 'Mô hình' },
];

const PATHS: Record<Tab, string> = {
  urls: '/intelligence/url/feed?limit=40',
  phones: '/intelligence/phone/top?limit=40',
  campaigns: '/campaigns?limit=40',
  sources: '/system/sources',
  model: '/system/model',
};

export default function IntelligencePage() {
  const [tab, setTab] = useState<Tab>('urls');
  const [cache, setCache] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (cache[tab]) return;
    setLoading(true);
    setError('');
    apiGet(PATHS[tab])
      .then((d) => setCache((c) => ({ ...c, [tab]: d })))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [tab]);

  const data = cache[tab];

  return (
    <div className="space-y-8">
      <header className="animate-fade-up max-w-xl">
        <h1 className="display text-3xl sm:text-4xl">Dữ liệu</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-500">
          Kho dữ liệu mối đe dọa TrustLens đang lưu, trạng thái thật của từng nguồn, và chỉ số mô hình
          đo trên tập test tách riêng.
        </p>
      </header>

      <div className="flex gap-6 overflow-x-auto border-b border-[rgb(var(--line)/0.1)]">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`relative -mb-px shrink-0 pb-3 text-sm transition-colors ${
              tab === t.key ? 'text-white' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {t.label}
            {tab === t.key && <span className="absolute bottom-0 left-0 h-[2px] w-full bg-banana" />}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-critical-400">{error}</p>}
      {loading && !data && <div className="skeleton h-64" />}

      {tab === 'urls' && data && (
        <Reveal>
          <div>
            <p className="text-xs text-slate-500">
              <span className="tabular-nums text-slate-300">{data.total.toLocaleString('vi-VN')}</span> bản ghi
            </p>
            <ul className="mt-5 divide-y divide-[rgb(var(--line)/0.08)]">
              {data.items.map((u: any) => (
                <li key={u.id} className="flex items-center gap-4 py-3.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-400">{u.url}</span>
                  <span className="shrink-0 text-2xs text-slate-500">{u.source}</span>
                  <span className={`shrink-0 ${u.verdict === 'suspicious' ? 'chip-caution' : 'chip-critical'}`}>
                    {VERDICT_VI[u.verdict] || u.verdict}
                  </span>
                </li>
              ))}
              {!data.items.length && (
                <li className="py-10 text-center text-sm text-slate-500">Chưa có dữ liệu URL.</li>
              )}
            </ul>
          </div>
        </Reveal>
      )}

      {tab === 'phones' && data && (
        <Reveal>
          <div>
            <p className="text-xs leading-relaxed text-slate-500">{data.caveat}</p>
            <ul className="mt-5 divide-y divide-[rgb(var(--line)/0.08)]">
              {data.items.map((p: any, i: number) => (
                <li key={i} className="flex items-center gap-4 py-3.5">
                  <span className="font-mono text-sm text-slate-300">{p.masked_number}</span>
                  {p.is_demo && <span className="chip-demo">DEMO</span>}
                  <span className="ml-auto text-2xs text-slate-500">{p.status_vi}</span>
                  <span className="w-20 shrink-0 text-right text-2xs tabular-nums text-slate-500">
                    {p.report_count} báo cáo
                  </span>
                </li>
              ))}
              {!data.items.length && (
                <li className="py-10 text-center text-sm text-slate-500">Chưa có số nào bị báo cáo.</li>
              )}
            </ul>
          </div>
        </Reveal>
      )}

      {tab === 'campaigns' && data && (
        <Reveal>
          <div>
            <p className="text-xs leading-relaxed text-slate-500">{data.caveat}</p>
            <ul className="mt-5 divide-y divide-[rgb(var(--line)/0.08)]">
              {data.items.map((c: any) => (
                <li key={c.id}>
                  <Link href={`/intelligence/campaigns/${c.id}`} className="block py-4 transition-opacity hover:opacity-70">
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono text-2xs text-slate-600">{c.code}</span>
                      <span className="text-sm text-slate-200">{c.name}</span>
                      <span className="ml-auto text-2xs tabular-nums text-slate-500">{c.member_count} mẫu</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {categoryVi(c.scam_category)} · tin cậy {c.confidence_level} · {formatDate(c.last_seen)}
                    </p>
                  </Link>
                </li>
              ))}
              {!data.items.length && (
                <li className="py-10 text-center text-sm text-slate-500">Chưa phát hiện chiến dịch nào.</li>
              )}
            </ul>
          </div>
        </Reveal>
      )}

      {tab === 'sources' && data && (
        <Reveal>
          <ul className="divide-y divide-[rgb(var(--line)/0.08)]">
            {data.sources.map((s: any) => (
              <li key={s.slug} className="py-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-slate-200">{s.name}</span>
                  <span className={s.status === 'available' ? 'chip-safe' : 'chip-neutral'}>
                    {SOURCE_STATUS_VI[s.status] || s.status}
                  </span>
                </div>
                {s.status_detail && (
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{s.status_detail}</p>
                )}
                <p className="mt-1.5 text-2xs tabular-nums text-slate-500">
                  {s.indexed_records.toLocaleString('vi-VN')} bản ghi · {formatDate(s.last_sync_at)}
                </p>
              </li>
            ))}
          </ul>
        </Reveal>
      )}

      {tab === 'model' && data && (
        <Reveal>
          {data.status !== 'trained' ? (
            <p className="text-sm text-slate-500">Mô hình chưa huấn luyện: {data.note || data.status}</p>
          ) : (
            <div className="space-y-10">
              <div>
                <p className="text-sm text-slate-300">{data.algorithm}</p>
                <p className="mt-1 font-mono text-2xs text-slate-500">{data.model_version}</p>
              </div>

              <div>
                <h3 className="text-sm font-medium text-white">Phát hiện lừa đảo</h3>
                <div className="mt-5 grid grid-cols-2 gap-x-10 gap-y-6 sm:grid-cols-4">
                  {[
                    ['Precision', data.binary_scam_detection.precision],
                    ['Recall', data.binary_scam_detection.recall],
                    ['F1', data.binary_scam_detection.f1],
                    ['False Positive', data.binary_scam_detection.false_positive_rate],
                  ].map(([k, v]: any) => (
                    <div key={k} className="border-t border-[rgb(var(--line)/0.12)] pt-4">
                      <div className="display text-2xl tabular-nums">{v}</div>
                      <div className="mt-1 text-2xs text-slate-500">{k}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-2xs text-slate-500">
                  Trên {data.test_size} mẫu test · {data.sample_count} mẫu tổng · macro F1 {data.macro_f1}
                </p>
              </div>

              <details className="disclosure border-t border-[rgb(var(--line)/0.1)]">
                <summary>
                  <span>Chỉ số theo nhãn</span>
                  <span className="caret text-slate-600">›</span>
                </summary>
                <ul className="pb-6">
                  {Object.entries(data.per_label).map(([label, m]: any) => (
                    <li key={label} className="flex items-center gap-4 py-2 text-xs">
                      <span className="min-w-0 flex-1 truncate text-slate-400">{categoryVi(label)}</span>
                      <span className="w-14 text-right tabular-nums text-slate-500">P {m.precision}</span>
                      <span className="w-14 text-right tabular-nums text-slate-500">R {m.recall}</span>
                      <span className="w-14 text-right tabular-nums text-slate-500">F1 {m['f1-score']}</span>
                    </li>
                  ))}
                </ul>
              </details>

              <div className="flex gap-4 rounded-2xl bg-banana-soft p-5">
                <Banana size={22} className="mt-0.5 shrink-0" />
                <p className="text-xs leading-relaxed text-slate-400">{data.caveat}</p>
              </div>
            </div>
          )}
        </Reveal>
      )}
    </div>
  );
}
