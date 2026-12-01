import Link from 'next/link';
import Banana, { BananaMark } from './Banana';

export default function Footer() {
  return (
    <footer className="border-t border-[rgb(var(--line)/0.08)]">
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <BananaMark size={24} />
            <span className="text-sm font-medium text-white">TrustLens</span>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-500">
            <Link href="/scanner" className="transition-colors hover:text-white">Kiểm tra</Link>
            <Link href="/intelligence" className="transition-colors hover:text-white">Dữ liệu</Link>
            <Link href="/community" className="transition-colors hover:text-white">Cộng đồng</Link>
            <a href="/docs" className="transition-colors hover:text-white">API</a>
          </nav>
        </div>

        <div className="my-7 flex items-center gap-3">
          <span className="hairline flex-1" />
          <Banana size={16} className="shrink-0 opacity-50" />
          <span className="hairline flex-1" />
        </div>

        <p className="max-w-3xl text-xs leading-relaxed text-slate-500">
          TrustLens hỗ trợ cảnh báo, không thay thế kênh xác minh chính thức của ngân hàng hoặc cơ quan
          chức năng. Điểm rủi ro là chỉ số nội bộ, không phải xác suất lừa đảo.{' '}
          <span className="text-slate-400">Không tìm thấy dữ liệu không có nghĩa là an toàn.</span>
        </p>
        <p className="mt-3 text-xs text-slate-500">
          Báo cáo lừa đảo: tổng đài <span className="text-slate-300">156</span> ·{' '}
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
