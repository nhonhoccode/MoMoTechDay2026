"use client";
import { useEffect, useRef, useState } from "react";
import { Verification, RoomMutation, money, date } from "@/lib/verification";

export default function TransferDecision({
  data,
  disabled,
  mutate,
}: {
  data: Verification;
  disabled: boolean;
  mutate: RoomMutation;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [version, setVersion] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stale = version !== data.version;
  const hasReply = data.verification_questions.some(
    (q) => q.asker_role === "sender" && q.answer,
  );
  function open(value: "APPROVED" | "REJECTED") {
    setChoice(value);
    setVersion(data.version);
    setNote("");
    setError("");
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (disabled) dialog.current?.close();
  }, [disabled]);
  async function decide(e: React.FormEvent) {
    e.preventDefault();
    if (stale || busy) return;
    setBusy(true);
    setError("");
    try {
      await mutate("decision", {
        decision: choice,
        expected_version: version,
        human_confirmed: true,
        note,
      });
      dialog.current?.close();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (data.transfer_decision)
    return (
      <section
        className="panel-pad space-y-3"
        aria-label="Quyết định của người gửi"
      >
        <span className="chip-neutral">Quyết định của người gửi</span>
        <h2>
          {data.transfer_decision === "will_transfer"
            ? "Người gửi đã chọn chuyển khoản"
            : "Người gửi đã chọn không chuyển khoản"}
        </h2>
        <p className="break-words">
          {money(data.amount_vnd)} · {data.recipient_label}
        </p>
        {data.decided_at && <p className="text-sm">{date(data.decided_at)}</p>}
        {data.decision_context.note && (
          <p className="whitespace-pre-wrap break-words">
            Lý do: {data.decision_context.note}
          </p>
        )}
        <p className="text-sm">
          {data.transfer_decision === "will_transfer"
            ? "Người gửi thực hiện chuyển tiền riêng tại ngân hàng hoặc ví của mình."
            : "Phiên đã kết thúc."}
        </p>
      </section>
    );
  if (data.role !== "sender")
    return (
      <p className="px-1 text-sm text-slate-500">
        Người gửi đọc phản hồi và tự quyết định chuyển hay không.
      </p>
    );
  return (
    <>
      <section className="panel-pad space-y-3" id="sender-decision">
        <h2>
          {hasReply ? "Bạn thấy phản hồi ổn chưa?" : "Quyết định của bạn"}
        </h2>
        <p className="text-sm">
          {hasReply
            ? "Nếu thấy ổn, bạn có thể chọn chuyển khoản. Nếu còn thắc mắc, hãy hỏi thêm trong phiên."
            : "Câu trả lời sẽ hiện trong phiên để bạn đọc. Bạn luôn tự quyết định chuyển hay không."}
        </p>
        <button
          className="btn-primary w-full"
          disabled={disabled}
          onClick={() => open("APPROVED")}
        >
          Tôi sẽ chuyển khoản
        </button>
        <button
          className="btn-ghost w-full"
          disabled={disabled}
          onClick={() => open("REJECTED")}
        >
          Tôi không chuyển khoản
        </button>
      </section>
      <dialog
        ref={dialog}
        aria-labelledby="transfer-choice-title"
        className="m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-2xl border border-[rgb(var(--line)/0.15)] bg-ink-900 p-0 text-slate-300 backdrop:bg-black/50"
      >
        <form
          onSubmit={decide}
          className="max-h-[85dvh] space-y-4 overflow-y-auto p-5 sm:p-7"
        >
          <h2 id="transfer-choice-title" className="text-xl">
            {choice === "APPROVED"
              ? "Bạn chọn chuyển khoản?"
              : "Bạn chọn không chuyển khoản?"}
          </h2>
          <div className="rounded-xl bg-ink-850 p-4">
            <p className="break-words text-2xl font-semibold text-white">
              {money(data.amount_vnd)}
            </p>
            <p className="mt-2 break-words">
              Người nhận: <strong>{data.recipient_label}</strong>
            </p>
            <p className="mt-1 break-words">{data.purpose}</p>
          </div>
          <p className="text-sm">
            Ứng dụng ghi nhận lựa chọn của bạn. Bạn thực hiện chuyển tiền riêng
            tại ngân hàng hoặc ví.
          </p>
          {stale && (
            <p role="alert" className="rounded-xl bg-banana-soft p-4">
              Phiên vừa có phản hồi mới. Đóng hộp này để đọc rồi chọn lại.
            </p>
          )}
          <details>
            <summary className="cursor-pointer text-sm">
              Thêm ghi chú (tùy chọn)
            </summary>
            <label className="mt-3 block text-sm">
              Ghi chú của bạn
              <textarea
                className="input mt-2"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={busy}
              />
            </label>
          </details>
          {error && (
            <p className="text-sm text-critical-400" role="alert">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button className="btn-primary flex-1" disabled={busy || stale}>
              {busy
                ? "Đang ghi nhận…"
                : choice === "APPROVED"
                  ? "Ghi nhận: tôi sẽ chuyển khoản"
                  : "Ghi nhận: tôi không chuyển khoản"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Quay lại
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
