/**
 * The risk ramp, escalating turquoise → yellow → orange → red.
 *
 * `text` steps are the contrast-checked `*-400` tokens (>= 4.5:1 on their own
 * surface in BOTH themes); `bar`/`bg` use the saturated `*-500` fills. The ramp
 * stays clear of MoMo Pink on purpose — in a scam-warning product the danger
 * colour must never be mistakable for the brand colour.
 *
 * Previously these pointed at `teal-*` / `warn-*` / `danger-*`, none of which
 * were defined in tailwind.config.ts, so every risk label rendered colourless.
 */
export const RISK_STYLES: Record<string, { label: string; text: string; bg: string; border: string; bar: string }> = {
  low: { label: 'Rủi ro thấp', text: 'text-safe-400', bg: 'bg-safe-500/10', border: 'border-safe-500/30', bar: 'bg-safe-500' },
  moderate: { label: 'Rủi ro trung bình', text: 'text-caution-400', bg: 'bg-caution-500/15', border: 'border-caution-500/40', bar: 'bg-caution-500' },
  high: { label: 'Rủi ro cao', text: 'text-alert-400', bg: 'bg-alert-500/12', border: 'border-alert-500/35', bar: 'bg-alert-500' },
  critical: { label: 'Rủi ro nghiêm trọng', text: 'text-critical-400', bg: 'bg-critical-500/15', border: 'border-critical-500/50', bar: 'bg-critical-500' },
  insufficient_evidence: { label: 'Không đủ bằng chứng', text: 'text-slate-300', bg: 'bg-[rgb(var(--line)/0.05)]', border: 'border-[rgb(var(--line)/0.15)]', bar: 'bg-slate-500' },
  unknown: { label: 'Chưa xác định', text: 'text-slate-300', bg: 'bg-[rgb(var(--line)/0.05)]', border: 'border-[rgb(var(--line)/0.15)]', bar: 'bg-slate-500' },
};

export function riskStyle(level?: string) {
  return RISK_STYLES[level || 'unknown'] || RISK_STYLES.unknown;
}

export const SOURCE_STATUS_VI: Record<string, string> = {
  available: 'Đang hoạt động',
  unconfigured: 'Chưa cấu hình API key',
  unavailable: 'Không truy cập được',
  not_applicable: 'Không áp dụng',
};

export const VERDICT_VI: Record<string, string> = {
  phishing: 'Phishing',
  malware: 'Mã độc',
  suspicious: 'Đáng ngờ',
  clean: 'Không có cảnh báo',
  no_record: 'Không có bản ghi',
  unknown: 'Không xác định',
};

export function formatDate(value?: string | null) {
  if (!value) return '-';
  try {
    return new Date(value).toLocaleString('vi-VN', { hour12: false });
  } catch {
    return value;
  }
}

export function categoryVi(cat?: string) {
  const map: Record<string, string> = {
    banking_phishing: 'Giả mạo ngân hàng',
    government_impersonation: 'Giả danh cơ quan chức năng',
    job_scam: 'Lừa đảo tuyển dụng',
    prize_scam: 'Lừa đảo trúng thưởng',
    investment_scam: 'Lừa đảo đầu tư',
    otp_scam: 'Chiếm đoạt OTP',
    fake_ecommerce: 'Mua bán giả mạo',
    spam_call: 'Cuộc gọi rác',
    phishing_url: 'URL phishing',
    malware_url: 'URL phát tán mã độc',
    suspicious_url: 'URL đáng ngờ',
    no_known_threat: 'Chưa ghi nhận mối đe dọa',
    urgency: 'Tạo áp lực thời gian',
    payment_request: 'Yêu cầu chuyển tiền',
    suspicious_link: 'Đường dẫn đáng ngờ',
    data_harvest: 'Thu thập dữ liệu cá nhân',
    manipulation: 'Thao túng tâm lý',
    fear_pressure: 'Gây sợ hãi',
    offplatform: 'Chuyển kênh liên lạc',
    normal: 'Nội dung bình thường',
    unknown: 'Chưa xác định',
    other: 'Khác',
  };
  return map[cat || 'unknown'] || cat || 'Chưa xác định';
}
