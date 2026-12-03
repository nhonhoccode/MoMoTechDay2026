"use client";
import { useState } from "react";
import {
  Verification,
  RoomMutation,
  notifyPendingChanged,
} from "@/lib/verification";
import styles from "./room.module.css";
import VoiceInput from "@/components/VoiceInput";

/**
 * The body of the verification card: the question that was asked, the answer
 * once it arrives, and — for the recipient only — the one form that sends it.
 *
 * Deliberately not a chat thread. There is exactly one question and one answer,
 * so a thread left a tall empty room with a sentence floating in the middle.
 *
 * When the recipient can answer, this owns the card's footer too, so the send
 * button sits in the same place as the sender's decision buttons.
 */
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
  const canAnswer = !ended && !sender && exchange.can_respond;
  const [answers, setAnswers] = useState<string[]>(() =>
    exchange.questions.map(() => ""),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const single = exchange.questions.length === 1;
  const incomplete = exchange.questions.some((_, i) => !answers[i]?.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || disabled || !exchange.can_respond) return;
    setBusy(true);
    setError("");
    try {
      await mutate("responses", { answers: answers.map((s) => s.trim()) });
      notifyPendingChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function change(i: number, value: string) {
    setAnswers(
      exchange.questions.map((_, n) => (n === i ? value : answers[n] || "")),
    );
    onTyping();
  }

  const inner = (
    <>
      <div className={styles.body}>
        <div className={styles.block}>
          <p className={styles.label}>
            {sender ? "Câu hỏi anh/chị đã gửi" : "Câu hỏi cần trả lời"}
          </p>
          {exchange.questions.map((q, i) => (
            <p key={i} className={styles.question}>
              {q}
            </p>
          ))}
          {!exchange.questions.length && (
            <p className={styles.question}>Yêu cầu chưa có câu hỏi.</p>
          )}
        </div>

        {exchange.submitted && (
          <div className={styles.block}>
            <p className={styles.label}>
              {sender ? "Câu trả lời nhận được" : "Câu trả lời của anh/chị"}
            </p>
            {exchange.answers.map((text, i) => (
              <div key={i} className={i ? "mt-3" : ""}>
                {!single && (
                  <p className={styles.label}>{exchange.questions[i]}</p>
                )}
                <p className={styles.answer}>
                  {text || "Chưa có câu trả lời được lưu cho câu này."}
                </p>
              </div>
            ))}
            {sender && !ended && (
              <p className={styles.hint}>
                Chỉ anh/chị biết câu trả lời đúng. Nếu khớp thì chuyển khoản;
                nếu không, dừng lại và gọi qua số đã biết từ trước.
              </p>
            )}
          </div>
        )}

        {canAnswer &&
          exchange.questions.map((q, i) => (
            <div key={i} className={styles.block}>
              <label
                htmlFor={"verification-answer-" + i}
                className={single ? "sr-only" : styles.label}
              >
                {single ? "Câu trả lời của bạn" : q}
              </label>
              <div className="relative mt-1.5">
                <textarea
                  id={"verification-answer-" + i}
                  className="input min-h-[88px] py-2.5 pr-[52px] text-sm"
                  rows={3}
                  required
                  maxLength={2000}
                  value={answers[i] || ""}
                  disabled={disabled || busy}
                  placeholder="Nhập câu trả lời, hoặc bấm micro để đọc…"
                  /* No browser help of any kind: a suggested completion is a
                     hint, and a hint is exactly what a scammer needs. */
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-form-type="other"
                  onChange={(e) => change(i, e.target.value)}
                />
                {!disabled && !busy && (
                  <span className="absolute right-2 top-2">
                    <VoiceInput
                      size="sm"
                      label="Đọc câu trả lời bằng giọng nói"
                      onText={(t) =>
                        change(i, ((answers[i] || "") + " " + t).trim())
                      }
                    />
                  </span>
                )}
              </div>
            </div>
          ))}

        {canAnswer && (
          <p className={styles.hint}>
            Chỉ gửi được một lần. Người gửi sẽ tự đối chiếu câu trả lời.
          </p>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
      </div>

      {canAnswer && (
        <div className={styles.foot}>
          <div className={styles.actions}>
            <button
              className={styles.primary}
              disabled={disabled || busy || incomplete}
            >
              {busy ? "Đang gửi…" : "Gửi câu trả lời"}
            </button>
          </div>
        </div>
      )}
    </>
  );

  return canAnswer ? (
    <form onSubmit={submit} aria-label="Trả lời một lần">
      {inner}
    </form>
  ) : (
    inner
  );
}
