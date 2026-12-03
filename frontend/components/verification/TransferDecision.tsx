"use client";
import { useEffect, useRef, useState } from "react";
import {
  Verification,
  RoomMutation,
  money,
  notifyPendingChanged,
} from "@/lib/verification";
import styles from "./room.module.css";

type Choice = "APPROVED" | "REJECTED";
export default function TransferDecision({
  data,
  disabled,
  mutate,
  showActions,
  request,
}: {
  data: Verification;
  disabled: boolean;
  mutate: RoomMutation;
  showActions: boolean;
  request?: { choice: Choice; nonce: number };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState<Choice>("APPROVED");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function open(value: Choice) {
    setChoice(value);
    setVersion(data.version);
    setError("");
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (request) open(request.choice);
  }, [request?.nonce]);
  useEffect(() => {
    if (disabled) dialog.current?.close();
  }, [disabled]);
  async function decide(e: React.FormEvent) {
    e.preventDefault();
    if (version !== data.version || busy) return;
    setBusy(true);
    setError("");
    try {
      await mutate("decision", {
        decision: choice,
        expected_version: version,
        human_confirmed: true,
      });
      notifyPendingChanged();
      dialog.current?.close();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (data.role !== "sender" || data.transfer_decision) return null;
  return (
    <>
      {showActions && (
        <div className={styles.actions} aria-label="Quyết định chuyển khoản">
          <button
            className={styles.secondary}
            disabled={disabled}
            onClick={() => open("REJECTED")}
          >
            Không chuyển
          </button>
          <button
            className={styles.primary}
            disabled={disabled}
            onClick={() => open("APPROVED")}
          >
            Chuyển khoản
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="sheet sm:max-w-sm"
        aria-labelledby="decision-title"
      >
        <form onSubmit={decide}>
          <span className="sheet-grip" aria-hidden />
          <h2 id="decision-title" className="text-lg font-bold text-white">
            {choice === "APPROVED"
              ? "Tiếp tục chuyển khoản?"
              : "Không chuyển khoản?"}
          </h2>
          <div className="mt-3 rounded-xl bg-[rgb(var(--line)/0.04)] px-4 py-3">
            <p className="font-display text-2xl font-bold tabular-nums text-white">
              {money(data.amount_vnd)}
            </p>
            <p className="break-words text-sm text-slate-500">tới {data.recipient_label}</p>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            {choice === "APPROVED"
              ? "Bạn thực hiện chuyển tiền trong ứng dụng ngân hàng hoặc ví của mình."
              : "Lựa chọn này sẽ kết thúc phiên xác thực."}
          </p>
          {version !== data.version && (
            <p className="mt-3 text-sm text-critical-400" role="alert">
              Có phản hồi mới. Quay lại đọc rồi chọn tiếp.
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-critical-400">
              {error}
            </p>
          )}
          <div className={styles.actions + " mt-5"}>
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Quay lại
            </button>
            <button
              className={styles.primary}
              disabled={disabled || busy || version !== data.version}
            >
              {busy ? "Đang lưu…" : "Xác nhận"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
