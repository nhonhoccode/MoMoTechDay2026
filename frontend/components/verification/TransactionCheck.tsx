"use client";
import { useState } from "react";
import { Verification, RoomMutation, money } from "@/lib/verification";
import { useActionId } from "./QuestionsPanel";

export default function TransactionCheck({
  data,
  disabled,
  mutate,
}: {
  data: Verification;
  disabled: boolean;
  mutate: RoomMutation;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const actionId = useActionId();
  const mine = data.participant_confirmations[data.role];
  async function confirm(value: boolean) {
    setBusy(true);
    setError("");
    try {
      await mutate("confirm-transaction", {
        client_message_id: actionId(String(value) + ":" + (mine?.at || "")),
        confirmed: value,
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="transaction-check" className="panel-pad space-y-4">
      <div>
        <h2>Đối chiếu khoản tiền</h2>
        <p className="mt-1 text-sm text-slate-500">
          Hai bên cùng kiểm tra thông tin này.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-sm text-slate-500">Người nhận</dt>
          <dd className="font-medium text-white">{data.recipient_label}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-500">Số tiền</dt>
          <dd className="text-2xl font-semibold text-white">
            {money(data.amount_vnd)}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-sm text-slate-500">Mục đích</dt>
          <dd className="break-words text-slate-200">{data.purpose}</dd>
        </div>
      </dl>
      <div className="space-y-2 border-t border-[rgb(var(--line)/0.1)] pt-3">
        {(["sender", "recipient"] as const).map((role) => (
          <div
            key={role}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span>
              {role === "sender" ? "Người gửi" : "Người nhận"}
              {data.role === role ? " (bạn)" : ""}
            </span>
            <span
              className={
                data.participant_confirmations[role]?.confirmed
                  ? "text-safe-400"
                  : "text-slate-500"
              }
            >
              {data.participant_confirmations[role]?.confirmed
                ? "Đã đối chiếu"
                : "Chưa đối chiếu"}
            </span>
          </div>
        ))}
      </div>
      {!disabled && (
        <button
          className={
            mine?.confirmed ? "btn-ghost w-full" : "btn-primary w-full"
          }
          disabled={busy}
          onClick={() => confirm(!mine?.confirmed)}
        >
          {busy
            ? "Đang lưu…"
            : mine?.confirmed
              ? "Tôi cần kiểm tra lại"
              : "Thông tin đúng với tôi"}
        </button>
      )}
      <p className="text-sm text-slate-500">{data.identity_note}</p>
      {error && (
        <p role="alert" className="text-sm text-critical-400">
          {error}
        </p>
      )}
    </section>
  );
}
