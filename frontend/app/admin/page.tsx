'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Banana from '@/components/Banana';
import { apiGet, apiPatch, apiPost, currentUser } from '@/lib/api';
import { categoryVi, formatDate } from '@/lib/format';

type Tab = 'reports' | 'phones' | 'sources' | 'users' | 'audit';

const TABS: { key: Tab; label: string }[] = [
  { key: 'reports', label: 'Báo cáo' },
  { key: 'phones', label: 'Số điện thoại' },
  { key: 'sources', label: 'Nguồn' },
  { key: 'users', label: 'Người dùng' },
  { key: 'audit', label: 'Nhật ký' },
];
const PATHS: Record<Tab, string> = {
  reports: '/admin/reports?limit=50',
  phones: '/admin/phone-reports?limit=50',
  sources: '/system/sources',
  users: '/admin/users',
  audit: '/admin/audit-logs?limit=60',
};
const STATUSES = [
  { key: 'under_review', label: 'Xem xét' },
  { key: 'suspicious', label: 'Đáng ngờ' },
  { key: 'verified_threat', label: 'Xác minh' },
  { key: 'rejected', label: 'Từ chối' },
];

export default function AdminPage() {
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('reports');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    setUser(currentUser());
    setReady(true);
  }, []);

  async function load() {
    setError('');
    try {
      setData(await apiGet(PATHS[tab]));
    } catch (e: any) {
      setError(e.message);
      setData(null);
    }
  }
  useEffect(() => {
    if (user) load();
  }, [tab, user]);

  function flash(m: string, ms = 3500) {
    setToast(m);
    setTimeout(() => setToast(''), ms);
  }

  async function moderate(kind: 'reports' | 'phone-reports', id: string, status: string) {
    setBusy(id);
    try {
      await apiPatch(`/admin/${kind}/${id}`, { status, moderation_note: `Bởi ${user?.email}` });
      await load();
      flash(`Đã cập nhật: ${status}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  async function action(kind: 'feeds' | 'model') {
    setBusy(kind);
    try {
      if (kind === 'feeds') {
        const r: any = await apiPost('/admin/sources/refresh', {});
        flash(r.message, 5000);
      } else {
        const r: any = await apiPost('/admin/model/retrain', {});
        flash(`Huấn luyện lại xong — macro F1 ${r.macro_f1}`, 6000);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  if (!ready) return <div className="skeleton h-40" />;

  if (!user)
    return (
      <div className="mx-auto max-w-sm pt-16 text-center">
        <Banana size={44} className="mx-auto mb-5 -rotate-12" />
        <h1 className="display text-2xl">Khu vực quản trị</h1>
        <p className="mt-3 text-sm text-slate-500">Cần đăng nhập với vai trò admin hoặc analyst.</p>
        <Link href="/login" className="btn-primary mt-6">Đăng nhập</Link>
      </div>
    );

  return (
    <div className="space-y-8">
      <header className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-3xl">Quản trị</h1>
          <p className="mt-2 text-xs text-slate-500">{user.email} · {user.role}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost !px-4 !py-2 !text-xs" disabled={busy === 'feeds'} onClick={() => action('feeds')}>
            Đồng bộ nguồn
          </button>
          <button className="btn-ghost !px-4 !py-2 !text-xs" disabled={busy === 'model'} onClick={() => action('model')}>
            Huấn luyện lại
          </button>
        </div>
      </header>

      {toast && <p className="text-sm text-safe-400">{toast}</p>}
      {error && <p className="text-sm text-critical-400">{error}</p>}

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

      {!data && !error && <div className="skeleton h-64" />}

      {(tab === 'reports' || tab === 'phones') && data && (
        <ul className="divide-y divide-[rgb(var(--line)/0.08)]">
          {data.items?.map((r: any) => (
            <li key={r.id} className="py-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip-neutral">{categoryVi(r.scam_category)}</span>
                <span className="chip-neutral">{r.status}</span>
                {r.is_demo && <span className="chip-demo">DEMO</span>}
                <span className="ml-auto text-2xs text-slate-500">{formatDate(r.created_at)}</span>
              </div>
              <div className="mt-2 break-all font-mono text-xs text-slate-300">
                {tab === 'phones' ? r.masked_number : r.entity_value}
              </div>
              {r.description && <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{r.description}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {STATUSES.map((s) => (
                  <button
                    key={s.key}
                    disabled={busy === r.id}
                    onClick={() => moderate(tab === 'phones' ? 'phone-reports' : 'reports', r.id, s.key)}
                    className="rounded-full px-3 py-1 text-2xs text-slate-500 transition-colors hover:text-white disabled:opacity-40"
                    style={{ background: 'rgb(var(--line) / 0.06)' }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </li>
          ))}
          {!data.items?.length && (
            <li className="py-14 text-center">
              <Banana size={34} className="mx-auto opacity-45" />
              <p className="mt-3 text-sm text-slate-500">Hàng đợi trống.</p>
            </li>
          )}
        </ul>
      )}

      {tab === 'sources' && data && (
        <ul className="divide-y divide-[rgb(var(--line)/0.08)]">
          {data.sources?.map((s: any) => (
            <li key={s.slug} className="py-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-200">{s.name}</span>
                <span className={s.status === 'available' ? 'chip-safe' : 'chip-neutral'}>{s.status}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{s.status_detail || '—'}</p>
            </li>
          ))}
        </ul>
      )}

      {tab === 'users' && data && (
        <ul className="divide-y divide-[rgb(var(--line)/0.08)]">
          {data.items?.map((u: any) => (
            <li key={u.id} className="flex items-center gap-4 py-3.5 text-xs">
              <span className="min-w-0 flex-1 truncate text-slate-300">{u.email}</span>
              <span className="chip-neutral">{u.role}</span>
              <span className="w-28 shrink-0 text-right text-2xs text-slate-500">{formatDate(u.created_at)}</span>
            </li>
          ))}
        </ul>
      )}

      {tab === 'audit' && data && (
        <ul className="divide-y divide-[rgb(var(--line)/0.08)]">
          {data.items?.map((a: any) => (
            <li key={a.id} className="flex items-center gap-4 py-3 text-xs">
              <span className="w-32 shrink-0 text-2xs text-slate-500">{formatDate(a.created_at)}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-slate-400">{a.action}</span>
              <span className="shrink-0 text-2xs text-slate-500">{a.actor_role}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
