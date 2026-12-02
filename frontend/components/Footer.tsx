import Link from 'next/link';
import { BananaMark } from './Banana';

export default function Footer() {
  return (
    <footer className="border-t border-[rgb(var(--line)/0.08)]">
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <BananaMark size={24} />
            <span className="text-sm font-medium text-white">An Tâm AI</span>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-500">
            <Link href="/scanner" className="transition-colors hover:text-white">Kiểm tra</Link>
            <Link href="/intelligence" className="transition-colors hover:text-white">Dữ liệu</Link>
            <Link href="/community" className="transition-colors hover:text-white">Cộng đồng</Link>
            <a href="/docs" className="transition-colors hover:text-white">API</a>
          </nav>
        </div>

        <hr className="hairline my-7" />

        {/* Kept deliberately: this is the product's actual claim about its own
            limits, not marketing copy. Tightened, not removed. */}
        <p className="max-w-2xl text-xs leading-relaxed text-slate-500">
          Công cụ hỗ trợ cảnh báo, không thay thế kênh xác minh chính thức.{' '}
          <span className="text-slate-400">Không tìm thấy dữ liệu không có nghĩa là an toàn.</span>
        </p>
        <p className="mt-2.5 text-xs text-slate-500">
          Báo cáo lừa đảo: <span className="text-slate-300">156</span> ·{' '}
          <span className="text-slate-300">5656</span> ·{' '}
          <a
            href="https://canhbao.khonggianmang.vn/"
            target="_blank"
            rel="noreferrer noopener"
            className="transition-colors hover:text-white"
          >
            canhbao.khonggianmang.vn
          </a>
        </p>
      </div>
    </footer>
  );
}
