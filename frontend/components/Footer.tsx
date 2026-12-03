import Link from 'next/link';
import { BananaMark } from './Banana';

const LINKS = [
  { href: '/scanner', label: 'Kiểm tra' },
  { href: '/academy', label: 'Học an toàn' },
  { href: '/community', label: 'Cộng đồng' },
  { href: '/intelligence', label: 'Dữ liệu' },
  { href: '/privacy', label: 'Quyền riêng tư' },
];

export default function Footer() {
  return (
    <footer className="border-t border-[rgb(var(--line)/0.06)] bg-ink-900">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <BananaMark size={28} />
            <span className="leading-tight">
              <span className="block text-sm font-bold text-white">An Tâm AI</span>
              <span className="block text-xs text-slate-500">Xác minh trước, chuyển tiền sau</span>
            </span>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-500">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="transition-colors hover:text-white">
                {l.label}
              </Link>
            ))}
            <a href="/docs" className="transition-colors hover:text-white">API</a>
          </nav>
        </div>

        <hr className="hairline my-6" />

        {/* Kept deliberately: this is the product's actual claim about its own
            limits, not marketing copy. */}
        <p className="max-w-2xl text-xs leading-relaxed text-slate-500">
          Công cụ hỗ trợ cảnh báo, không thay thế kênh xác minh chính thức.{' '}
          <span className="text-slate-400">Không tìm thấy dữ liệu không có nghĩa là an toàn.</span>
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Báo cáo lừa đảo: <span className="font-semibold text-slate-300">156</span> ·{' '}
          <span className="font-semibold text-slate-300">5656</span> ·{' '}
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
