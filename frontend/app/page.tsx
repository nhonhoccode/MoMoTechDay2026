import Link from 'next/link';
import HeroMockup, { SessionMockup, TransferGuardMockup } from '@/components/HeroMockup';
import Icon, { type IconName } from '@/components/Icon';
import Reveal from '@/components/Reveal';

// The MoMo home grid: every entry point one tap away, icon over a short label.
const SERVICES: { href: string; label: string; icon: IconName }[] = [
  { href: '/transfer', label: 'Chuyển tiền an toàn', icon: 'transfer' },
  { href: '/scanner?tab=message', label: 'Kiểm tra tin nhắn', icon: 'message' },
  { href: '/scanner?tab=url', label: 'Kiểm tra đường link', icon: 'link' },
  { href: '/scanner?tab=phone', label: 'Tra số điện thoại', icon: 'phone' },
  { href: '/scanner?tab=qr', label: 'Quét ảnh / QR', icon: 'qr' },
  { href: '/assistant', label: 'Trợ lý AI', icon: 'sparkle' },
  { href: '/history', label: 'Lịch sử', icon: 'clock' },
  { href: '/academy', label: 'Học an toàn', icon: 'book' },
];

const STEPS = [
  {
    title: 'Hỏi trước khi chuyển',
    body: 'Ở bước xác nhận, chọn người nhận là ai với bạn. An Tâm gợi ý một câu hỏi chỉ người thật mới trả lời được.',
  },
  {
    title: 'Người nhận trả lời một lần',
    body: 'Câu hỏi đến tài khoản của họ hoặc qua link/QR. Họ chỉ gửi được một câu trả lời, không sửa lại.',
  },
  {
    title: 'Bạn tự quyết định',
    body: 'Đọc câu trả lời, xem AI chỉ ra điểm chưa khớp, rồi chọn chuyển hoặc không. Tiền chỉ đi khi bạn bấm.',
  },
];

const CHECKS: { icon: IconName; title: string; meta: string }[] = [
  { icon: 'message', title: 'Tin nhắn', meta: 'SMS, email, tin tuyển dụng' },
  { icon: 'link', title: 'Đường dẫn', meta: 'Tên miền giả mạo, chuyển hướng' },
  { icon: 'phone', title: 'Số điện thoại', meta: 'Báo cáo từ cộng đồng' },
  { icon: 'image', title: 'Ảnh chụp, QR', meta: 'Nhận dạng chữ tiếng Việt' },
];

export default function Home() {
  return (
    <div>
      {/* ---------------- Pink hero band ---------------- */}
      <section className="hero-band relative overflow-hidden">
        {/* two soft discs — depth, not decoration you'd notice */}
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-32 h-[28rem] w-[28rem] rounded-full bg-paper/[0.06]" />
        <div aria-hidden className="pointer-events-none absolute -left-20 bottom-[-12rem] h-80 w-80 rounded-full bg-paper/[0.05]" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-28 pt-10 sm:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:pb-36 lg:pt-14">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full bg-paper/15 px-3 py-1.5 text-[13px] font-semibold">
              <Icon name="shield" size={15} strokeWidth={2} />
              Đề xuất tính năng cho Ví MoMo
            </span>
            <h1 className="mt-5 text-balance font-display text-[2.5rem] font-bold leading-[1.08] tracking-[-0.03em] text-paper sm:text-[3.5rem]">
              Xác minh trước,
              <br />
              chuyển tiền sau.
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-paper/85">
              Trước khi chuyển cho người lạ — hoặc “người quen” vừa đổi số tài khoản — An Tâm gửi một câu
              hỏi chỉ người thật mới trả lời được. Bạn đọc câu trả lời rồi tự quyết.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/transfer" className="btn-white">
                Thử luồng chuyển tiền
              </Link>
              <Link href="/scanner" className="btn-on-pink">
                Kiểm tra tin nhắn
              </Link>
            </div>
            <p className="mt-3 text-xs text-paper/75">Bản mô phỏng — không có giao dịch thật.</p>
          </div>

          <div className="hidden animate-scale-in delay-100 sm:block">
            <TransferGuardMockup />
          </div>
        </div>
      </section>

      {/* ---------------- Service grid, overlapping the band ---------------- */}
      <section className="relative mx-auto -mt-20 max-w-6xl px-4 sm:px-8 lg:-mt-24">
        <div className="panel p-4 shadow-lift sm:p-6">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-base font-bold text-white">Dịch vụ An Tâm</h2>
            <span className="text-xs text-slate-500">Kiểm tra không cần đăng nhập</span>
          </div>
          <ul className="mt-5 grid grid-cols-4 gap-x-2 gap-y-5 lg:grid-cols-8">
            {SERVICES.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="group flex flex-col items-center gap-2 rounded-xl py-1 text-center"
                >
                  <span className="tile-icon group-active:scale-95">
                    <Icon name={s.icon} size={24} strokeWidth={1.7} />
                  </span>
                  <span className="text-xs font-medium leading-snug text-slate-300 group-hover:text-white">
                    {s.label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-16 px-4 pt-14 sm:space-y-24 sm:px-8 sm:pt-20">
        {/* phones get the pitch picture here instead of in the band */}
        <section className="sm:hidden">
          <p className="eyebrow">Ngay trong màn hình chuyển tiền</p>
          <h2 className="section-title mt-2">Dừng lại một nhịp trước khi bấm chuyển</h2>
          <div className="mt-7">
            <TransferGuardMockup />
          </div>
        </section>

        {/* ---------------- How it works ---------------- */}
        <section className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <Reveal>
              <p className="eyebrow">Cách hoạt động</p>
              <h2 className="section-title mt-2">Ba bước, ngay trong luồng chuyển tiền</h2>
            </Reveal>
            <ol className="mt-7 space-y-3">
              {STEPS.map((s, i) => (
                <Reveal key={s.title} delay={[0, 60, 110][i]} as="li">
                  <div className="panel flex gap-4 p-4 sm:p-5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-momo-soft text-sm font-bold text-momo-text">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-white">{s.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-500">{s.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </ol>
          </div>
          <Reveal>
            <SessionMockup />
          </Reveal>
        </section>

        {/* ---------------- Scanner ---------------- */}
        <section className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <Reveal className="lg:order-2">
            <p className="eyebrow">Kiểm tra lừa đảo</p>
            <h2 className="section-title mt-2">Nhận tin nhắn lạ? Dán vào để kiểm tra.</h2>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-slate-500">
              Đối chiếu dấu hiệu lừa đảo phổ biến, tên miền giả mạo và báo cáo cộng đồng. Mỗi điểm rủi ro
              đi kèm căn cứ.
            </p>
            <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
              {CHECKS.map((c) => (
                <li key={c.title} className="flex items-center gap-3 rounded-xl bg-ink-900 p-3 shadow-card">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-momo-soft text-momo-text">
                    <Icon name={c.icon} size={19} strokeWidth={1.7} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white">{c.title}</span>
                    <span className="block truncate text-xs text-slate-500">{c.meta}</span>
                  </span>
                </li>
              ))}
            </ul>
            <Link href="/scanner" className="btn-primary mt-7">
              Kiểm tra ngay
            </Link>
          </Reveal>
          <Reveal className="lg:order-1">
            <HeroMockup />
          </Reveal>
        </section>

        {/* ---------------- Principle ---------------- */}
        <Reveal>
          <section className="rounded-3xl bg-momo-soft px-6 py-10 sm:px-12 sm:py-14">
            <p className="eyebrow">Nguyên tắc</p>
            <blockquote className="display mt-4 max-w-2xl text-balance text-2xl leading-snug sm:text-3xl">
              Khi chưa có bằng chứng, An Tâm AI nói “chưa đủ bằng chứng” — chứ không nói “an toàn”.
            </blockquote>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-400">
              Mỗi điểm rủi ro đều gắn với một bằng chứng có tên và có nguồn. Quyết định chuyển tiền luôn là
              của bạn.
            </p>
          </section>
        </Reveal>

        {/* ---------------- CTA ---------------- */}
        <Reveal>
          <section className="hero-band relative overflow-hidden rounded-3xl px-6 py-12 text-center sm:px-12 sm:py-14">
            <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-paper/[0.07]" />
            <h2 className="relative text-balance font-display text-[1.75rem] font-bold leading-tight text-paper sm:text-4xl">
              Sắp chuyển tiền cho người chưa chắc chắn?
            </h2>
            <p className="relative mx-auto mt-3 max-w-md text-[15px] text-paper/85">
              Gửi một câu hỏi xác minh trước. Mất một phút, có thể giữ lại cả tháng lương.
            </p>
            <div className="relative mt-7 flex flex-wrap justify-center gap-3">
              <Link href="/transfer" className="btn-white">
                Bắt đầu xác minh
              </Link>
              <Link href="/assistant" className="btn-on-pink">
                Hỏi trợ lý AI
              </Link>
            </div>
          </section>
        </Reveal>
      </div>
    </div>
  );
}
