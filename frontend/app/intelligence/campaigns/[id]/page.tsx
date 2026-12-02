'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import Reveal from '@/components/Reveal';
import { apiGet } from '@/lib/api';
import { categoryVi, formatDate, riskStyle } from '@/lib/format';

export default function CampaignDetail({ params }: { params: { id: string } }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiGet(`/campaigns/${params.id}`).then(setData).catch((e) => setError(e.message));
  }, [params.id]);

  if (error) return <p className="text-sm text-critical-400">{error}</p>;
  if (!data) return <div className="skeleton h-64" />;

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <Link
        href="/intelligence"
        className="inline-flex items-center gap-1.5 text-xs text-slate-500 transition-colors hover:text-white"
      >
        <Icon name="arrowLeft" size={14} />
        Dữ liệu
      </Link>

      <header className="animate-fade-up">
        <span className="font-mono text-2xs text-slate-600">{data.code}</span>
        <h1 className="display mt-2 text-3xl">{data.name}</h1>
        <p className="mt-3 text-xs text-slate-500">
          {categoryVi(data.scam_category)} · {data.member_count} mẫu · tin cậy {data.confidence_level}
        </p>
        <p className="mt-4 text-sm leading-relaxed text-slate-400">{data.summary}</p>
        <p className="mt-5 rounded-2xl bg-banana-soft p-5 text-xs leading-relaxed text-slate-400">
          {data.caveat}
        </p>
      </header>

      <Reveal>
        <section>
          <h2 className="text-sm font-medium text-white">Thực thể liên quan</h2>
          <ul className="mt-4 divide-y divide-[rgb(var(--line)/0.08)]">
            {data.entities.map((e: any, i: number) => (
              <li key={i} className="py-4">
                <div className="flex items-baseline gap-3">
                  <span className="chip-neutral">{e.type}</span>
                  <span className="ml-auto text-2xs text-slate-500">{formatDate(e.created_at)}</span>
                </div>
                <div className="mt-2 break-all font-mono text-xs text-slate-300">{e.display}</div>
                {e.evidence?.reason && (
                  <p className="mt-1.5 text-2xs leading-relaxed text-slate-500">{e.evidence.reason}</p>
                )}
              </li>
            ))}
            {!data.entities.length && (
              <li className="py-8 text-center text-sm text-slate-500">Chưa có thực thể nào.</li>
            )}
          </ul>
        </section>
      </Reveal>

      <Reveal delay={100}>
        <section>
          <h2 className="text-sm font-medium text-white">Mẫu thuộc chiến dịch</h2>
          <ul className="mt-4 divide-y divide-[rgb(var(--line)/0.08)]">
            {data.related_reports.map((r: any) => {
              const st = riskStyle(r.risk_level);
              return (
                <li key={r.analysis_id} className="py-4">
                  <div className="flex items-baseline gap-3">
                    <span className="text-2xs text-slate-500">{formatDate(r.created_at)}</span>
                    <span className={`ml-auto font-mono text-sm tabular-nums ${st.text}`}>{r.risk_score}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{r.preview}</p>
                </li>
              );
            })}
            {!data.related_reports.length && (
              <li className="py-8 text-center text-sm text-slate-500">Chưa có mẫu nào.</li>
            )}
          </ul>
        </section>
      </Reveal>
    </div>
  );
}
