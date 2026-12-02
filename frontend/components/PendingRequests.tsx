'use client';

/**
 * Shows the logged-in user that someone is waiting on their answer.
 *
 * Without this the recipient would have to go hunting through history, which
 * defeats the point of delivering the request to their account in the first
 * place. One pending request links straight to it; several link to the list.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiGet, currentUser } from '@/lib/api';

type Item = { id: string; kind: string; status: string; role?: string; title: string };

export default function PendingRequests() {
  const pathname = usePathname();
  const [pending, setPending] = useState<Item[]>([]);

  useEffect(() => {
    let live = true;
    async function load() {
      if (!currentUser()) {
        if (live) setPending([]);
        return;
      }
      try {
        const r = await apiGet<{ items: Item[] }>('/history?limit=30');
        if (!live) return;
        // "OPEN" on a session I receive means my answer has not been sent yet.
        setPending(
          (r.items || []).filter(
            (i) => i.kind === 'session' && i.role === 'recipient' && i.status === 'OPEN',
          ),
        );
      } catch {
        if (live) setPending([]);
      }
    }
    load();
    const poll = setInterval(load, 20000);
    return () => {
      live = false;
      clearInterval(poll);
    };
  }, [pathname]);

  if (!pending.length) return null;

  const href = pending.length === 1 ? `/verification/${pending[0].id}` : '/history';

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2 rounded-full bg-banana px-3 py-1.5 text-2xs font-medium text-[#1A1814] transition-opacity hover:opacity-85"
      title={
        pending.length === 1
          ? `Yêu cầu xác minh từ phiên "${pending[0].title}" đang chờ anh/chị trả lời`
          : `${pending.length} yêu cầu đang chờ anh/chị trả lời`
      }
    >
      <span className="h-1.5 w-1.5 animate-blink rounded-full bg-[#1A1814]" />
      Cần trả lời
      {pending.length > 1 && <span className="tabular-nums">({pending.length})</span>}
    </Link>
  );
}
