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
  const [checked, setChecked] = useState(false);
  const [ack, setAck] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stale = version !== data.version;
  const incomplete = !data.verification_progress.ready;
  function open(value: "APPROVED" | "REJECTED") {
    setChoice(value);
    setVersion(data.version);
    setChecked(false);
    setAck(false);
    setNote("");
    setError("");
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (disabled) dialog.current?.close();
  }, [disabled]);
  async function decide(e: React.FormEvent) {
    e.preventDefault();
    if (stale) return;
    setBusy(true);
    setError("");
    try {
      await mutate("decision", {
        decision: choice,
        expected_version: version,
        human_confirmed: checked,
        acknowledge_incomplete: ack,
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
        <span
          className={
            data.transfer_decision === "will_transfer"
              ? "chip-safe"
              : "chip-critical"
          }
        >
          Quyết định của người gửi
        </span>
        <h2>
          {data.transfer_decision === "will_transfer"
            ? "Người gửi đã chọn chuyển khoản"
            : "Người gửi đã chọn không chuyển khoản"}
        </h2>
        <p>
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
            ? "Đây là lựa chọn tiếp tục chuyển khoản. Việc chuyển tiền được thực hiện riêng tại ngân hàng hoặc ví của người gửi."
            : "Phiên đã kết thúc và không nhận thêm phản hồi."}
        </p>
        {data.decision_context.acknowledged_incomplete && (
          <p className="text-sm">
            Người gửi đã xem và chấp nhận rằng vẫn còn mục chưa đối chiếu xong.
          </p>
        )}
      </section>
    );
  if (data.role !== "sender")
    return (
      <p className="px-1 text-sm text-slate-500">
        Quyết định chuyển hay không luôn do người gửi thực hiện.
      </p>
    );
  return (
    <>
      <section className="panel-pad space-y-3" id="sender-decision">
        <h2>Bạn quyết định chuyển hay không</h2>
        <p className="text-sm">
          {data.verification_progress.ready
            ? "Hai bên đã hoàn tất các mục đối chiếu. Hãy tự xem xét trước khi quyết định."
            : "Bạn có thể chờ đối chiếu thêm hoặc tự quyết định sau khi xác minh qua kênh khác."}
        </p>
        <button
          className={
            data.verification_progress.ready
              ? "btn-primary w-full"
              : "btn-ghost w-full"
          }
          disabled={disabled}
          onClick={() => open("APPROVED")}
        >
          Tôi sẽ chuyển khoản
        </button>
        <button
          className="btn-danger w-full"
          disabled={disabled}
          onClick={() => open("REJECTED")}
        >
          Tôi không chuyển khoản
        </button>
        <p className="text-sm text-slate-500">
          AI chỉ hỗ trợ. Quyết định này luôn do bạn thực hiện.
        </p>
      </section>
      <dialog
        ref={dialog}
        className="m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-2xl border border-[rgb(var(--line)/0.15)] bg-ink-900 p-0 text-slate-300 backdrop:bg-black/50"
        onCancel={() => {
          if (busy) dialog.current?.close();
        }}
      >
        <form
          onSubmit={decide}
          className="max-h-[85dvh] space-y-5 overflow-y-auto p-5 sm:p-7"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl">
              {choice === "APPROVED"
                ? "Xác nhận lựa chọn chuyển khoản"
                : "Xác nhận không chuyển khoản"}
            </h2>
            <button
              type="button"
              className="btn-ghost shrink-0 !px-3"
              aria-label="Đóng xác nhận"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Đóng
            </button>
          </div>
          <div className="rounded-xl bg-ink-850 p-4">
            <p className="text-2xl font-semibold text-white">
              {money(data.amount_vnd)}
            </p>
            <p className="mt-2">
              Người nhận: <strong>{data.recipient_label}</strong>
            </p>
            <p className="mt-1 break-words">{data.purpose}</p>
          </div>
          {incomplete && (
            <section className="rounded-xl border border-[rgb(var(--line)/0.15)] p-4">
              <h3>Còn mục chưa hoàn tất</h3>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
                {data.verification_progress.issues.map((item) => (
                  <li className="break-words" key={item.code}>
                    {item.label}
                  </li>
                ))}
              </ul>
              {choice === "APPROVED" && (
                <label className="mt-4 flex gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={ack}
                    disabled={busy || stale}
                    onChange={(e) => setAck(e.target.checked)}
                  />
                  Tôi đã xem các mục chưa hoàn tất và vẫn chọn chuyển sau khi tự
                  xác minh.
                </label>
              )}
            </section>
          )}
          {stale && (
            <div role="alert" className="rounded-xl bg-banana-soft p-4">
              <p>
                Phiên vừa có cập nhật. Hãy xem lại câu trả lời hoặc thông tin
                mới trước khi xác nhận.
              </p>
              <button
                className="btn-ghost mt-3"
                type="button"
                onClick={() => {
                  setVersion(data.version);
                  setChecked(false);
                  setAck(false);
                }}
              >
                Tôi đã xem cập nhật
              </button>
            </div>
          )}
          <label className="block text-sm">
            Lý do của bạn (tùy chọn)
            <textarea
              className="input mt-2"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="flex gap-3 text-sm">
            <input
              type="checkbox"
              checked={checked}
              disabled={busy || stale}
              onChange={(e) => setChecked(e.target.checked)}
            />
            Tôi hiểu đây là quyết định của tôi. Ứng dụng chỉ ghi nhận lựa chọn
            và không tự chuyển tiền.
          </label>
          {error && (
            <p className="text-sm text-critical-400" role="alert">
              {error}
            </p>
          )}
          <button
            className="btn-primary w-full"
            disabled={
              busy ||
              stale ||
              !checked ||
              (choice === "APPROVED" && incomplete && !ack)
            }
          >
            {busy
              ? "Đang ghi nhận…"
              : choice === "APPROVED"
                ? "Ghi nhận: tôi sẽ chuyển khoản"
                : "Ghi nhận: tôi không chuyển khoản"}
          </button>
        </form>
      </dialog>
    </>
  );
}
