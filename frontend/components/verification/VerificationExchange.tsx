"use client";
import { useState } from "react";
import { Verification, RoomMutation } from "@/lib/verification";
import styles from "./room.module.css";

export default function VerificationExchange({
  data,
  mutate,
  disabled,
  ended,
  onTyping,
}: {
  data: Verification;
  mutate: RoomMutation;
  disabled: boolean;
  ended: boolean;
  onTyping: () => void;
}) {
  const exchange = data.verification_exchange;
  const sender = data.role === "sender";
  const [answers, setAnswers] = useState<string[]>(() =>
    exchange.questions.map(() => ""),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || disabled || !exchange.can_respond) return;
    setBusy(true);
    setError("");
    try {
      await mutate("responses", { answers: answers.map((s) => s.trim()) });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div
        className={styles.thread}
        role="log"
        aria-label="Yêu cầu và phản hồi"
        aria-live="polite"
      >
        <article className={styles.row + (sender ? " " + styles.mine : "")}>
          <div className={styles.bubble}>
            <div className="mb-2 text-sm text-slate-500">Yêu cầu xác thực</div>
            {exchange.questions.map((q, i) => (
              <p key={i} className={i ? "mt-3" : ""}>
                {q}
              </p>
            ))}
            {!exchange.questions.length && <p>Yêu cầu chưa có câu hỏi.</p>}
          </div>
        </article>
        {exchange.submitted && (
          <article className={styles.row + (!sender ? " " + styles.mine : "")}>
            <div className={styles.bubble}>
              <div className="mb-2 text-sm text-slate-500">Câu trả lời</div>
              {exchange.answers.map((text, i) => (
                <div key={i} className={i ? "mt-4" : ""}>
                  {exchange.questions.length > 1 && (
                    <div className={styles.quote}>{exchange.questions[i]}</div>
                  )}
                  <p>{text || "Chưa có câu trả lời được lưu cho câu này."}</p>
                </div>
              ))}
            </div>
          </article>
        )}
        {!ended &&
          (exchange.submitted
            ? !sender && (
                <p className={styles.system}>
                  Đã gửi một lần. Chờ người gửi quyết định.
                </p>
              )
            : sender && <p className={styles.system}>Đang chờ câu trả lời.</p>)}
      </div>
      {!ended && !sender && exchange.can_respond && (
        <form
          className={styles.dock}
          onSubmit={submit}
          aria-label="Trả lời một lần"
        >
          {exchange.questions.map((q, i) => (
            <div key={i} className="mb-3">
              <label
                htmlFor={"verification-answer-" + i}
                className={
                  exchange.questions.length === 1
                    ? "sr-only"
                    : "mb-2 block text-sm"
                }
              >
                {exchange.questions.length === 1 ? "Câu trả lời của bạn" : q}
              </label>
              <textarea
                id={"verification-answer-" + i}
                className="input"
                rows={2}
                required
                maxLength={2000}
                value={answers[i] || ""}
                disabled={disabled || busy}
                placeholder="Nhập câu trả lời…"
                onChange={(e) => {
                  setAnswers(
                    exchange.questions.map((_, n) =>
                      n === i ? e.target.value : answers[n] || "",
                    ),
                  );
                  onTyping();
                }}
              />
            </div>
          ))}
          <div className="flex items-center gap-3">
            <p className="flex-1 text-sm text-slate-500">
              Chỉ gửi được một lần.
            </p>
            <button
              className="btn-primary"
              disabled={
                disabled ||
                busy ||
                exchange.questions.some((_, i) => !answers[i]?.trim())
              }
            >
              {busy ? "Đang gửi…" : "Gửi câu trả lời"}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-critical-400">
              {error}
            </p>
          )}
        </form>
      )}
    </>
  );
}
