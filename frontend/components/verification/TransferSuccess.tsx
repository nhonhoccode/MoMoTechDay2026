"use client";

import Link from "next/link";
import { Verification, money } from "@/lib/verification";
import Icon from "@/components/Icon";
import styles from "./room.module.css";

function when(iso: string | null) {
  const d = iso ? new Date(iso) : new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())} · ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export default function TransferSuccess({ data }: { data: Verification }) {
  const sender = data.role === "sender";
  const question = data.verification_exchange.questions[0] || data.questions[0] || "";
  const answer = (data.verification_exchange.answers[0] || "").trim();

  return (
    <div className={styles.page}>
      <div className={styles.card} data-room-ui="transfer-success">
        <div className={styles.done}>
          <span className={styles.doneIcon} aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
                 strokeLinecap="round" strokeLinejoin="round" className="h-9 w-9">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>

          <h1 className={styles.doneTitle}>
            {sender ? "Chuyển tiền thành công" : "Người gửi đã chuyển khoản"}
            <span className={styles.chip}>Mô phỏng</span>
          </h1>

          <p className={styles.doneAmount}>{money(data.amount_vnd)}</p>
          <p className={styles.doneTo}>
            {sender ? "tới " + data.recipient_label : "tới anh/chị"}
          </p>
        </div>

        <dl className={styles.receipt}>
          <div>
            <dt>Người nhận</dt>
            <dd>{sender ? data.recipient_label : "Anh/chị"}</dd>
          </div>
          <div>
            <dt>Thời gian</dt>
            <dd>{when(data.server_now)}</dd>
          </div>
          <div>
            <dt>Mã phiên</dt>
            <dd>#{data.id.slice(0, 8)}</dd>
          </div>
          {question && (
            <div>
              <dt>Câu hỏi</dt>
              <dd>{question}</dd>
            </div>
          )}
          {answer && (
            <div>
              <dt>Trả lời</dt>
              <dd>{answer}</dd>
            </div>
          )}
          <div>
            <dt>Xác minh</dt>
            <dd>Đã nhận câu trả lời, người gửi tự đối chiếu</dd>
          </div>
        </dl>

        <p className={styles.doneNote}>
          {sender
            ? "Đây là màn hình mô phỏng — An Tâm AI không giữ tiền và không chuyển tiền. Hãy thực hiện giao dịch trong ứng dụng ngân hàng hoặc ví của bạn."
            : "Đây là màn hình mô phỏng. Người gửi thực hiện giao dịch trong ứng dụng ngân hàng hoặc ví của họ."}
        </p>

        <div className={styles.foot + " mt-4"}>
          <div className={styles.actions}>
            <Link className={styles.secondary} href="/history">
              <Icon name="clock" size={18} />
              Lịch sử
            </Link>
            <Link className={styles.primary} href={sender ? "/transfer" : "/"}>
              {sender ? "Tạo phiên mới" : "Về trang chủ"}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
