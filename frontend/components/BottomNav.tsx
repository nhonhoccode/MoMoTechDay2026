'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { currentUser } from '@/lib/api';
import Icon, { type IconName } from './Icon';

const TABS: { href: string; label: string; icon: IconName; center?: boolean }[] = [
  { href: '/', label: 'Trang chủ', icon: 'home' },
  { href: '/transfer', label: 'Chuyển tiền', icon: 'transfer' },
  { href: '/scanner', label: 'Kiểm tra', icon: 'scan', center: true },
  { href: '/assistant', label: 'Trợ lý AI', icon: 'sparkle' },
  { href: '/history', label: 'Lịch sử', icon: 'clock' },
];

/** Phone-only tab bar: five tabs, the most-used action raised in the middle. */
export default function BottomNav() {
  const path = usePathname();
  const [signedIn, setSignedIn] = useState(true);
  useEffect(() => setSignedIn(!!currentUser()), [path]);
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  /* /transfer sends signed-out visitors home, so pointing a tab at it would just
     bounce them. Offer the login they actually need, and come back afterwards. */
  const target = (href: string) =>
    href === '/transfer' && !signedIn ? '/login' : href;
  const remember = (href: string) => () => {
    if (href === '/transfer' && !signedIn)
      try { sessionStorage.setItem('antam_after_login', '/transfer'); } catch { /* navigation still works */ }
  };

  return (
    <>
      {/* Reserves the bar's height in flow, so content never hides under it. */}
      <div aria-hidden className="tabbar-spacer h-[calc(68px+env(safe-area-inset-bottom))] md:hidden" />
      <nav
        aria-label="Điều hướng chính"
        className="tabbar pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[rgb(var(--line)/0.07)] bg-ink-900/95 backdrop-blur-md md:hidden"
      >
        <ul className="mx-auto grid h-[68px] max-w-md grid-cols-5">
          {TABS.map((t) => {
            const on = isActive(t.href);
            if (t.center)
              return (
                <li key={t.href} className="flex justify-center">
                  <Link
                    href={target(t.href)}
                    onClick={remember(t.href)}
                    aria-current={on ? 'page' : undefined}
                    className="group flex flex-col items-center"
                  >
                    <span
                      className="-mt-5 grid h-14 w-14 place-items-center rounded-full text-paper shadow-pink ring-4 ring-ink-900 transition-transform duration-150 ease-out group-active:scale-95"
                      style={{ background: 'var(--hero)' }}
                    >
                      <Icon name={t.icon} size={26} strokeWidth={1.8} />
                    </span>
                    <span
                      className={`mt-1 text-[11px] font-semibold ${on ? 'text-momo-text' : 'text-slate-500'}`}
                    >
                      {t.label}
                    </span>
                  </Link>
                </li>
              );
            return (
              <li key={t.href}>
                <Link
                  href={target(t.href)}
                  onClick={remember(t.href)}
                  aria-current={on ? 'page' : undefined}
                  className={`flex h-full flex-col items-center justify-center gap-1 transition-transform duration-150 ease-out active:scale-95 ${
                    on ? 'text-momo-text' : 'text-slate-500'
                  }`}
                >
                  <Icon name={t.icon} size={23} strokeWidth={on ? 2 : 1.6} />
                  <span className={`text-[11px] ${on ? 'font-semibold' : 'font-medium'}`}>{t.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
