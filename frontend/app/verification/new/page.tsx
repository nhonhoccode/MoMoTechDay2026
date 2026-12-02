'use client';

/**
 * Retired screen.
 *
 * Creating a verification used to live here, which meant jumping between three
 * different layouts in one flow. It now happens inside /transfer, so this route
 * only forwards — old links and bookmarks keep working instead of 404ing.
 */

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function CreateSessionMoved() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/transfer');
  }, [router]);
  return <p className="py-10 text-center text-sm text-slate-500">Đang chuyển tới màn chuyển tiền…</p>;
}
