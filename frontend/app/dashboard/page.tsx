'use client';

import { useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Counter from '@/components/Counter';
import Reveal from '@/components/Reveal';
import { apiGet } from '@/lib/api';
import { SOURCE_STATUS_VI, categoryVi, formatDate, riskStyle } from '@/lib/format';
import { useTheme } from '@/lib/useTheme';

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const isDark = useTheme() === 'dark';

  useEffect(() => {
    apiGet('/dashboard/stats?days=14')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error)
    return <div className="panel-pad text-sm text-critical-400">Không tải được dữ liệu: {error}</div>;

  if (!data)
    return (
      <div className="space-y-6">
        <div className="skeleton h-10 w-56" />
        <div className="grid gap-5 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-20" />
          ))}
        </div>
        <div className="skeleton h-72" />
      </div>
    );

  const t = data.totals;
  const line = isDark ? 'rgba(255,240,246,.09)' : 'rgba(17,17,26,.07)';
  const tick = isDark ? '#A89BA3' : '#6B6E75';

  /**
   * Two series, so the pair is validated rather than picked by eye.
   * MoMo Blue +1 (volume) vs Red +2 (high-risk) clears every check:
   * deutan ΔE 25.4 · normal ΔE 31.6 · both >= 3:1 on the surface.
   *
   * MoMo Pink is deliberately NOT a series colour here — pink vs red FAILS the
   * normal-vision floor (ΔE 11.3 < 15), i.e. even full-colour readers could not
   * tell "total scans" from "high risk" apart.
   */
  const SERIES = isDark
    ? { scans: '#3F8FED', risk: '#F9AFB5' }
    : { scans: '#1C66BB', risk: '#AC000E' };

  const KEY_STATS = [
    { label: 'Lượt kiểm tra', value: t.total_scans },
    { label: 'Phát hiện nguy cơ', value: t.threats_detected },
    { label: 'URL độc hại đã lưu', value: t.known_malicious_urls_indexed },
    { label: 'Số điện thoại bị báo cáo', value: t.reported_phone_numbers },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="animate-fade-up pb-2">
        <h1 className="display text-[1.75rem] sm:text-4xl">Thống kê</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Dữ liệu thực tế trong {data.window_days} ngày gần nhất.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {KEY_STATS.map((s, i) => (
          <Reveal key={s.label} delay={[0, 40, 70, 95][i] ?? 0}>
            <div className="panel h-full p-4 sm:p-5">
              <div className="display text-3xl tabular-nums sm:text-4xl">
                <Counter value={s.value} />
              </div>
              <div className="mt-1 text-[13px] text-slate-500">{s.label}</div>
            </div>
          </Reveal>
        ))}
      </section>

      <Reveal>
        <section className="panel p-4 sm:p-6">
          <h2 className="text-base font-bold text-white">Xu hướng</h2>
          <div className="mt-5 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trends} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
                <defs>
                  <linearGradient id="gScans" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={SERIES.scans} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={SERIES.scans} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={line} vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: tick, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => String(v).slice(5)}
                />
                <YAxis allowDecimals={false} tick={{ fill: tick, fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ stroke: line, strokeWidth: 1 }}
                  contentStyle={{
                    background: isDark ? '#1D151B' : '#fff',
                    border: `1px solid ${line}`,
                    borderRadius: 12,
                    boxShadow: 'var(--shadow-lift)',
                    fontSize: 12,
                  }}
                  labelStyle={{ color: isDark ? '#FFF0F6' : '#1A0A14', fontWeight: 500 }}
                />
                <Legend
                  verticalAlign="top"
                  align="left"
                  height={28}
                  iconType="plainline"
                  wrapperStyle={{ fontSize: 12, color: tick }}
                />
                <Area
                  type="monotone"
                  dataKey="scans"
                  name="Lượt kiểm tra"
                  stroke={SERIES.scans}
                  strokeWidth={2}
                  fill="url(#gScans)"
                  animationDuration={900}
                />
                <Area
                  type="monotone"
                  dataKey="high_risk"
                  name="Nguy cơ cao"
                  stroke={SERIES.risk}
                  strokeWidth={2}
                  fill="transparent"
                  animationDuration={900}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </Reveal>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        <Reveal>
          <section className="panel h-full p-4 sm:p-6">
            <h2 className="text-base font-bold text-white">Loại hình phát hiện</h2>
            {data.by_category.length ? (
              <ul className="mt-5 space-y-4">
                {data.by_category.slice(0, 6).map((c: any, i: number) => {
                  const max = Math.max(...data.by_category.map((x: any) => x.count));
                  return (
                    <li key={c.category}>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-slate-400">{categoryVi(c.category)}</span>
                        <span className="tabular-nums text-slate-500">{c.count}</span>
                      </div>
                      <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-[rgb(var(--line)/0.07)]">
                        <div
                          className="animate-bar-grow h-full origin-left rounded-full bg-banana"
                          style={{ width: `${(c.count / max) * 100}%`, animationDelay: `${i * 70}ms` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-500">Chưa có dữ liệu.</p>
            )}
          </section>
        </Reveal>

        <Reveal delay={60}>
          <section className="panel h-full p-4 sm:p-6">
            <h2 className="text-base font-bold text-white">Nguồn dữ liệu</h2>
            <ul className="mt-5 space-y-3.5">
              {data.sources.map((s: any) => (
                <li key={s.slug} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-200">{s.name}</div>
                    <div className="mt-0.5 text-xs tabular-nums text-slate-500">
                      {s.indexed_records.toLocaleString('vi-VN')} bản ghi
                    </div>
                  </div>
                  <span className={s.status === 'available' ? 'chip-safe' : 'chip-neutral'}>
                    {SOURCE_STATUS_VI[s.status] || s.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </Reveal>
      </div>

      <Reveal>
        <section className="panel p-4 sm:p-6">
          <h2 className="text-base font-bold text-white">Hoạt động gần đây</h2>
          <ul className="mt-3 divide-y divide-[rgb(var(--line)/0.06)]">
            {data.recent_activity.map((r: any) => {
              const st = riskStyle(r.risk_level);
              return (
                <li key={r.scan_id} className="flex items-center gap-4 py-3.5">
                  <span className="w-28 shrink-0 text-xs text-slate-500">{formatDate(r.created_at)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-400">{r.preview}</span>
                  <span className={`shrink-0 font-mono text-sm tabular-nums ${st.text}`}>{r.risk_score}</span>
                </li>
              );
            })}
            {!data.recent_activity.length && (
              <li className="py-8 text-center text-sm text-slate-500">Chưa có lượt kiểm tra nào.</li>
            )}
          </ul>
        </section>
      </Reveal>
    </div>
  );
}
