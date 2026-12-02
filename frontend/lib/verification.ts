export const STATUS: Record<string, string> = {
  DRAFT: "Bản nháp",
  OPEN: "Phòng chat đang mở",
  SUBMITTED: "Đang trò chuyện",
  REVIEW_READY: "Sẵn sàng xem xét",
  APPROVED: "Đã chấp thuận",
  REJECTED: "Đã từ chối",
  EXPIRED: "Đã hết hạn",
  CANCELLED: "Đã hủy",
};
export const FINAL = ["APPROVED", "REJECTED", "EXPIRED", "CANCELLED"];
export const RISK: Record<string, string> = {
  low: "Ít dấu hiệu rủi ro",
  suspicious: "Có điểm đáng ngờ",
  high: "Rủi ro cao",
  insufficient: "Chưa đủ thông tin",
};
export type Assessment = {
  risk_level: string;
  summary_vi: string;
  contradictions: string[];
  evidence: { quote: string; source: string }[];
  unverified_claims: string[];
  action_guidance: string[];
  limitations: string[];
  provider: string;
  model: string;
};
export type Verification = {
  id: string;
  version: number;
  messages: ChatMessage[];
  chat_sequence: number;
  has_more_messages: boolean;
  recipient_joined: boolean;
  role: "sender" | "recipient";
  recipient_label: string;
  amount_vnd: number;
  purpose: string;
  status: string;
  expires_at: string | null;
  server_now: string;
  questions: string[];
  counter_questions: string[];
  responses: Record<string, string[]>;
  two_way: boolean;
  analysis: Partial<Assessment>;
  analysis_error: string;
  analysis_running: boolean;
  identity_status: string;
  identity_note: string;
  timeline: { action: string; role: string; at: string }[];
  notice: string;
  remember_related: boolean;
  decided_at: string | null;
  decided_by: string | null;
};
export const money = (n: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(
    n,
  );
export const date = (s: string) => new Date(s).toLocaleString("vi-VN");

export type ChatMessage = {
  id: string;
  sequence: number;
  client_message_id: string;
  sender_role: "sender" | "recipient";
  content: string;
  created_at: string;
};
export type PendingMessage = {
  client_message_id: string;
  content: string;
  failed: boolean;
  error?: string;
};
