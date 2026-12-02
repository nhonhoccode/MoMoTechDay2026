"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiPost, invitationQr } from "@/lib/api";
import {
  Verification,
  RoomMutation,
  STATUS,
  FINAL,
  RISK,
  money,
  date,
} from "@/lib/verification";
import { useSessionRoom } from "@/lib/useSessionRoom";
import QuestionsPanel from "@/components/verification/QuestionsPanel";
import TransactionCheck from "@/components/verification/TransactionCheck";
import TransferDecision from "@/components/verification/TransferDecision";
import Conversation from "@/components/verification/Conversation";

const CONNECTION = {
  connecting: "Đang kết nối…",
  connected: "Đã kết nối",
  reconnecting: "Đang kết nối lại…",
  closed: "Phiên đã đóng",
  unavailable: "Không thể truy cập",
};
const ACTION: Record<string, string> = {
  created: "Tạo phiên",
  draft_updated: "Sửa bản nháp",
  published: "Mở phiên và mời người nhận",
  joined: "Người nhận tham gia",
  question_sent: "Đặt câu hỏi",
  answer_sent: "Trả lời câu hỏi",
  review_sent: "Xem xét câu trả lời",
  confirmation_sent: "Đối chiếu thông tin giao dịch",
  analysis_completed: "AI phân tích xong",
  analysis_failed: "AI chưa phân tích được",
  approved: "Người gửi chọn chuyển khoản",
  rejected: "Người gửi chọn không chuyển khoản",
  cancelled: "Hủy phiên",
  expired: "Hết hạn",
};

export default function Session({ params }: { params: { id: string } }) {
  const room = useSessionRoom(params.id);
  const { data, update, error, setError, connection } = room;
  const [tab, setTab] = useState<"verification" | "conversation">(
    "verification",
  );
  const [focus, setFocus] = useState<{
    kind: string;
    question_id?: string;
    nonce: number;
  }>({ kind: "", nonce: 0 });
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [lastReadSequence, setLastReadSequence] = useState(0);
  useEffect(() => {
    if (tab === "conversation" && data) setLastReadSequence(data.chat_sequence);
  }, [tab, data?.chat_sequence]);
  const [clock, setClock] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const qrRef = useRef("");
  useEffect(() => {
    setLink(sessionStorage.getItem(`antam_invite_${params.id}`) || "");
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      if (qrRef.current) URL.revokeObjectURL(qrRef.current);
    };
  }, [params.id]);
  useEffect(() => {
    if (data) setOffset(new Date(data.server_now).getTime() - Date.now());
  }, [data?.server_now]);
  useEffect(() => {
    let alive = true;
    if (data?.recipient_joined || (data && FINAL.includes(data.status))) {
      sessionStorage.removeItem(`antam_invite_${params.id}`);
      setLink("");
      setQr("");
      return;
    }
    if (link && data?.role === "sender" && data.status === "OPEN")
      invitationQr(params.id, link.split("#")[1])
        .then((img) => {
          if (!alive) {
            URL.revokeObjectURL(img);
            return;
          }
          if (qrRef.current) URL.revokeObjectURL(qrRef.current);
          qrRef.current = img;
          setQr(img);
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [data?.recipient_joined, data?.status, data?.role, link, params.id]);
  const mutate: RoomMutation = useCallback(
    async (path, body) => {
      const r = await apiPost<Verification & { invitation_url?: string }>(
        `/sessions/${params.id}/${path}`,
        body,
      );
      update(r);
      if (r.invitation_url) {
        sessionStorage.setItem(`antam_invite_${params.id}`, r.invitation_url);
        setLink(r.invitation_url);
        setCopied(false);
      }
      return r;
    },
    [params.id, update],
  );
  async function action(path: string, body: unknown = {}) {
    setBusy(true);
    setError("");
    try {
      await mutate(path, body);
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
      setError("Hãy chọn và sao chép link mời bên dưới.");
    }
  }
  function focusQuestion(id: string) {
    const q = data?.verification_questions.find((q) => q.id === id);
    setTab("verification");
    setFocus({
      kind: q?.asker_role === data?.role ? "review" : "answer",
      question_id: id,
      nonce: Date.now(),
    });
  }
  function next() {
    if (!data) return;
    const n = data.verification_progress.next_actions[data.role];
    if (n.kind === "confirm") {
      document
        .getElementById("transaction-check")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (n.kind === "decide") {
      document
        .getElementById("sender-decision")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      setTab("verification");
      setFocus({ ...n, nonce: Date.now() });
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
      <div className="panel-pad mx-auto max-w-xl space-y-4">
        <h1 className="display text-3xl">Phiên xác minh chuyển khoản</h1>
        <p role={error ? "alert" : "status"}>
          {error || "Đang kết nối phiên…"}
        </p>
        <Link className="btn-ghost" href="/history">
          Về lịch sử
        </Link>
      </div>
    );
  const sender = data.role === "sender";
  const progress = data.verification_progress;
  const task = progress.next_actions[data.role];
  const stage = ended ? 2 : !data.recipient_joined ? 0 : progress.ready ? 2 : 1;
  const unread = room.messages.filter(
    (m) =>
      m.kind === "text" &&
      m.sender_role !== data.role &&
      m.sequence > lastReadSequence,
  ).length;
  const todo =
    progress.roles[data.role].to_answer + progress.roles[data.role].to_review;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/history" className="text-sm text-slate-500 underline">
            Lịch sử của tôi
          </Link>
          <h1 className="display mt-2 text-2xl sm:text-3xl">
            Xác minh trước khi chuyển khoản
          </h1>
          <p className="mt-2 break-words text-slate-400">
            {sender ? "Bạn là người gửi" : "Bạn là người nhận"} ·{" "}
            {money(data.amount_vnd)} · {data.recipient_label}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="chip-neutral" role="status">
            {CONNECTION[connection]}
          </span>
          {!ended && data.recipient_joined && (
            <span className="chip-neutral" aria-live="polite">
              {room.peerTyping
                ? "Bên kia đang nhập…"
                : room.peerOnline
                  ? "Bên kia đang trong phiên"
                  : "Bên kia chưa kết nối"}
            </span>
          )}
          {seconds !== null && !ended && (
            <span className="chip-neutral">
              Còn {Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, "0")}
            </span>
          )}
          {ended && (
            <span className="chip-caution">
              {seconds === 0 && !FINAL.includes(data.status)
                ? "Đã hết hạn"
                : STATUS[data.status]}
            </span>
          )}
        </div>
      </header>
      <ol
        className="grid grid-cols-3 gap-2"
        aria-label="Tiến trình phiên xác minh"
      >
        {["Mời vào phiên", "Hỏi & đối chiếu", "Người gửi quyết định"].map(
          (label, i) => (
            <li
              key={label}
              className={`rounded-xl border px-3 py-3 text-sm ${i === stage ? "border-[rgb(var(--momo-deep))] bg-banana-soft font-medium text-white" : "border-[rgb(var(--line)/0.12)] text-slate-500"}`}
              aria-current={stage === i ? "step" : undefined}
            >
              <span className="mr-2">
                {[
                  data.recipient_joined,
                  progress.ready,
                  !!data.transfer_decision,
                ][i]
                  ? "✓"
                  : i + 1}
              </span>
              {label}
            </li>
          ),
        )}
      </ol>
      {error && (
        <p
          className="rounded-xl border border-current px-4 py-3 text-critical-400"
          role="alert"
        >
          {error}
        </p>
      )}
      {data.status === "DRAFT" && sender && (
        <section className="panel-pad space-y-3">
          <h2>Mở phiên để người nhận tham gia</h2>
          <p>
            Kiểm tra thông tin bên dưới rồi mở phiên. Thời hạn bắt đầu khi phiên
            được mở.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              className="btn-primary"
              disabled={busy || connection !== "connected"}
              onClick={() => action("publish")}
            >
              Mở phiên và lấy link mời
            </button>
            <Link
              className="btn-ghost"
              href={`/verification/new?draft=${data.id}`}
            >
              Sửa thông tin
            </Link>
          </div>
        </section>
      )}
      {sender && !data.recipient_joined && data.status === "OPEN" && !ended && (
        <section
          className="panel-pad grid items-start gap-5 sm:grid-cols-[1fr_auto]"
          id="session-invitation"
        >
          <div className="space-y-3">
            <div>
              <h2>Mời người nhận vào phiên</h2>
              <p className="mt-1 text-sm">
                Gửi riêng link này qua ứng dụng nhắn tin. Khi người nhận vào,
                hai bên sẽ thấy câu hỏi và câu trả lời ngay trong phiên.
              </p>
            </div>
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
                <div className="flex flex-wrap gap-2">
                  <button className="btn-primary" onClick={copy}>
                    {copied ? "Đã sao chép link" : "Sao chép link mời"}
                  </button>
                  {typeof navigator !== "undefined" && "share" in navigator && (
                    <button
                      className="btn-ghost"
                      onClick={() =>
                        navigator
                          .share({
                            title: "Mời xác minh chuyển khoản",
                            url: link,
                          })
                          .catch(() => {})
                      }
                    >
                      Chia sẻ
                    </button>
                  )}
                  <button
                    className="btn-ghost"
                    disabled={busy}
                    onClick={() => action("publish")}
                  >
                    Tạo lại link
                  </button>
                </div>
              </>
            ) : (
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() => action("publish")}
              >
                Lấy link mời
              </button>
            )}
            <p className="text-sm text-slate-500">
              Đang chờ người nhận. Link chỉ dùng một lần; tạo lại link sẽ thu
              hồi link cũ.
            </p>
          </div>
          {qr && (
            <details className="rounded-xl border border-[rgb(var(--line)/0.12)] p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Dùng mã QR
              </summary>
              <img
                src={qr}
                alt="QR mời xác minh chuyển khoản"
                className="mt-3 h-40 w-40 rounded-lg bg-white p-2"
              />
            </details>
          )}
        </section>
      )}
      {writable && data.recipient_joined && (
        <section
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-banana-soft p-4 sm:p-5"
          aria-label="Việc tiếp theo của bạn"
        >
          <div>
            <h2>{task.title}</h2>
            <p className="mt-1 text-sm">{task.detail}</p>
          </div>
          {task.kind !== "wait" && (
            <button className="btn-primary" onClick={next}>
              {task.kind === "decide"
                ? "Xem quyết định"
                : task.kind === "confirm"
                  ? "Đối chiếu ngay"
                  : "Làm ngay"}
            </button>
          )}
        </section>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <nav className="flex gap-2" aria-label="Nội dung phiên">
            <button
              className={`${tab === "verification" ? "btn-primary" : "btn-ghost"} min-w-0 flex-1 !px-3 !text-sm sm:!text-base`}
              aria-pressed={tab === "verification"}
              onClick={() => setTab("verification")}
            >
              Câu hỏi xác minh{todo ? ` (${todo})` : ""}
            </button>
            <button
              className={`${tab === "conversation" ? "btn-primary" : "btn-ghost"} min-w-0 flex-1 !px-3 !text-sm sm:!text-base`}
              aria-pressed={tab === "conversation"}
              onClick={() => setTab("conversation")}
            >
              Trao đổi thêm{unread ? ` (${unread} mới)` : ""}
            </button>
          </nav>
          <div hidden={tab !== "verification"}>
            <QuestionsPanel
              data={data}
              disabled={!writable}
              mutate={mutate}
              focus={focus}
              onTyping={room.typing}
            />
          </div>
          <div hidden={tab !== "conversation"}>
            <Conversation
              room={room}
              disabled={!writable}
              onQuestion={focusQuestion}
              active={tab === "conversation"}
            />
          </div>
          <details className="panel-pad" id="session-ai">
            <summary className="cursor-pointer font-medium text-white">
              AI hỗ trợ xem căn cứ (tùy chọn)
            </summary>
            <div className="mt-4 space-y-4">
              <p className="text-sm">
                AI giúp tìm mâu thuẫn và thông tin còn thiếu. Bạn có thể quyết
                định mà không cần dùng AI.
              </p>
              {sender && writable && (
                <button
                  className="btn-ghost"
                  disabled={busy || data.status === "OPEN"}
                  onClick={() => action("analyze")}
                >
                  {data.analysis_running
                    ? "Đang phân tích · thử lại nếu quá lâu"
                    : "Phân tích nội dung phiên"}
                </button>
              )}
              {data.analysis_error && (
                <p role="alert" className="text-sm text-critical-400">
                  {data.analysis_error}
                </p>
              )}
              {data.analysis.summary_vi && (
                <div className="space-y-4">
                  <span className="chip-caution">
                    {RISK[data.analysis.risk_level || "insufficient"]}
                  </span>
                  <p>{data.analysis.summary_vi}</p>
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
                                unverified_claims: "Điều chưa xác minh",
                                action_guidance: "Gợi ý tiếp theo",
                                limitations: "Giới hạn",
                              }[key]
                            }
                          </h3>
                          <ul className="mt-2 list-disc space-y-2 pl-5">
                            {data.analysis[key]!.map((item, i) => (
                              <li key={i}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      ),
                  )}
                  {!!data.analysis.evidence?.length && (
                    <div>
                      <h3>Căn cứ trong phiên</h3>
                      {data.analysis.evidence.map((e, i) => (
                        <blockquote
                          key={i}
                          className="mt-2 border-l-2 border-current pl-3 text-sm"
                        >
                          “{e.quote}” ({e.source})
                        </blockquote>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <p className="text-sm text-slate-500">
                Nếu đơn vị vận hành bật LLM ngoài, nội dung tối thiểu đã che một
                phần có thể được gửi để phân tích.{" "}
                <Link className="underline" href="/privacy">
                  Chính sách dữ liệu
                </Link>
              </p>
            </div>
          </details>
        </div>
        <aside className="min-w-0 space-y-4">
          <TransactionCheck data={data} disabled={!writable} mutate={mutate} />

          <TransferDecision data={data} disabled={!writable} mutate={mutate} />
          {ended && !data.transfer_decision && (
            <section className="panel-pad space-y-3">
              <h2>Phiên đã kết thúc</h2>
              <p>
                {seconds === 0 ? "Phiên đã hết hạn." : STATUS[data.status]}{" "}
                Người gửi chưa ghi nhận lựa chọn chuyển khoản trong phiên này.
              </p>
            </section>
          )}
          {ended && sender && (
            <Link className="btn-primary w-full" href="/verification/new">
              Tạo phiên mới
            </Link>
          )}
          {sender && !ended && data.status !== "DRAFT" && (
            <button
              className="btn-ghost w-full"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Hủy phiên xác minh này? Bạn có thể tạo phiên mới để đối chiếu lại.",
                  )
                )
                  action("cancel");
              }}
            >
              Hủy phiên này
            </button>
          )}
          {data.expires_at && (
            <p className="text-sm text-slate-500">
              Hết hạn: {date(data.expires_at)}
            </p>
          )}
        </aside>
      </div>
      <details className="panel-pad">
        <summary className="cursor-pointer font-medium">
          Lịch sử diễn biến phiên
        </summary>
        <ol className="mt-4 space-y-3">
          {data.timeline
            .filter((e) => ACTION[e.action])
            .map((e, i) => (
              <li key={i}>
                {ACTION[e.action]}{" "}
                <span className="text-sm text-slate-500">· {date(e.at)}</span>
              </li>
            ))}
        </ol>
      </details>
    </div>
  );
}
