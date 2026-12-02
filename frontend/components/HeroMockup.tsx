import Icon from './Icon';

/**
 * The hero visual: the product doing its job, not a stock photo of a desk.
 *
 * Built from the same tokens as the rest of the UI, so it re-themes with the
 * page, stays crisp at any density, and carries no stock-image licence. It also
 * says what the product *is* in one glance, which a photograph of a laptop
 * cannot do.
 */

const SIGNALS = [
  'Yêu cầu cung cấp mã OTP',
  'Đe dọa khóa tài khoản',
  'Tên miền giả mạo ngân hàng',
];

export default function HeroMockup() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      {/* soft brand glow behind the device */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-10 -z-10 rounded-full opacity-60 blur-3xl"
        style={{
          background:
            'radial-gradient(60% 60% at 50% 40%, rgb(var(--momo) / 0.28), transparent 70%)',
        }}
      />

      <div className="overflow-hidden rounded-[2rem] border border-[rgb(var(--line)/0.12)] bg-ink-900 p-3 shadow-float">
        {/* --- incoming message --- */}
        <div className="rounded-[1.4rem] bg-ink-850 p-4">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-momo text-[rgb(var(--on-accent))]">
              <Icon name="message" size={14} />
            </span>
            <span className="text-xs font-medium text-white">VCB</span>
            <span className="ml-auto font-mono text-2xs text-slate-600">09:41</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-300">
            Tài khoản của quý khách sẽ bị khóa trong 24h. Vui lòng đăng nhập tại{' '}
            <span className="break-all font-mono text-[rgb(var(--critical-text))]">
              vcb-capnhat.top
            </span>{' '}
            để xác thực.
          </p>
        </div>

        {/* --- verdict --- */}
        <div className="mt-3 rounded-[1.4rem] bg-ink-850 p-4">
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-1.5">
              <span className="display text-3xl tabular-nums text-white">74</span>
              <span className="text-2xs text-slate-500">/100</span>
            </div>
            <span className="text-xs font-medium text-alert-400">Rủi ro cao</span>
          </div>

          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[rgb(var(--line)/0.1)]">
            <div className="h-full w-[74%] rounded-full bg-alert-500" />
          </div>

          <ul className="mt-4 space-y-2">
            {SIGNALS.map((s) => (
              <li key={s} className="flex items-start gap-2 text-2xs text-slate-400">
                <Icon
                  name="alert"
                  size={13}
                  className="mt-px shrink-0 text-[rgb(var(--alert-text))]"
                />
                {s}
              </li>
            ))}
          </ul>

          <p className="mt-4 border-t border-[rgb(var(--line)/0.08)] pt-3 text-2xs leading-relaxed text-slate-500">
            Ngân hàng không bao giờ yêu cầu mã OTP. Hãy gọi tổng đài in trên thẻ để xác minh.
          </p>
        </div>
      </div>
    </div>
  );
}

/** The other half of the product: a verification session awaiting a decision. */
export function SessionMockup() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-10 -z-10 rounded-full opacity-50 blur-3xl"
        style={{
          background:
            'radial-gradient(60% 60% at 50% 50%, rgb(var(--momo) / 0.22), transparent 70%)',
        }}
      />

      <div className="rounded-[1.6rem] border border-[rgb(var(--line)/0.12)] bg-ink-900 p-5 shadow-lift">
        <div className="flex items-center justify-between">
          <span className="eyebrow !text-slate-500">Phiên xác minh</span>
          <span className="chip-caution">Chờ quyết định</span>
        </div>

        <p className="display mt-3 text-2xl tabular-nums text-white">15.000.000đ</p>
        <p className="mt-1 text-xs text-slate-500">Người nhận: Nguyễn Văn A</p>

        <ul className="mt-5 space-y-2.5 border-t border-[rgb(var(--line)/0.08)] pt-4">
          <li className="flex items-start gap-2 text-2xs text-slate-400">
            <Icon name="check" size={13} className="mt-px shrink-0 text-[rgb(var(--green-text))]" />
            Đã trả lời 3/3 câu hỏi tình huống
          </li>
          <li className="flex items-start gap-2 text-2xs text-slate-400">
            <Icon name="alert" size={13} className="mt-px shrink-0 text-[rgb(var(--alert-text))]" />
            Số tài khoản khác với lần chuyển trước
          </li>
          <li className="flex items-start gap-2 text-2xs text-slate-400">
            <Icon name="alert" size={13} className="mt-px shrink-0 text-[rgb(var(--alert-text))]" />
            Chưa xác minh qua kênh độc lập
          </li>
        </ul>

        <div className="mt-5 flex gap-2">
          <span className="btn-primary pointer-events-none !px-4 !py-2 !text-xs">Chấp thuận</span>
          <span className="btn-ghost pointer-events-none !px-4 !py-2 !text-xs">Từ chối</span>
        </div>
      </div>
    </div>
  );
}
