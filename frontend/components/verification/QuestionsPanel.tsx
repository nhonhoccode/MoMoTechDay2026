"use client";
import { useEffect, useRef, useState } from "react";
import {
  Verification,
  VerificationQuestion,
  RoomMutation,
  newRequestId,
  FINAL,
} from "@/lib/verification";

export function useActionId() {
  const last = useRef({ key: "", id: "" });
  return (key: string) => {
    if (last.current.key !== key) last.current = { key, id: newRequestId() };
    return last.current.id;
  };
}

function QuestionCard({
  q,
  role,
  disabled,
  readOnly,
  mutate,
  onTyping,
}: {
  q: VerificationQuestion;
  role: string;
  disabled: boolean;
  readOnly: boolean;
  mutate: RoomMutation;
  onTyping: () => void;
}) {
  const mine = q.asker_role === role;
  const [baseRevision, setBaseRevision] = useState(q.answer_revision);
  const [answer, setAnswer] = useState(q.answer || "");
  const [editing, setEditing] = useState(!q.answer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const actionId = useActionId();
  useEffect(() => {
    if (!editing) setAnswer(q.answer || "");
  }, [q.answer, editing]);
  async function reply(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await mutate("questions/" + q.id + "/answer", {
        client_message_id: actionId("answer:" + answer + ":" + baseRevision),
        answer,
        expected_answer_revision: baseRevision,
      });
      setBaseRevision(
        result.verification_questions.find((v) => v.id === q.id)
          ?.answer_revision || baseRevision + 1,
      );
      setEditing(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const stale = baseRevision !== q.answer_revision;
  const showForm = !readOnly && !mine && (!q.answer || editing);
  return (
    <article
      id={"question-" + q.id}
      aria-label={"Câu hỏi: " + q.question}
      className="rounded-2xl border border-[rgb(var(--line)/0.14)] bg-ink-900 p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          {mine
            ? "Bạn hỏi " + (role === "sender" ? "người nhận" : "người gửi")
            : (q.asker_role === "sender" ? "Người gửi" : "Người nhận") +
              " hỏi bạn"}
        </p>
        <span className="chip-neutral">
          {q.answer ? "Đã trả lời" : "Chờ trả lời"}
        </span>
      </div>
      <h3 className="whitespace-pre-wrap break-words text-base font-semibold">
        {q.question}
      </h3>
      {q.answer && (
        <div className="mt-4 rounded-xl bg-ink-850 p-4">
          <p className="text-sm text-slate-500">
            {mine ? "Phản hồi nhận được" : "Phản hồi của bạn"}
          </p>
          <p className="mt-2 whitespace-pre-wrap break-words text-slate-200">
            {q.answer}
          </p>
        </div>
      )}
      {!q.answer && (mine || readOnly) && (
        <p className="mt-3 text-sm text-slate-500">
          {readOnly
            ? "Chưa có phản hồi trong phiên này."
            : "Đang chờ bên kia trả lời…"}
        </p>
      )}
      {showForm && (
        <form className="mt-4 space-y-3" onSubmit={reply}>
          <label
            className="block text-sm font-medium text-white"
            htmlFor={"answer-" + q.id}
          >
            Câu trả lời của bạn
          </label>
          <textarea
            id={"answer-" + q.id}
            className="input"
            required
            maxLength={2000}
            rows={3}
            value={answer}
            disabled={disabled || busy}
            onChange={(e) => {
              setAnswer(e.target.value);
              onTyping();
            }}
            placeholder="Nhập câu trả lời để gửi lại cho bên kia…"
          />
          {stale && (
            <div role="alert">
              <p>Câu trả lời đã được cập nhật ở cửa sổ khác.</p>
              <button
                type="button"
                className="btn-ghost mt-2"
                onClick={() => {
                  setAnswer(q.answer || "");
                  setBaseRevision(q.answer_revision);
                }}
              >
                Xem câu trả lời mới
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-primary"
              disabled={disabled || busy || !answer.trim() || stale}
            >
              {busy ? "Đang gửi…" : "Gửi phản hồi"}
            </button>
            {q.answer && (
              <button
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={() => setEditing(false)}
              >
                Thôi chỉnh sửa
              </button>
            )}
          </div>
        </form>
      )}
      {!mine && q.answer && !showForm && !disabled && (
        <button
          className="btn-ghost mt-3"
          onClick={() => {
            setAnswer(q.answer || "");
            setBaseRevision(q.answer_revision);
            setEditing(true);
          }}
        >
          Bổ sung phản hồi
        </button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-critical-400">
          {error}
        </p>
      )}
    </article>
  );
}

export default function QuestionsPanel({
  data,
  disabled,
  mutate,
  focus,
  onTyping,
}: {
  data: Verification;
  disabled: boolean;
  mutate: RoomMutation;
  focus: { kind: string; question_id?: string; nonce: number };
  onTyping: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [manualAsk, setManualAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const actionId = useActionId();
  const own = data.verification_questions.filter(
    (q) => q.asker_role === data.role,
  );
  const openAsk = manualAsk || (data.role === "sender" && !own.length);
  useEffect(() => {
    if (focus.kind === "ask") {
      setManualAsk(true);
      setTimeout(() => input.current?.focus(), 0);
    }
    if (focus.question_id)
      setTimeout(
        () =>
          document
            .getElementById("question-" + focus.question_id)
            ?.scrollIntoView({ behavior: "smooth", block: "center" }),
        50,
      );
  }, [focus]);
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await mutate("questions", {
        client_question_id: actionId(question),
        question,
      });
      setQuestion("");
      setManualAsk(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel overflow-hidden" aria-label="Câu hỏi và phản hồi">
      <div className="border-b border-[rgb(var(--line)/0.1)] px-4 py-4 sm:px-6">
        <h2 className="text-lg">Câu hỏi & phản hồi</h2>
        <p className="mt-1 text-sm text-slate-500">
          {data.role === "sender"
            ? "Đọc phản hồi của người nhận rồi tự quyết định chuyển hay không."
            : "Trả lời câu hỏi rồi gửi lại. Người gửi sẽ nhận được ngay."}
        </p>
      </div>
      <div className="space-y-4 p-4 sm:p-6">
        {data.verification_questions.map((q) => (
          <QuestionCard
            key={q.id}
            q={q}
            role={data.role}
            disabled={disabled}
            mutate={mutate}
            onTyping={onTyping}
            readOnly={FINAL.includes(data.status)}
          />
        ))}
        {!data.verification_questions.length && (
          <p className="text-sm text-slate-500">Chưa có câu hỏi trong phiên.</p>
        )}
        {!disabled && openAsk && (
          <form
            className="space-y-3 border-t border-[rgb(var(--line)/0.12)] pt-4"
            onSubmit={ask}
          >
            <label
              htmlFor="new-verification-question"
              className="block font-medium text-white"
            >
              Đặt câu hỏi cho{" "}
              {data.role === "sender" ? "người nhận" : "người gửi"}
            </label>
            <textarea
              ref={input}
              id="new-verification-question"
              className="input"
              required
              maxLength={500}
              rows={2}
              value={question}
              disabled={busy || own.length >= 5}
              onChange={(e) => {
                setQuestion(e.target.value);
                onTyping();
              }}
              placeholder="Nhập điều bạn muốn hỏi…"
            />
            <p className="text-sm text-slate-500">
              Không hỏi OTP, mật khẩu hoặc bí mật.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-primary"
                disabled={busy || own.length >= 5 || !question.trim()}
              >
                {busy ? "Đang gửi…" : "Gửi câu hỏi"}
              </button>
              {manualAsk && (
                <button
                  className="btn-ghost"
                  type="button"
                  disabled={busy}
                  onClick={() => setManualAsk(false)}
                >
                  Để sau
                </button>
              )}
            </div>
            {error && (
              <p role="alert" className="text-sm text-critical-400">
                {error}
              </p>
            )}
          </form>
        )}
        {!disabled && !openAsk && own.length < 5 && (
          <button
            className="btn-ghost"
            onClick={() => {
              setManualAsk(true);
              setTimeout(() => input.current?.focus(), 0);
            }}
          >
            {data.role === "sender"
              ? "Hỏi thêm"
              : "Hỏi lại người gửi (tùy chọn)"}
          </button>
        )}
      </div>
    </section>
  );
}
