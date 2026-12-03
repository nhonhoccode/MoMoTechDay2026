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
import { PENDING_CHANGED } from '@/lib/verification';

type Item = { id: string; kind: string; status: string; role?: string; title: string };

export default function PendingRequests() {
  const pathname = usePathname();
  const [pending, setPending] = useState<Item[]>([]);
  const [replies, setReplies] = useState<Item[]>([]);

  useEffect(() => {
    let live = true;
    async function load() {
      if (!currentUser()) {
        if (live) {
          setPending([]);
          setReplies([]);
        }
        return;
      }
      try {
        const r = await apiGet<{ items: Item[] }>('/history?limit=30');
        if (!live) return;
        // Two different things need attention, and they are not the same job:
        //  - as recipient, a session still OPEN is waiting for my answer
        //  - as sender, SUBMITTED / REVIEW_READY means a reply came back and
        //    only I can approve or reject it.
        const items = r.items || [];
        setPending(
          items.filter(
            (i) => i.kind === 'session' && i.role === 'recipient' && i.status === 'OPEN',
          ),
        );
        setReplies(
          items.filter(
            (i) =>
              i.kind === 'session' &&
              i.role === 'sender' &&
              (i.status === 'SUBMITTED' || i.status === 'REVIEW_READY'),
          ),
        );
      } catch {
        if (live) {
          setPending([]);
          setReplies([]);
        }
      }
    }
    load();
    const poll = setInterval(load, 20000);
    // Answering or deciding changes what is pending but not the URL, so the
    // badge would otherwise sit there stale for up to a poll interval.
    window.addEventListener(PENDING_CHANGED, load);
    return () => {
      live = false;
      clearInterval(poll);
      window.removeEventListener(PENDING_CHANGED, load);
    };
  }, [pathname]);

  if (!pending.length && !replies.length) return null;

  const badge = (
    items: Item[],
    text: string,
    title: (n: number, first: Item) => string,
  ) => (
    <Link
      href={items.length === 1 ? `/verification/${items[0].id}` : '/history'}
      className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-momo px-3 py-1.5 text-xs font-semibold text-white transition-transform duration-150 active:scale-95"
      title={title(items.length, items[0])}
    >
      <span className="h-1.5 w-1.5 animate-blink rounded-full bg-white" />
      {text}
      {items.length > 1 && <span className="tabular-nums">({items.length})</span>}
    </Link>
  );

  return (
    <span className="flex shrink-0 items-center gap-2">
      {!!replies.length &&
        badge(replies, 'Có phản hồi', (n, first) =>
          n === 1
            ? `"${first.title}" đã trả lời — xem để chấp thuận hoặc từ chối`
            : `${n} phiên đã có phản hồi, chờ anh/chị quyết định`,
        )}
      {!!pending.length &&
        badge(pending, 'Cần trả lời', (n, first) =>
          n === 1
            ? `Yêu cầu xác minh từ phiên "${first.title}" đang chờ anh/chị trả lời`
            : `${n} yêu cầu đang chờ anh/chị trả lời`,
        )}
    </span>
  );
}
