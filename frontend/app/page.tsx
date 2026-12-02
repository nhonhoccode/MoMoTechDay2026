import Link from 'next/link';
import HeroMockup, { SessionMockup } from '@/components/HeroMockup';
import Icon, { type IconName } from '@/components/Icon';
import Reveal from '@/components/Reveal';

// Icon + noun. The old one-line "descriptions" either restated the title
// ("Báo cáo từ cộng đồng") or said nothing a user could act on
// ("Kiểm tra an toàn phía máy chủ"), so they are gone.
const CHECKS: { icon: IconName; title: string; meta: string }[] = [
  { icon: 'message', title: 'Tin nhắn', meta: 'SMS · email · tin tuyển dụng' },
  { icon: 'link', title: 'Đường dẫn', meta: 'Tên miền · chuyển hướng' },
  { icon: 'phone', title: 'Số điện thoại', meta: 'Báo cáo cộng đồng' },
  { icon: 'image', title: 'Ảnh chụp', meta: 'OCR tiếng Việt' },
];

const STEPS = [
  {
    n: '01',
    title: 'Tạo phiên có thời hạn',
    body: 'Đăng nhập, chọn người nhận, số tiền và câu hỏi ban đầu.',
  },
  {
    n: '02',
    title: 'Nhận phản hồi và xem căn cứ',
    body: 'Người nhận trả lời qua link hoặc QR. Hệ thống phân tích điểm đáng ngờ và thông tin còn thiếu.',
  },
  {
    n: '03',
    title: 'Anh/chị quyết định',
    body: 'Xác nhận qua kênh độc lập, rồi chấp thuận hoặc từ chối phiên trước hạn.',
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
            Xác minh trước, <span className="mark">chuyển tiền sau</span>.
          </h1>
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-slate-400">
            Tạo phiên để người nhận trả lời, đối chiếu yêu cầu chuyển tiền và xem căn cứ trước khi anh/chị quyết định. Hoặc kiểm tra ngay một tin nhắn đáng ngờ.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/transfer" className="btn-primary">
              Thử luồng chuyển tiền
            </Link>
            <Link href="/scanner" className="btn-ghost">
              Kiểm tra lừa đảo
            </Link>
          </div>
          <p className="mt-3 text-2xs text-slate-500">
            Màn hình chuyển tiền là bản mô phỏng để minh họa — không có giao dịch thật.
          </p>
        </div>

        <div className="animate-scale-in delay-100">
          <HeroMockup />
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
                <Icon name={c.icon} size={22} className="text-momo-text" />
                <h3 className="mt-3 text-base font-medium text-white">{c.title}</h3>
                <p className="mt-1 text-xs text-slate-500">{c.meta}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <Reveal>
          <SessionMockup />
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
        <section className="rounded-3xl bg-momo-soft px-8 py-12 sm:px-14 sm:py-16">
          <p className="eyebrow">Nguyên tắc</p>
          <blockquote className="display mt-5 max-w-2xl text-balance text-2xl leading-snug sm:text-3xl">
            Khi chưa có bằng chứng, An Tâm AI nói “chưa đủ bằng chứng” - chứ không nói “an toàn”.
          </blockquote>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-slate-400">
            Mỗi điểm rủi ro đều gắn với một bằng chứng có tên và có nguồn.
          </p>
        </section>
      </Reveal>

      {/* ---------------- CTA ---------------- */}
      <Reveal>
        <section className="rounded-3xl border border-[rgb(var(--line)/0.1)] px-8 py-14 text-center sm:px-14">
          <h2 className="display text-balance text-3xl leading-tight sm:text-4xl">
            Nghi ngờ một tin nhắn vừa nhận?
          </h2>
          <Link href="/scanner" className="btn-primary mt-7">
            Kiểm tra ngay
          </Link>
        </section>
      </Reveal>
    </div>
  );
}
