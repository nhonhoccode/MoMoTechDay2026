"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiPost, invitationQr } from "@/lib/api";
import {
  Verification,
  RoomMutation,
  STATUS,
  FINAL,
  money,
  date,
} from "@/lib/verification";
import { useSessionRoom } from "@/lib/useSessionRoom";
import VerificationExchange from "@/components/verification/VerificationExchange";
import AssessmentResult from "@/components/verification/AssessmentResult";
import TransferDecision from "@/components/verification/TransferDecision";
import Icon from "@/components/Icon";
import styles from "@/components/verification/room.module.css";

type View = "menu" | "info" | "invite" | "ai" | null;

/** mm:ss — a deadline reads as a clock, not as "còn 540 giây". */
function countdown(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ":" + String(s).padStart(2, "0");
}

export default function Session({ params }: { params: { id: string } }) {
  const room = useSessionRoom(params.id);
  const { data, connection, update } = room;
  const sheet = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<View>(null);
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const [choiceRequest, setChoiceRequest] = useState<{
    choice: "APPROVED" | "REJECTED";
    nonce: number;
  }>();
  useEffect(() => {
    setLink(sessionStorage.getItem("antam_invite_" + params.id) || "");
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [params.id]);
  useEffect(() => {
    if (data) setOffset(new Date(data.server_now).getTime() - Date.now());
  }, [data?.server_now]);
  useEffect(() => {
    if (
      data?.role === "sender" &&
      !data.recipient_joined &&
      sessionStorage.getItem("antam_invite_show_" + params.id)
    ) {
      sessionStorage.removeItem("antam_invite_show_" + params.id);
      setView("invite");
    }
  }, [data?.id, data?.role, data?.recipient_joined, params.id]);
  useEffect(() => {
    if (data?.recipient_joined || (data && FINAL.includes(data.status))) {
      sessionStorage.removeItem("antam_invite_" + params.id);
      setLink("");
    }
  }, [data?.recipient_joined, data?.status, params.id]);
  useEffect(() => {
    if (view && sheet.current && !sheet.current.open) sheet.current.showModal();
    if (!view) sheet.current?.close();
  }, [view]);
  useEffect(() => {
    if (view !== "invite" || !link) return;
    let alive = true,
      image = "";
    invitationQr(params.id, link.split("#")[1])
      .then((value) => {
        image = value;
        if (alive) setQr(value);
        else URL.revokeObjectURL(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
      setQr("");
      if (image) URL.revokeObjectURL(image);
    };
  }, [view, link, params.id]);
  const mutate: RoomMutation = useCallback(
    async (path, body) => {
      const result = await apiPost<Verification & { invitation_url?: string }>(
        "/sessions/" + params.id + "/" + path,
        body,
      );
      update(result);
      if (result.invitation_url) {
        sessionStorage.setItem(
          "antam_invite_" + params.id,
          result.invitation_url,
        );
        setLink(result.invitation_url);
        setCopied(false);
      }
      return result;
    },
    [params.id, update],
  );
  async function action(path: string) {
    setBusy(true);
    room.setError("");
    try {
      await mutate(path, {});
    } catch (e: any) {
      room.setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function invite() {
    setView("invite");
    if (!link) await action("publish");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      room.setError("Hãy chọn và sao chép link bên dưới.");
    }
  }
  const seconds = data?.expires_at
    ? Math.max(
        0,
        Math.floor(
          (new Date(data.expires_at).getTime() - clock - offset) / 1000,
        ),
      )
    : null;
  const ended = !!data && (FINAL.includes(data.status) || seconds === 0);
  const writable =
    !!data && data.status !== "DRAFT" && !ended && connection === "connected";

  if (!data)
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.body + " text-center"}>
            <p
              className="text-sm text-slate-500"
              role={room.error ? "alert" : "status"}
            >
              {room.error || "Đang kết nối…"}
            </p>
            <Link href="/history" className="btn-ghost mt-4 !px-4 !py-2 !text-xs">
              Về lịch sử
            </Link>
          </div>
        </div>
      </div>
    );

  const sender = data.role === "sender";
  const hasReply = data.verification_exchange.submitted;
  const canAnswer = !sender && !ended && data.verification_exchange.can_respond;
  const title = sender ? data.recipient_label : "Người gửi";

  /* One status line, one meaning. */
  const state = ended
    ? {
        tone: data.transfer_decision === "will_transfer" ? styles.statusDone : styles.statusStop,
        text:
          data.transfer_decision === "will_transfer"
            ? "Người gửi đã chọn chuyển khoản"
            : data.transfer_decision === "will_not_transfer"
              ? "Người gửi đã chọn không chuyển"
              : seconds === 0
                ? "Phiên đã hết hạn"
                : STATUS[data.status] || "Phiên đã kết thúc",
        live: false,
      }
    : connection !== "connected"
      ? { tone: styles.statusWait, text: "Đang kết nối lại…", live: true }
      : hasReply
        ? sender
          ? { tone: styles.statusReady, text: "Đã có câu trả lời", live: false }
          : { tone: styles.statusDone, text: "Đã gửi câu trả lời", live: false }
        : sender
          ? {
              tone: styles.statusWait,
              text: "Đang chờ " + title + " trả lời",
              live: true,
            }
          : { tone: styles.statusReady, text: "Cần anh/chị trả lời", live: true };

  return (
    <div className={styles.page}>
      <div className={styles.card} data-room-ui="verification-message">
        <header className={styles.header}>
          <Link
            className={styles.back}
            href={sender ? "/history" : "/"}
            aria-label="Rời phiên xác thực"
          >
            <Icon name="chevronLeft" size={22} strokeWidth={2} />
          </Link>
          <div className={styles.avatar} aria-hidden="true">
            {title[0].toLocaleUpperCase("vi-VN")}
          </div>
          <div className={styles.heading}>
            <h1>{title}</h1>
            <p>Xác minh trước khi chuyển tiền</p>
          </div>
          <button
            className={styles.more}
            onClick={() => setView("menu")}
            aria-label="Tùy chọn phiên"
          >
            <Icon name="more" size={22} />
          </button>
        </header>

        <button
          className={styles.amount}
          onClick={() => setView("info")}
          aria-label="Xem chi tiết khoản tiền"
        >
          <strong>{money(data.amount_vnd)}</strong>
          <span>
            {sender
              ? "tới " + data.recipient_label
              : "người gửi muốn chuyển cho anh/chị"}
          </span>
          <em>
            Chi tiết giao dịch
            <Icon name="chevronRight" size={14} />
          </em>
        </button>

        <p className={styles.status + " " + state.tone} role="status">
          <span
            className={styles.dot + (state.live ? " " + styles.pulse : "")}
            aria-hidden
          />
          {state.text}
          {!ended && seconds !== null && (sender || !hasReply) && (
            <span className={styles.clock}>còn {countdown(seconds)}</span>
          )}
        </p>

        {sender &&
          !data.recipient_joined &&
          !ended &&
          data.status !== "DRAFT" &&
          // A linked recipient already has the request in their account; an
          // invite link here would be noise.
          data.identity_status !== "linked_account" && (
            <div className={styles.invite}>
              <p>Mời người nhận trả lời một lần</p>
              <button onClick={invite} disabled={busy}>
                Gửi link mời
              </button>
            </div>
          )}
        {data.status === "DRAFT" && sender && (
          <div className={styles.invite}>
            <p>Phiên chưa mở</p>
            <button onClick={() => action("publish")} disabled={busy}>
              Mở phiên
            </button>
          </div>
        )}
        {room.error && (
          <p className={styles.error + " mx-4 mt-3"} role="alert">
            {room.error}
          </p>
        )}

        <VerificationExchange
          data={data}
          mutate={mutate}
          disabled={!writable}
          ended={ended}
          onTyping={room.typing}
        />

        {/* The recipient's send button lives inside the form above; every other
            state gets its footer here. */}
        {!canAnswer && (
          <div className={styles.foot}>
            {sender && hasReply && !ended ? (
              <TransferDecision
                data={data}
                mutate={mutate}
                disabled={!writable}
                showActions
                request={choiceRequest}
              />
            ) : (
              <>
                {!ended && sender && (
                  <p className="mb-3 text-center text-xs leading-snug text-slate-500">
                    Không cần ngồi đợi ở đây. Khi có phản hồi, thanh trên cùng
                    sẽ báo “Có phản hồi”.
                  </p>
                )}
                {ended && data.transfer_decision === "will_transfer" && (
                  <p className="mb-3 text-center text-xs leading-snug text-slate-500">
                    {sender
                      ? "Thực hiện chuyển tiền trong ứng dụng ngân hàng hoặc ví của bạn."
                      : "Người gửi thực hiện chuyển tiền ngoài ứng dụng này."}
                  </p>
                )}
                <div className={styles.actions}>
                  <Link className={styles.secondary} href="/">
                    <Icon name="home" size={18} />
                    Về trang chủ
                  </Link>
                  {ended && sender && (
                    <Link className={styles.primary} href="/transfer">
                      Tạo phiên mới
                    </Link>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Decision sheet stays mounted so the menu shortcuts can open it. */}
        {!(sender && hasReply && !ended) && (
          <TransferDecision
            data={data}
            mutate={mutate}
            disabled={!writable}
            showActions={false}
            request={choiceRequest}
          />
        )}
      </div>

      <dialog
        ref={sheet}
        className="sheet"
        onClose={() => setView(null)}
        aria-labelledby="room-sheet-title"
      >
        <span className="sheet-grip" aria-hidden />
        <div className={styles.dialogHeader}>
          <h2 id="room-sheet-title">
            {view === "menu"
              ? "Tùy chọn"
              : view === "invite"
                ? "Mời người nhận"
                : view === "ai"
                  ? "AI hỗ trợ"
                  : "Thông tin khoản tiền"}
          </h2>
          <button aria-label="Đóng tùy chọn" onClick={() => setView(null)}>
            <Icon name="close" size={18} strokeWidth={2} />
          </button>
        </div>
        {view === "menu" && (
          <div className={styles.menu}>
            <button className={styles.menuItem} onClick={() => setView("info")}>
              <Icon name="info" size={20} />
              Thông tin khoản tiền
            </button>
            {sender && !data.recipient_joined && !ended && (
              <button className={styles.menuItem} onClick={invite}>
                <Icon name="send" size={20} />
                Mời người nhận
              </button>
            )}
            <button className={styles.menuItem} onClick={() => setView("ai")}>
              <Icon name="sparkle" size={20} />
              AI xem giúp
            </button>
            {sender && writable && !hasReply && (
              <>
                <button
                  className={styles.menuItem}
                  onClick={() => {
                    setView(null);
                    setChoiceRequest({ choice: "APPROVED", nonce: Date.now() });
                  }}
                >
                  <Icon name="transfer" size={20} />
                  Chọn chuyển khoản
                </button>
                <button
                  className={styles.menuItem}
                  onClick={() => {
                    setView(null);
                    setChoiceRequest({ choice: "REJECTED", nonce: Date.now() });
                  }}
                >
                  <Icon name="close" size={20} />
                  Không chuyển khoản
                </button>
              </>
            )}
            {sender && !ended && (
              <button
                className={`${styles.menuItem} ${styles.menuDanger}`}
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Kết thúc phiên này?")) {
                    setView(null);
                    action("cancel");
                  }
                }}
              >
                <Icon name="logout" size={20} />
                Hủy phiên
              </button>
            )}
          </div>
        )}
        {view === "invite" && (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              Gửi link này cho người nhận qua ứng dụng nhắn tin.
            </p>
            {link ? (
              <>
                <label className="block text-sm">
                  Link mời người nhận
                  <input
                    className="input mt-2"
                    readOnly
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <button className="btn-primary w-full" onClick={copy}>
                  {copied ? "Đã sao chép" : "Sao chép link"}
                </button>
                {qr && (
                  <details className="rounded-xl bg-[rgb(var(--line)/0.04)] px-4">
                    <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold text-slate-200">
                      <Icon name="qr" size={18} className="text-momo-text" />
                      Dùng mã QR
                    </summary>
                    <img
                      src={qr}
                      alt="QR mời người nhận"
                      className="mx-auto mb-4 mt-1 h-44 w-44 rounded-xl bg-paper p-2"
                    />
                  </details>
                )}
                <button
                  className="min-h-[44px] text-sm font-semibold text-momo-text"
                  disabled={busy}
                  onClick={() => action("publish")}
                >
                  Tạo lại link mời
                </button>
              </>
            ) : (
              <p role="status">
                {data.recipient_joined
                  ? "Người nhận đã vào phiên. Link mời đã hết hiệu lực."
                  : FINAL.includes(data.status)
                    ? "Phiên đã kết thúc."
                    : busy
                      ? "Đang lấy link…"
                      : "Chưa lấy được link. Vui lòng thử lại."}
              </p>
            )}
          </div>
        )}
        {view === "info" && (
          <dl className={styles.info}>
            <div>
              <dt>Người nhận</dt>
              <dd>{data.recipient_label}</dd>
            </div>
            <div>
              <dt>Số tiền</dt>
              <dd>{money(data.amount_vnd)}</dd>
            </div>
            <div>
              <dt>Mục đích</dt>
              <dd>{data.purpose}</dd>
            </div>
            {data.expires_at && (
              <div>
                <dt>Hết hạn</dt>
                <dd>{date(data.expires_at)}</dd>
              </div>
            )}
            <div>
              <dt>Người tham gia</dt>
              <dd className="text-sm">{data.identity_note}</dd>
            </div>
            {data.decided_at && (
              <div>
                <dt>Thời điểm quyết định</dt>
                <dd>{date(data.decided_at)}</dd>
              </div>
            )}
            {data.decision_context.note && (
              <div>
                <dt>Ghi chú của người gửi</dt>
                <dd>{data.decision_context.note}</dd>
              </div>
            )}
            {sender && data.status === "DRAFT" && (
              <Link href="/transfer" className="underline">
                Sửa thông tin
              </Link>
            )}
          </dl>
        )}
        {view === "ai" && (
          <div className="space-y-4">
            {sender && writable && (
              <button
                className="btn-primary w-full"
                disabled={
                  busy || data.status === "OPEN" || data.analysis_running
                }
                onClick={() => action("analyze")}
              >
                {busy || data.analysis_running
                  ? "Đang xem…"
                  : "Xem giúp câu trả lời"}
              </button>
            )}
            {data.analysis_error && (
              <p role="alert" className="text-sm text-critical-400">
                {data.analysis_error}
              </p>
            )}
            <AssessmentResult result={data.analysis} />
            <p className="text-sm text-slate-500">
              Nếu bật AI bên ngoài, nội dung có thể được gửi để phân tích.{" "}
              <Link href="/privacy" className="underline">
                Chính sách dữ liệu
              </Link>
            </p>
          </div>
        )}
      </dialog>
    </div>
  );
}
