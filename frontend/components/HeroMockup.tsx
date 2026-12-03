import Icon from './Icon';

/**
 * Product visuals built from the same tokens as the UI — no stock photos, no
 * screenshots to go stale. Each one shows the product doing its actual job.
 */

const SIGNALS = [
  'Yêu cầu cung cấp mã OTP',
  'Đe dọa khóa tài khoản',
  'Tên miền giả mạo ngân hàng',
];

/** Scanner: a suspicious SMS and the verdict An Tâm gives it. */
export default function HeroMockup() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="panel overflow-hidden p-3 shadow-lift">
        <div className="rounded-xl bg-ink-850 p-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[rgb(var(--line)/0.08)] text-slate-400">
              <Icon name="message" size={15} />
            </span>
            <span className="text-sm font-semibold text-paper">VCB</span>
            <span className="ml-auto text-xs text-slate-500">09:41</span>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-slate-300">
            Tài khoản của quý khách sẽ bị khóa trong 24h. Vui lòng đăng nhập tại{' '}
            <span className="break-all font-semibold text-[rgb(var(--critical-text))]">vcb-capnhat.top</span>{' '}
            để xác thực.
          </p>
        </div>

        <div className="mt-3 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-1">
              <span className="font-display text-3xl font-bold tabular-nums text-white">74</span>
              <span className="text-xs text-slate-500">/100</span>
            </div>
            <span className="chip-alert">Rủi ro cao</span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[rgb(var(--line)/0.08)]">
            <div className="h-full w-[74%] rounded-full bg-alert-500" />
          </div>
          <ul className="mt-4 space-y-2.5">
            {SIGNALS.map((s) => (
              <li key={s} className="flex items-start gap-2 text-[13px] text-slate-400">
                <Icon name="alert" size={15} className="mt-0.5 shrink-0 text-[rgb(var(--alert-text))]" />
                {s}
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-lg bg-ink-850 px-3 py-2.5 text-xs leading-relaxed text-slate-500">
            Ngân hàng không bao giờ yêu cầu mã OTP. Hãy gọi tổng đài in trên thẻ để xác minh.
          </p>
        </div>
      </div>
    </div>
  );
}

/** A verification session waiting for the sender's decision. */
export function SessionMockup() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="panel p-5 shadow-lift">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-slate-500">Phiên xác minh</span>
          <span className="chip-caution">Chờ quyết định</span>
        </div>

        <p className="mt-3 font-display text-[28px] font-bold tabular-nums text-white">15.000.000đ</p>
        <p className="mt-0.5 text-sm text-slate-500">Người nhận: Nguyễn Văn A</p>

        <ul className="mt-5 space-y-3 border-t border-[rgb(var(--line)/0.07)] pt-4">
          <li className="flex items-start gap-2.5 text-[13px] text-slate-400">
            <Icon name="check" size={16} className="mt-px shrink-0 text-[rgb(var(--green-text))]" />
            Người nhận đã trả lời câu hỏi xác minh
          </li>
          <li className="flex items-start gap-2.5 text-[13px] text-slate-400">
            <Icon name="alert" size={16} className="mt-px shrink-0 text-[rgb(var(--alert-text))]" />
            Số tài khoản khác với lần chuyển trước
          </li>
          <li className="flex items-start gap-2.5 text-[13px] text-slate-400">
            <Icon name="alert" size={16} className="mt-px shrink-0 text-[rgb(var(--alert-text))]" />
            Chưa xác minh qua kênh độc lập
          </li>
        </ul>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <span className="btn-ghost pointer-events-none !min-h-[42px] !text-sm">Không chuyển</span>
          <span className="btn-primary pointer-events-none !min-h-[42px] !text-sm">Chuyển khoản</span>
        </div>
      </div>
    </div>
  );
}

/**
 * The pitch in one picture: the moment before "Chuyển tiền" inside a MoMo-style
 * transfer screen, with An Tâm stepping in. Always drawn light — it depicts a
 * phone screen, not this page — so it uses literal colours, not theme tokens.
 */
export function TransferGuardMockup() {
  return (
    <div className="relative mx-auto w-[296px] sm:w-[312px]">
      <div className="rounded-[2.6rem] bg-[#16101a] p-2.5 shadow-float ring-1 ring-paper/10">
        <div className="overflow-hidden rounded-[2.1rem] bg-[#F4F5F7] text-[#1E1E22]">
          <div
            className="px-5 pb-12 pt-3 text-paper"
            style={{ background: 'linear-gradient(135deg, #8f0057 0%, #a50064 42%, #c81a7f 100%)' }}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span>9:41</span>
              <span className="flex items-center gap-1" aria-hidden>
                <span className="h-2 w-3 rounded-[2px] border border-paper/90" />
              </span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Icon name="chevronLeft" size={20} strokeWidth={2} />
              <span className="text-[15px] font-semibold">Chuyển tiền</span>
            </div>
          </div>

          <div className="-mt-9 space-y-2.5 px-3 pb-4">
            <div className="rounded-2xl bg-paper p-3.5 shadow-[0_1px_2px_rgb(17_17_26/0.05)]">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#FFE9DC] text-sm font-bold text-[#A82E14]">
                  S
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">Shop bán iPhone</span>
                  <span className="block truncate text-[11px] text-[#6B6E75]">Ngân hàng C · •••• 2056</span>
                </span>
                <span className="rounded-full bg-[#FDECF5] px-2 py-1 text-[10px] font-semibold text-[#A50064]">
                  Lần đầu
                </span>
              </div>
              <div className="mt-3 border-t border-[#EEEFF2] pt-3">
                <span className="block text-[11px] text-[#6B6E75]">Số tiền</span>
                <span className="block font-display text-2xl font-bold tabular-nums">15.000.000đ</span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#F6C9DF] bg-paper p-3.5">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#FDECF5] text-[#A50064]">
                  <Icon name="shield" size={16} strokeWidth={1.8} />
                </span>
                <span className="text-[13px] font-bold">An Tâm AI</span>
                <span className="ml-auto rounded-full bg-[#FEF6CC] px-2 py-1 text-[10px] font-semibold text-[#8A6200]">
                  Nên xác minh
                </span>
              </div>
              <p className="mt-2.5 text-[12px] leading-relaxed text-[#45474B]">
                Người nhận lần đầu, số tiền lớn. Hỏi một câu chỉ người thật mới trả lời được — trước khi chuyển.
              </p>
            </div>

            <div className="grid h-11 place-items-center rounded-xl bg-[#A50064] text-[13px] font-semibold text-paper">
              Gửi câu hỏi xác minh
            </div>
            <div className="grid h-9 place-items-center text-[12px] font-medium text-[#6B6E75]">
              Tôi tin người này, chuyển luôn
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
