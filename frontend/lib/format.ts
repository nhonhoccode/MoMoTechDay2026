export const RISK_STYLES: Record<string, { label: string; text: string; bg: string; border: string; bar: string }> = {
  low: { label: 'Rủi ro thấp', text: 'text-teal-400', bg: 'bg-teal-500/10', border: 'border-teal-500/30', bar: 'bg-teal-500' },
  moderate: { label: 'Rủi ro trung bình', text: 'text-warn-400', bg: 'bg-warn-500/10', border: 'border-warn-500/30', bar: 'bg-warn-500' },
  high: { label: 'Rủi ro cao', text: 'text-danger-400', bg: 'bg-danger-500/10', border: 'border-danger-500/30', bar: 'bg-danger-500' },
  critical: { label: 'Rủi ro nghiêm trọng', text: 'text-danger-400', bg: 'bg-danger-600/15', border: 'border-danger-500/50', bar: 'bg-danger-600' },
  insufficient_evidence: { label: 'Không đủ bằng chứng', text: 'text-slate-300', bg: 'bg-white/5', border: 'border-white/15', bar: 'bg-slate-500' },
  unknown: { label: 'Chưa xác định', text: 'text-slate-300', bg: 'bg-white/5', border: 'border-white/15', bar: 'bg-slate-500' },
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
  if (!value) return '—';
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
