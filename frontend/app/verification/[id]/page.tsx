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
import FullScreenPage from "@/components/FullScreenPage";
import VerificationExchange from "@/components/verification/VerificationExchange";
import AssessmentResult from "@/components/verification/AssessmentResult";
import TransferDecision from "@/components/verification/TransferDecision";
import Icon from "@/components/Icon";
import styles from "@/components/verification/room.module.css";

type View = "menu" | "info" | "invite" | "ai" | null;
export default function Session({ params }: { params: { id: string } }) {
  const room = useSessionRoom(params.id);
  const { data, connection, update } = room;
  const frame = useRef<HTMLDivElement>(null);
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
    const resize = () => {
      if (frame.current && window.visualViewport?.scale === 1)
        frame.current.style.height = window.visualViewport.height + "px";
    };
    resize();
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      clearInterval(timer);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, [params.id]);
  useEffect(() => {
    if (data) setOffset(new Date(data.server_now).getTime() - Date.now());
  }, [data?.server_now]);
  useEffect(() => {
    if (data?.role === 'sender' && !data.recipient_joined && sessionStorage.getItem('antam_invite_show_' + params.id)) {
      sessionStorage.removeItem('antam_invite_show_' + params.id);
      setView('invite');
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
      <>
        <FullScreenPage />
        <div ref={frame} className={styles.room}>
          <div className="m-auto space-y-3 px-6 text-center">
            <h1 className="text-base font-medium text-white">An Tâm AI</h1>
            <p className="text-sm text-slate-500" role={room.error ? "alert" : "status"}>
              {room.error || "Đang kết nối…"}
            </p>
            <Link href="/history" className="btn-ghost !px-4 !py-2 !text-xs">
              Về lịch sử
            </Link>
          </div>
        </div>
      </>
    );
  const sender = data.role === "sender";
  const hasReply = data.verification_exchange.submitted;
  const title = sender ? data.recipient_label : "Người gửi";
  const status = ended
    ? "Phiên đã kết thúc"
    : connection !== "connected"
      ? "Đang kết nối lại…"
      : room.peerTyping
        ? "Đang nhập…"
        : room.peerOnline
          ? "Đang trong phiên"
          : data.recipient_joined
            ? "Chưa trực tuyến"
            : "Đang chờ tham gia";
  return (
    <>
    <FullScreenPage />
    <div
      ref={frame}
      className={styles.room}
      data-room-ui="verification-message"
    >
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
          <p role="status">
            {status}
            {!ended && seconds !== null && seconds < 60
              ? " · Còn " + seconds + " giây"
              : ""}
          </p>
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
        className={styles.transfer}
        onClick={() => setView("info")}
        aria-label="Thông tin khoản tiền"
      >
        <strong>{money(data.amount_vnd)}</strong>
        <span>{data.purpose}</span>
        <span aria-hidden="true">
          <Icon name="chevronRight" size={16} />
        </span>
      </button>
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
        <p className={styles.error} role="alert">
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
      <div className={sender && hasReply && !ended ? styles.dock : ""}>
        <TransferDecision
          data={data}
          mutate={mutate}
          disabled={!writable}
          showActions={sender && hasReply && !ended}
          request={choiceRequest}
        />
      </div>
      {ended && (
        <section className={styles.ended} aria-label="Kết quả phiên">
          <h2>
            {data.transfer_decision === "will_transfer"
              ? "Người gửi đã chọn chuyển khoản"
              : data.transfer_decision === "will_not_transfer"
                ? "Người gửi đã chọn không chuyển khoản"
                : seconds === 0
                  ? "Phiên đã hết hạn"
                  : STATUS[data.status]}
          </h2>
          {data.transfer_decision === "will_transfer" && (
            <p>
              {sender
                ? "Thực hiện chuyển tiền tại ngân hàng hoặc ví của bạn."
                : "Người gửi thực hiện chuyển tiền ngoài ứng dụng này."}
            </p>
          )}
          {sender && <Link href="/transfer">Tạo phiên mới</Link>}
        </section>
      )}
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
              <Link
                href="/transfer"
                className="underline"
              >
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
    </>
  );
}
