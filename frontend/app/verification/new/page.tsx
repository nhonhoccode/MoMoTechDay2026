'use client';

/** Retired screen. Creating a verification lives in /transfer; this only forwards old links. */

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function CreateSessionMoved() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/transfer');
  }, [router]);
  return <p className="py-10 text-center text-sm text-slate-500">Đang chuyển tới màn chuyển tiền…</p>;
}
