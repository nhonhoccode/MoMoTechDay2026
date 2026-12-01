'use client';

import { useEffect, useState } from 'react';
import Banana from './Banana';

const STEPS = ['Chuẩn hóa nội dung', 'Đối chiếu dấu hiệu', 'Mô hình phân loại', 'Tra cứu dữ liệu', 'Tổng hợp'];

export default function ScanProgress() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 380);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="panel-pad animate-fade-in">
      <div className="flex items-center gap-3">
        <Banana size={22} className="shrink-0 animate-blink" />
        <span className="text-sm text-slate-400">{STEPS[step]}…</span>
      </div>
      <div className="mt-4 h-[3px] w-full overflow-hidden rounded-full bg-[rgb(var(--line)/0.08)]">
        <div
          className="h-full rounded-full bg-banana transition-all duration-500 ease-out"
          style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
        />
      </div>
    </div>
  );
}
