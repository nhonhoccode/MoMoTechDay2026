'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Banana from '@/components/Banana';
import { apiPost, saveSession } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('admin@trustlens.demo');
  const [password, setPassword] = useState('TrustLens#2026');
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
    <div className="mx-auto max-w-sm pt-10 sm:pt-16">
      <h1 className="display text-3xl">{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
      <p className="mt-2 text-sm text-slate-500">
        Cần cho phiên xác minh và lịch sử riêng. Kiểm tra nội dung thì không cần.
      </p>

      <div className="mt-8 space-y-4">
        <div>
          <label className="label">Email</label>
          <input className="input" value={email} onChange={(e) => setEmail(e.target.value)}
                 onKeyDown={(e) => e.key === 'Enter' && submit()} />
        </div>
        {mode === 'register' && (
          <div className="animate-fade-up">
            <label className="label">Tên hiển thị</label>
            <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
        )}
        <div>
          <label className="label">Mật khẩu</label>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                 onKeyDown={(e) => e.key === 'Enter' && submit()} />
        </div>

        <button className="btn-primary w-full" disabled={loading} onClick={submit}>
          {loading && <span className="btn-spinner" />}
          {loading ? 'Đang xử lý' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
        </button>

        {error && (
          <div className="rounded-xl bg-[rgb(var(--critical)/0.1)] p-3.5 text-xs text-critical-400">{error}</div>
        )}

        <button
          className="w-full text-center text-xs text-slate-500 transition-colors hover:text-white"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
        >
          {mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}
        </button>
      </div>

      <div className="relative mt-10 overflow-hidden rounded-2xl bg-banana-soft p-5">
        <Banana
          size={120}
          tone="solid"
          className="pointer-events-none absolute -right-7 -top-7 rotate-[22deg] text-[rgb(var(--banana))] opacity-35"
        />
        <div className="eyebrow relative !text-[rgb(var(--banana-text))]">Tài khoản demo</div>
        <ul className="relative mt-3 space-y-1.5 font-mono text-2xs text-slate-400">
          <li>admin@trustlens.demo</li>
          <li>analyst@trustlens.demo</li>
          <li>demo@trustlens.demo</li>
        </ul>
        <p className="relative mt-3 font-mono text-2xs text-slate-500">Mật khẩu: TrustLens#2026</p>
      </div>
    </div>
  );
}
