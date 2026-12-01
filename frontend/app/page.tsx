import Link from 'next/link';
import Banana from '@/components/Banana';
import Reveal from '@/components/Reveal';

const CHECKS = [
  { n: '01', title: 'Tin nhắn', body: 'SMS, email, tin tuyển dụng.' },
  { n: '02', title: 'Đường dẫn', body: 'Kiểm tra an toàn phía máy chủ.' },
  { n: '03', title: 'Số điện thoại', body: 'Báo cáo từ cộng đồng.' },
  { n: '04', title: 'Ảnh chụp', body: 'Đọc chữ trong ảnh bằng OCR.' },
];

const STEPS = [
  {
    n: '01',
    title: 'Dán nội dung',
    body: 'Tin nhắn, link, số điện thoại hoặc ảnh chụp màn hình. Không cần đăng nhập.',
  },
  {
    n: '02',
    title: 'AI phân tích',
    body: 'Bốn tầng: dấu hiệu ngôn ngữ, mô hình phân loại, dữ liệu mối đe dọa, rồi tổng hợp.',
  },
  {
    n: '03',
    title: 'Nhận lời giải thích',
    body: 'Phát hiện dấu hiệu gì, bằng chứng từ đâu, và bạn nên làm gì tiếp theo.',
  },
];

export default function Home() {
  return (
    <div className="space-y-28 sm:space-y-36">
      {/* ---------------- Hero ---------------- */}
      <section className="grid items-center gap-12 pt-4 lg:grid-cols-2 lg:gap-16 lg:pt-10">
        <div className="animate-fade-up">
          <p className="eyebrow">Chống lừa đảo trực tuyến</p>
          <h1 className="display mt-5 text-balance text-[2.6rem] leading-[1.12] sm:text-6xl">
            Kiểm tra trước khi <span className="mark">tin</span>.
          </h1>
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-slate-400">
            Dán một tin nhắn hay đường dẫn đáng ngờ. TrustLens chỉ ra dấu hiệu lừa đảo, nguồn bằng
            chứng, và việc bạn nên làm — trong chưa tới một giây.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/scanner" className="btn-primary">
              Kiểm tra miễn phí
            </Link>
            <Link href="/dashboard" className="btn-ghost">
              Xem thống kê
            </Link>
          </div>
        </div>

        <div className="animate-scale-in delay-100 relative">
          <Banana
            size={78}
            className="absolute -left-5 -top-7 z-10 rotate-[18deg] drop-shadow-sm sm:-left-8 sm:-top-9"
          />
          <div className="relative overflow-hidden rounded-3xl">
            <img
              src="/img/hero-security.jpg"
              alt="Điện thoại hiển thị biểu tượng khóa bảo mật trên nền vàng"
              className="aspect-[4/3] w-full object-cover"
              loading="eager"
            />
          </div>
        </div>
      </section>

      {/* ---------------- What you can check ---------------- */}
      <section>
        <Reveal>
          <p className="eyebrow">Kiểm tra được gì</p>
        </Reveal>
        <div className="mt-8 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
          {CHECKS.map((c, i) => (
            <Reveal key={c.title} delay={i * 70}>
              <div className="border-t border-[rgb(var(--line)/0.12)] pt-5">
                <div className="flex items-center gap-2">
                  <Banana size={18} className="shrink-0" />
                  <span className="font-mono text-2xs text-slate-600">{c.n}</span>
                </div>
                <h3 className="mt-2.5 text-base font-medium text-white">{c.title}</h3>
                <p className="mt-1.5 text-sm text-slate-500">{c.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <Reveal>
          <div className="overflow-hidden rounded-3xl">
            <img
              src="/img/people-yellow.jpg"
              alt="Người dùng máy tính xách tay"
              className="aspect-[4/5] w-full object-cover sm:aspect-[4/3] lg:aspect-[4/5]"
              loading="lazy"
            />
          </div>
        </Reveal>

        <div>
          <Reveal>
            <p className="eyebrow">Cách hoạt động</p>
            <h2 className="section-title mt-4">Ba bước, không cần cài gì</h2>
          </Reveal>
          <div className="mt-8 space-y-7">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 90}>
                <div className="flex gap-5">
                  <span className="mt-0.5 font-mono text-2xs text-slate-600">{s.n}</span>
                  <div>
                    <h3 className="text-base font-medium text-white">{s.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{s.body}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Principle ---------------- */}
      <Reveal>
        <section className="relative overflow-hidden rounded-3xl bg-banana-soft px-8 py-12 sm:px-14 sm:py-16">
          <Banana
            size={300}
            tone="solid"
            className="pointer-events-none absolute -right-16 -top-16 rotate-[25deg] text-[rgb(var(--banana))] opacity-30 sm:-right-10"
          />
          <p className="eyebrow relative !text-[rgb(var(--banana-text))]">Nguyên tắc</p>
          <blockquote className="display relative mt-5 max-w-2xl text-balance text-2xl leading-snug sm:text-3xl">
            Khi chưa có bằng chứng, TrustLens nói “chưa đủ bằng chứng” — chứ không nói “an toàn”.
          </blockquote>
          <p className="relative mt-6 max-w-xl text-sm leading-relaxed text-slate-400">
            Mỗi điểm rủi ro đều gắn với một bằng chứng cụ thể, có tên và có nguồn. Nguồn dữ liệu nào
            chưa kiểm tra được, hệ thống nói thẳng thay vì bỏ qua.
          </p>
        </section>
      </Reveal>

      {/* ---------------- CTA ---------------- */}
      <Reveal>
        <section className="grid items-center gap-10 border-t border-[rgb(var(--line)/0.12)] pt-14 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
          <div>
            <Banana size={40} className="mb-5 -rotate-12" />
            <h2 className="display text-3xl leading-tight sm:text-4xl">
              Nghi ngờ một tin nhắn vừa nhận?
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-500">
              Mất năm giây để kiểm tra, nhưng có thể giữ lại toàn bộ số tiền trong tài khoản.
            </p>
            <Link href="/scanner" className="btn-banana mt-7">
              Kiểm tra ngay
            </Link>
          </div>
          <div className="overflow-hidden rounded-3xl">
            <img
              src="/img/desk-warm.jpg"
              alt="Bàn làm việc tối giản"
              className="aspect-[5/4] w-full object-cover"
              loading="lazy"
            />
          </div>
        </section>
      </Reveal>
    </div>
  );
}
