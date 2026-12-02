'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clearSession, currentUser } from '@/lib/api';
import PendingRequests from './PendingRequests';
import ThemeToggle from './ThemeToggle';
import { BananaMark } from './Banana';

const LINKS = [
  { href: '/transfer', label: 'Chuyển tiền' },
  { href: '/verification/new', label: 'Xác minh' },
  { href: '/scanner', label: 'Kiểm tra' },
  { href: '/history', label: 'Lịch sử' },
  { href: '/academy', label: 'Học an toàn' },
];

export default function NavBar() {
  const pathname = usePathname();
  const [user, setUser] = useState<any>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setUser(currentUser());
    setOpen(false);
  }, [pathname]);

  return (
    <header className="sticky top-0 z-50 border-b border-[rgb(var(--line)/0.08)] bg-ink-950/90 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-6 px-5 py-4 sm:px-8">
        <Link href="/" className="group flex shrink-0 items-center gap-2.5">
          <BananaMark size={28} className="transition-transform duration-300 group-hover:-rotate-12" />
          <span className="text-[15px] font-semibold tracking-tight text-white">An Tâm AI</span>
        </Link>

        <nav className="hidden flex-1 items-center gap-7 md:flex">
          {LINKS.map((l) => {
            const active = pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`relative py-1 text-sm transition-colors ${
                  active ? 'text-white' : 'text-slate-500 hover:text-white'
                }`}
              >
                {l.label}
                {active && (
                  <span className="absolute -bottom-0.5 left-0 h-[2px] w-full rounded-full bg-banana" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          <PendingRequests />
          <ThemeToggle />
          {user ? (
            <button
              className="hidden text-sm text-slate-500 transition-colors hover:text-white sm:block"
              onClick={() => {
                clearSession();
                setUser(null);
              }}
            >
              Đăng xuất
            </button>
          ) : (
            <Link href="/login" className="hidden text-sm text-slate-500 transition-colors hover:text-white sm:block">
              Đăng nhập
            </Link>
          )}
          <Link href="/scanner" className="btn-primary !px-4 !py-2 !text-[13px]">
            Kiểm tra ngay
          </Link>
          <button
            className="grid h-11 w-11 place-items-center md:hidden"
            onClick={() => setOpen(!open)}
            aria-label="Menu"
          >
            <span className="relative block h-3 w-4 text-slate-400">
              <span
                className={`absolute left-0 h-[1.5px] w-4 rounded bg-current transition-all duration-300 ${
                  open ? 'top-1.5 rotate-45' : 'top-0'
                }`}
              />
              <span
                className={`absolute left-0 top-1.5 h-[1.5px] w-4 rounded bg-current transition-opacity duration-200 ${
                  open ? 'opacity-0' : 'opacity-100'
                }`}
              />
              <span
                className={`absolute left-0 h-[1.5px] w-4 rounded bg-current transition-all duration-300 ${
                  open ? 'top-1.5 -rotate-45' : 'top-3'
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      <div
        className={`overflow-hidden border-t border-[rgb(var(--line)/0.08)] transition-all duration-300 md:hidden ${
          open ? 'max-h-80' : 'max-h-0'
        }`}
      >
        <nav className="px-5 py-3">
          {[...LINKS, { href: '/admin', label: 'Quản trị' }, { href: '/login', label: 'Đăng nhập' }].map(
            (l) => (
              <Link
                key={l.href}
                href={l.href}
                className="block py-2.5 text-sm text-slate-400 transition-colors hover:text-white"
              >
                {l.label}
              </Link>
            ),
          )}
        </nav>
      </div>
    </header>
  );
}
