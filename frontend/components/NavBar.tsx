'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clearSession, currentUser } from '@/lib/api';
import PendingRequests from './PendingRequests';
import ThemeToggle from './ThemeToggle';
import { BananaMark } from './Banana';
import Icon from './Icon';

const LINKS = [
  { href: '/transfer', label: 'Chuyển tiền' },
  { href: '/scanner', label: 'Kiểm tra' },
  { href: '/assistant', label: 'Trợ lý AI' },
  { href: '/history', label: 'Lịch sử' },
  { href: '/academy', label: 'Học an toàn' },
];

/** Top bar. On phones it is only brand + account; navigation lives in BottomNav. */
export default function NavBar() {
  const pathname = usePathname();
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    setUser(currentUser());
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-[rgb(var(--line)/0.06)] bg-ink-900/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4 sm:px-8 md:h-16 lg:gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <BananaMark size={32} />
          <span className="leading-tight">
            <span className="block text-[15px] font-bold tracking-tight text-white">An Tâm AI</span>
            <span className="block text-[11px] font-medium text-slate-500">Giải pháp cho Ví MoMo</span>
          </span>
        </Link>

        <nav className="hidden flex-1 items-center gap-1 md:flex" aria-label="Điều hướng chính">
          {LINKS.map((l) => {
            const active = pathname.startsWith(l.href);
            /* /transfer sends signed-out visitors home, so pointing a nav tab at
               it would just bounce them. Offer the login they actually need. */
            const gated = l.href === '/transfer' && !user;
            return (
              <Link
                key={l.href}
                href={gated ? '/login' : l.href}
                onClick={() => {
                  if (gated)
                    try { sessionStorage.setItem('antam_after_login', '/transfer'); } catch { /* navigation still works */ }
                }}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap rounded-full px-3 py-2 text-sm transition-colors duration-150 ${
                  active
                    ? 'bg-momo-soft font-semibold text-momo-text'
                    : 'font-medium text-slate-400 hover:bg-ink-850 hover:text-white'
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <PendingRequests />
          <ThemeToggle />
          {user ? (
            <button
              className="grid h-10 w-10 place-items-center whitespace-nowrap rounded-full text-slate-500 transition-colors hover:bg-ink-850 hover:text-white md:w-auto md:px-3 md:text-sm md:font-medium"
              onClick={() => {
                clearSession();
                setUser(null);
              }}
              aria-label="Đăng xuất"
            >
              <Icon name="logout" size={20} className="md:hidden" />
              <span className="hidden md:inline">Đăng xuất</span>
            </button>
          ) : (
            <Link
              href="/login"
              className="grid h-10 w-10 place-items-center whitespace-nowrap rounded-full text-slate-500 transition-colors hover:bg-ink-850 hover:text-white md:w-auto md:px-3 md:text-sm md:font-medium"
              aria-label="Đăng nhập"
            >
              <Icon name="user" size={20} className="md:hidden" />
              <span className="hidden md:inline">Đăng nhập</span>
            </Link>
          )}
          <Link href="/scanner" className="btn-primary hidden !min-h-[40px] whitespace-nowrap !px-4 !text-sm md:inline-flex">
            Kiểm tra ngay
          </Link>
        </div>
      </div>
    </header>
  );
}
