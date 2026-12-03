'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BananaMark } from '@/components/Banana';
import Icon from '@/components/Icon';
import { apiPost, saveSession } from '@/lib/api';

const DEMO_ACCOUNTS = [
  { email: 'admin@trustlens.demo', role: 'Quản trị' },
  { email: 'analyst@trustlens.demo', role: 'Kiểm duyệt' },
  { email: 'demo@trustlens.demo', role: 'Người dùng' },
];
const DEMO_PASSWORD = 'TrustLens#2026';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('admin@trustlens.demo');
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    setLoading(true);
    setError('');
    try {
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const body: any = mode === 'login' ? { email, password } : { email, password, display_name: displayName };
      const res: any = await apiPost(path, body);
      saveSession(res.access_token, res.user);
      const next = sessionStorage.getItem('antam_after_login');
      sessionStorage.removeItem('antam_after_login');
      router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/history');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md pt-2 sm:pt-8">
      <div className="panel overflow-hidden">
        <div className="hero-band relative overflow-hidden px-6 pb-7 pt-6">
          <div aria-hidden className="pointer-events-none absolute -right-14 -top-16 h-48 w-48 rounded-full bg-paper/[0.07]" />
          <BananaMark size={44} inverted />
          <h1 className="relative mt-4 font-display text-2xl font-bold text-paper">
            {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
          </h1>
          <p className="relative mt-1 text-sm text-paper/85">
            Cần cho phiên xác minh và lịch sử riêng. Kiểm tra nội dung thì không cần.
          </p>
        </div>

        <form
          className="space-y-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div>
            <label className="label" htmlFor="login-email">Email</label>
            <input id="login-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode === 'register' && (
            <div className="animate-fade-up">
              <label className="label" htmlFor="login-name">Tên hiển thị</label>
              <input id="login-name" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="login-password">Mật khẩu</label>
            <input
              id="login-password"
              className="input"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="note-critical" role="alert">
              <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <button className="btn-primary w-full" disabled={loading}>
            {loading && <span className="btn-spinner" />}
            {loading ? 'Đang xử lý' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
          </button>

          <button
            type="button"
            className="min-h-[44px] w-full text-center text-sm font-medium text-slate-500 transition-colors hover:text-white"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          >
            {mode === 'login' ? (
              <>Chưa có tài khoản? <span className="font-semibold text-momo-text">Đăng ký</span></>
            ) : (
              <>Đã có tài khoản? <span className="font-semibold text-momo-text">Đăng nhập</span></>
            )}
          </button>
        </form>
      </div>

      {mode === 'login' && (
        <section className="mt-4 rounded-2xl bg-momo-soft p-4 sm:p-5">
          <p className="text-[13px] font-semibold text-momo-text">Tài khoản demo — bấm để điền</p>
          <ul className="mt-3 grid gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <li key={a.email}>
                <button
                  type="button"
                  aria-pressed={email === a.email}
                  onClick={() => {
                    setEmail(a.email);
                    setPassword(DEMO_PASSWORD);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl bg-ink-900 px-3.5 py-2.5 text-left transition-[box-shadow,transform] duration-150 active:scale-[0.99] ${
                    email === a.email ? 'shadow-[0_0_0_2px_rgb(var(--momo-deep))]' : 'shadow-soft'
                  }`}
                >
                  <Icon name="user" size={18} className="shrink-0 text-momo-text" />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-slate-300">{a.email}</span>
                  <span className="shrink-0 text-xs text-slate-500">{a.role}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 font-mono text-xs text-slate-500">Mật khẩu: {DEMO_PASSWORD}</p>
        </section>
      )}
    </div>
  );
}
