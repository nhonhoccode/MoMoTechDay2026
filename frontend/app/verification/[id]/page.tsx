"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiPost, invitationQr } from "@/lib/api";
import {
  Verification,
  STATUS,
  FINAL,
  RISK,
  money,
  date,
} from "@/lib/verification";
import { useSessionRoom } from "@/lib/useSessionRoom";

const CONNECTION = {
  connecting: "Đang kết nối…",
  connected: "Đã kết nối",
  reconnecting: "Đang kết nối lại…",
  closed: "Phòng đã đóng",
  unavailable: "Không thể truy cập",
};
const ACTION: Record<string, string> = {
  created: "Tạo phòng",
  draft_updated: "Sửa bản nháp",
  published: "Mở phòng và gửi lời mời",
  joined: "Người nhận tham gia",
  message_sent: "Gửi tin nhắn",
  responses_submitted: "Gửi phản hồi",
  analysis_started: "Bắt đầu phân tích",
  analysis_completed: "Phân tích hoàn tất",
  analysis_failed: "Phân tích thất bại",
  approved: "Người gửi chấp thuận",
  rejected: "Người gửi từ chối",
  cancelled: "Hủy phòng",
  expired: "Hết hạn",
};

export default function Session({ params }: { params: { id: string } }) {
  const room = useSessionRoom(params.id);
  const {
    data,
    update,
    messages,
    pending,
    connection,
    error,
    setError,
    peerOnline,
    peerTyping,
  } = room;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const qrRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const interval = setInterval(() => setClock(Date.now()), 1000);
    return () => {
      clearInterval(interval);
      if (qrRef.current) URL.revokeObjectURL(qrRef.current);
    };
  }, []);
  useEffect(() => {
    if (data) setOffset(new Date(data.server_now).getTime() - Date.now());
  }, [data?.server_now]);
  useEffect(() => {
    if (pinned.current && scrollRef.current)
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length, pending.length, peerTyping]);
  async function action(path: string, body: unknown = {}) {
    setBusy(true);
    setError("");
    try {
      const r = await apiPost<Verification & { invitation_url?: string }>(
        `/sessions/${params.id}/${path}`,
        body,
      );
      update(r);
      if (r.invitation_url) {
        setLink(r.invitation_url);
        setCopied(false);
        try {
          const img = await invitationQr(
            params.id,
            r.invitation_url.split("#")[1],
          );
          if (qrRef.current) URL.revokeObjectURL(qrRef.current);
          qrRef.current = img;
          setQr(img);
        } catch {
          setError(
            "Phòng đã mở. Chưa tạo được QR; anh/chị có thể sao chép link.",
          );
        }
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Hãy chọn và sao chép link bên dưới.");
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
  const sender = data?.role === "sender";
  const writable =
    !!data && data.status !== "DRAFT" && !ended && connection === "connected";
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (writable && room.send(text)) {
      setText("");
      pinned.current = true;
    }
  }
  if (!data)
    return (
      <div className="panel-pad mx-auto max-w-xl space-y-4">
        <h1 className="display text-3xl">Phòng xác minh</h1>
        <p role={error ? "alert" : "status"}>
          {error || "Đang kết nối phòng chat…"}
        </p>
        <Link href="/history" className="btn-ghost">
          Về lịch sử
        </Link>
      </div>
    );
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">
            Phòng xác minh ·{" "}
            {sender ? "Anh/chị là người gửi" : "Anh/chị là người nhận"}
          </p>
          <h1 className="display mt-2 text-2xl sm:text-3xl">
            Trò chuyện với {sender ? data.recipient_label : "người gửi"}
          </h1>
          <p className="mt-2">
            {money(data.amount_vnd)} · {data.purpose}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="chip-neutral" role="status">
            {CONNECTION[connection]}
          </span>
          <span className="chip-caution">
            {ended && seconds === 0 && !FINAL.includes(data.status)
              ? "Đã hết hạn"
              : STATUS[data.status]}
          </span>
          {seconds !== null && (
            <span className="chip-neutral">
              {ended
                ? "Đã kết thúc"
                : `Còn ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
            </span>
          )}
        </div>
      </header>
      {error && (
        <p
          className="rounded-xl border border-current px-4 py-3 text-critical-400"
          role="alert"
        >
          {error}
        </p>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section
          className="panel min-w-0 overflow-hidden"
          aria-label="Phòng chat xác minh"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[rgb(var(--line)/0.1)] px-5 py-4">
            <h2>Cuộc trò chuyện</h2>
            <span className="text-sm text-slate-400">
              {ended
                ? "Phiên đã kết thúc"
                : peerTyping
                  ? "Đang nhập…"
                  : peerOnline
                    ? "Người kia đang trong phòng"
                    : "Đang chờ người kia vào phòng"}
            </span>
          </div>
          <div
            ref={scrollRef}
            onScroll={() => {
              const el = scrollRef.current;
              if (el)
                pinned.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 100;
            }}
            className="h-[48vh] min-h-[320px] overflow-y-auto overscroll-contain px-4 py-5 sm:h-[55vh] sm:px-6"
            role="log"
            aria-label="Tin nhắn trong phiên"
            aria-live="polite"
            aria-relevant="additions"
          >
            {room.hasMore && (
              <button
                className="btn-ghost mx-auto mb-5 flex"
                onClick={room.loadOlder}
              >
                Xem tin nhắn trước
              </button>
            )}
            {!messages.length && !Object.keys(data.responses).length && (
              <div className="mx-auto my-8 max-w-md text-center">
                <p className="font-medium text-white">
                  {data.status === "DRAFT"
                    ? "Phát hành lời mời để bắt đầu trò chuyện."
                    : "Phòng đã sẵn sàng. Hãy bắt đầu bằng một lời chào."}
                </p>
                <p className="mt-3 text-sm">
                  Hai bên có thể nhắn qua lại để làm rõ mục đích, số tiền và yêu
                  cầu xác minh. Không gửi OTP hoặc thông tin bí mật.
                </p>
              </div>
            )}
            {!!Object.keys(data.responses).length && (
              <details className="mb-5 rounded-xl border border-[rgb(var(--line)/0.12)] p-4">
                <summary>
                  Phản hồi đã lưu trước khi chuyển sang phòng chat
                </summary>
                {Object.entries(data.responses).map(([role, values]) => (
                  <div className="mt-3" key={role}>
                    <h3>{role === "sender" ? "Người gửi" : "Người nhận"}</h3>
                    {values.map((a, i) => (
                      <p
                        key={i}
                        className="mt-2 whitespace-pre-wrap break-words"
                      >
                        {a}
                      </p>
                    ))}
                  </div>
                ))}
              </details>
            )}
            {messages.map((message) => {
              const mine = message.sender_role === data.role;
              return (
                <article
                  key={message.id}
                  data-message-id={message.id}
                  className={`mb-4 flex ${mine ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`min-w-0 max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[80%] ${mine ? "bg-banana-soft" : "border border-[rgb(var(--line)/0.12)] bg-ink-850"}`}
                  >
                    <p className="mb-1 text-sm font-medium text-white">
                      {mine
                        ? "Bạn"
                        : message.sender_role === "sender"
                          ? "Người gửi"
                          : data.recipient_label}
                    </p>
                    <p className="whitespace-pre-wrap break-words text-base text-slate-200">
                      {message.content}
                    </p>
                    <p className="mt-2 text-right text-xs text-slate-500">
                      {new Date(message.created_at).toLocaleTimeString(
                        "vi-VN",
                        { hour: "2-digit", minute: "2-digit" },
                      )}
                      {mine ? " · Đã gửi" : ""}
                    </p>
                  </div>
                </article>
              );
            })}
            {pending.map((message) => (
              <article
                key={message.client_message_id}
                className="mb-4 flex justify-end"
              >
                <div className="max-w-[88%] rounded-2xl bg-banana-soft px-4 py-3">
                  <p className="whitespace-pre-wrap break-words text-slate-200">
                    {message.content}
                  </p>
                  <p className="mt-2 text-sm">
                    {message.failed ? message.error : "Đang gửi…"}
                  </p>
                  {message.failed && writable && (
                    <button
                      className="btn-ghost mt-2"
                      onClick={() =>
                        room.send(message.content, message.client_message_id)
                      }
                    >
                      Gửi lại
                    </button>
                  )}
                </div>
              </article>
            ))}
            {peerTyping && !ended && (
              <p className="text-sm text-slate-500" role="status">
                Người kia đang nhập tin nhắn…
              </p>
            )}
          </div>
          <form
            onSubmit={submit}
            className="border-t border-[rgb(var(--line)/0.1)] p-4"
          >
            <label className="sr-only" htmlFor="room-message">
              Tin nhắn
            </label>
            <div className="flex items-end gap-3">
              <textarea
                id="room-message"
                className="input min-h-[52px] resize-y"
                rows={2}
                maxLength={2000}
                value={text}
                disabled={!writable}
                placeholder={
                  ended
                    ? "Phòng đã kết thúc"
                    : data.status === "DRAFT"
                      ? "Mở phòng để bắt đầu"
                      : "Nhập tin nhắn…"
                }
                onChange={(e) => {
                  setText(e.target.value);
                  room.typing();
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    if (text.trim() && writable) {
                      if (room.send(text)) {
                        setText("");
                        pinned.current = true;
                      }
                    }
                  }
                }}
              />
              <button
                className="btn-primary shrink-0"
                type="submit"
                disabled={!writable || !text.trim()}
              >
                Gửi
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-500">
              Enter để gửi · Shift + Enter để xuống dòng. Không gửi mật khẩu,
              OTP hoặc giấy tờ.
            </p>
          </form>
        </section>
        <aside className="min-w-0 space-y-4">
          <section className="panel-pad space-y-3">
            <h2>Thông tin phiên</h2>
            <p className="font-medium text-white">{money(data.amount_vnd)}</p>
            <p className="break-words">{data.purpose}</p>
            <span className="chip-neutral">
              {data.identity_status === "linked_account"
                ? "Tài khoản đã liên kết"
                : "Chưa xác minh danh tính"}
            </span>
            <p className="text-sm">{data.identity_note}</p>
            {data.expires_at && (
              <p className="text-sm">Hết hạn: {date(data.expires_at)}</p>
            )}
            {data.status === "DRAFT" && sender && (
              <>
                <p>
                  Có thể sửa bản nháp trước khi mở phòng. Thông tin giao dịch
                  được khóa khi phát hành.
                </p>
                {!!data.questions.length && (
                  <div>
                    <h3>Tin nhắn mở đầu</h3>
                    <ul className="mt-2 list-disc space-y-2 pl-5">
                      {data.questions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <Link
                  className="btn-ghost w-full"
                  href={`/verification/new?draft=${data.id}`}
                >
                  Sửa bản nháp
                </Link>
                <button
                  className="btn-primary w-full"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Mở phòng chat, khóa thông tin giao dịch và bắt đầu thời hạn?",
                      )
                    )
                      action("publish");
                  }}
                >
                  Mở phòng và lấy link mời
                </button>
              </>
            )}
            {sender &&
              data.status === "OPEN" &&
              !data.recipient_joined &&
              !ended && (
                <div className="space-y-3 border-t border-[rgb(var(--line)/0.12)] pt-3">
                  <h3>Mời người nhận vào phòng</h3>
                  {link && (
                    <>
                      <label className="block text-sm">
                        Link mời dùng một lần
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
                        <img
                          className="mx-auto h-44 w-44 rounded-xl bg-white p-2"
                          src={qr}
                          alt="QR mời vào phòng chat"
                        />
                      )}
                    </>
                  )}
                  <button
                    className="btn-ghost w-full"
                    disabled={busy}
                    onClick={() => action("publish")}
                  >
                    {link ? "Cấp link mới" : "Lấy link mời"}
                  </button>
                  <p className="text-sm">
                    Gửi riêng link hoặc QR. Người nhận mở bằng trình duyệt khác
                    để tham gia.
                  </p>
                </div>
              )}
          </section>
          {sender && !ended && data.status !== "DRAFT" && (
            <section className="panel-pad space-y-3">
              <h2>AI hỗ trợ xác minh</h2>
              <p className="text-sm">
                Phân tích cuộc trò chuyện để tìm mâu thuẫn và điều cần xác minh.
                Tin nhắn mới sẽ yêu cầu phân tích lại trước khi chấp thuận.
              </p>
              {data.analysis_error && (
                <p role="alert" className="text-critical-400">
                  {data.analysis_error}
                </p>
              )}
              <button
                className="btn-primary w-full"
                disabled={busy || data.status === "OPEN"}
                onClick={() => action("analyze")}
              >
                {data.analysis_running
                  ? "Đang phân tích · thử lại nếu quá lâu"
                  : data.analysis.summary_vi
                    ? "Xem kết quả bên dưới"
                    : "Phân tích cuộc trò chuyện"}
              </button>
              <p className="text-sm">
                Nếu bật LLM ngoài, nội dung tối thiểu đã che một phần được gửi
                tới nhà cung cấp.{" "}
                <Link href="/privacy" className="underline">
                  Chính sách dữ liệu
                </Link>
              </p>
            </section>
          )}
          {sender && !ended && (
            <section className="panel-pad space-y-3">
              <h2>Quyết định của anh/chị</h2>
              {data.status === "REVIEW_READY" && (
                <button
                  className="btn-primary w-full"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Chấp thuận phiên sau khi đã xem căn cứ và xác nhận qua kênh độc lập? Thao tác này không chuyển tiền.",
                      )
                    )
                      action("decision", { decision: "APPROVED" });
                  }}
                >
                  Chấp thuận phiên
                </button>
              )}
              {data.status !== "DRAFT" && (
                <button
                  className="btn-danger w-full"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Từ chối và đóng phòng xác minh?"))
                      action("decision", { decision: "REJECTED" });
                  }}
                >
                  Từ chối
                </button>
              )}
              <button
                className="btn-ghost w-full"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Hủy phiên và đóng phòng chat?"))
                    action("cancel");
                }}
              >
                Hủy phiên
              </button>
              <p className="text-sm">{data.notice}</p>
            </section>
          )}
          {ended && (
            <section className="panel-pad space-y-3">
              <h2>Phiên đã kết thúc</h2>
              <p>
                {STATUS[data.status]}
                {data.decided_at ? ` lúc ${date(data.decided_at)}` : ""}. Phòng
                ngừng nhận tin nhắn.
              </p>
              {sender && (
                <Link className="btn-primary" href="/verification/new">
                  Tạo phiên mới
                </Link>
              )}
            </section>
          )}
        </aside>
      </div>
      {data.analysis.summary_vi && (
        <section
          className="panel-pad space-y-5"
          aria-label="Phân tích cuộc trò chuyện"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2>Kết quả phân tích cuộc trò chuyện</h2>
            <span className="chip-caution">
              {RISK[data.analysis.risk_level || "insufficient"]}
            </span>
          </div>
          <p>{data.analysis.summary_vi}</p>
          <div className="grid gap-6 sm:grid-cols-2">
            {(
              [
                "contradictions",
                "unverified_claims",
                "action_guidance",
                "limitations",
              ] as const
            ).map(
              (key) =>
                !!data.analysis[key]?.length && (
                  <div key={key}>
                    <h3>
                      {
                        {
                          contradictions: "Mâu thuẫn cần làm rõ",
                          unverified_claims: "Tuyên bố chưa xác minh",
                          action_guidance: "Hành động tiếp theo",
                          limitations: "Giới hạn phân tích",
                        }[key]
                      }
                    </h3>
                    <ul className="mt-3 list-disc space-y-2 pl-5">
                      {data.analysis[key]!.map((v, i) => (
                        <li key={i}>{v}</li>
                      ))}
                    </ul>
                  </div>
                ),
            )}
          </div>
          {!!data.analysis.evidence?.length && (
            <div>
              <h3>Căn cứ trong cuộc trò chuyện</h3>
              {data.analysis.evidence.map((v, i) => (
                <blockquote
                  key={i}
                  className="mt-3 border-l-2 border-current pl-4"
                >
                  “{v.quote}” <span className="text-sm">({v.source})</span>
                </blockquote>
              ))}
            </div>
          )}
          <p className="text-sm">
            Nguồn phân tích: {data.analysis.provider} · {data.analysis.model}
          </p>
        </section>
      )}
      <details className="panel-pad">
        <summary className="cursor-pointer font-medium text-white">
          Nhật ký phiên
        </summary>
        <ol className="mt-4 space-y-3">
          {data.timeline
            .filter((e) => e.action !== "message_sent")
            .map((e, i) => (
              <li key={i}>
                {ACTION[e.action] || e.action}{" "}
                <span className="text-sm">· {date(e.at)}</span>
              </li>
            ))}
        </ol>
      </details>
    </div>
  );
}
