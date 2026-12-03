export const STATUS: Record<string, string> = {
  DRAFT: "Bản nháp",
  OPEN: "Đang chờ phản hồi",
  SUBMITTED: "Đã nhận phản hồi",
  REVIEW_READY: "Sẵn sàng xem xét",
  APPROVED: "Người gửi chọn chuyển khoản",
  REJECTED: "Người gửi chọn không chuyển",
  EXPIRED: "Đã hết hạn",
  CANCELLED: "Đã hủy",
};
export const FINAL = ["APPROVED", "REJECTED", "EXPIRED", "CANCELLED"];

/** Fired when this tab changes what is waiting on the user, so the nav badge
 *  updates at once instead of at the end of its poll interval. */
export const PENDING_CHANGED = "antam:pending-changed";
export const notifyPendingChanged = () => {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(PENDING_CHANGED));
};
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
  knowledge_sources?: {
    id: string;
    title: string;
    url: string;
    publisher: string;
    published_at: string;
  }[];
};
export type Verification = {
  id: string;
  version: number;
  messages: ChatMessage[];
  chat_sequence: number;
  has_more_messages: boolean;
  recipient_joined: boolean;
  verification_exchange: {
    questions: string[];
    answers: (string | null)[];
    submitted: boolean;
    can_respond: boolean;
  };
  verification_questions: VerificationQuestion[];
  verification_progress: VerificationProgress;
  participant_confirmations: Record<string, { confirmed: boolean; at: string }>;
  transfer_decision: "will_transfer" | "will_not_transfer" | null;
  decision_context: {
    human_confirmed?: boolean;
    acknowledged_incomplete?: boolean;
    unresolved_issues?: { code: string; label: string }[];
    note?: string;
    ai_used?: boolean;
  };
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
  kind: "text" | "question" | "answer" | "review" | "confirmation";
  question_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};
export type PendingMessage = {
  client_message_id: string;
  content: string;
  failed: boolean;
  error?: string;
};

export type VerificationQuestion = {
  id: string;
  asker_role: "sender" | "recipient";
  question: string;
  answer: string | null;
  answer_revision: number;
  answered_at: string | null;
  review_status:
    | "unanswered"
    | "awaiting_review"
    | "accepted"
    | "needs_clarification";
  review_note: string;
  reviewed_at: string | null;
  created_at: string;
};
export type VerificationProgress = {
  ready: boolean;
  total_questions: number;
  answered_questions: number;
  sender_answers_received: number;
  accepted_questions: number;
  issues: { code: string; label: string }[];
  roles: Record<
    "sender" | "recipient",
    {
      asked: number;
      answers_received: number;
      to_answer: number;
      to_review: number;
      accepted: number;
      confirmed_transaction: boolean;
    }
  >;
  next_actions: Record<
    "sender" | "recipient",
    {
      kind: "ask" | "answer" | "review" | "confirm" | "wait" | "decide";
      title: string;
      detail: string;
      question_id?: string;
    }
  >;
};
export type RoomMutation = (
  path: string,
  body: unknown,
) => Promise<Verification>;
export function newRequestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (
      Number(c) ^
      (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))
    ).toString(16),
  );
}
