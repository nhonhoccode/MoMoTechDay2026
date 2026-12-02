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
const LABEL = {
  unanswered: "Chờ trả lời",
  awaiting_review: "Chờ người hỏi xem",
  accepted: "Người hỏi đã đánh dấu khớp",
  needs_clarification: "Cần làm rõ",
};

function QuestionCard({
  q,
  role,
  disabled,
  mutate,
  onTyping,
  readOnly,
}: {
  q: VerificationQuestion;
  readOnly: boolean;
  role: string;
  disabled: boolean;
  mutate: RoomMutation;
  onTyping: () => void;
}) {
  const [baseRevision, setBaseRevision] = useState(q.answer_revision);
  const mine = q.asker_role === role;
  const [answer, setAnswer] = useState(q.answer || "");
  const [editing, setEditing] = useState(!q.answer);
  const [clarify, setClarify] = useState(false);
  const [note, setNote] = useState("");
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
      const result = await mutate(`questions/${q.id}/answer`, {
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
  async function review(status: "accepted" | "needs_clarification") {
    setBusy(true);
    setError("");
    try {
      await mutate(`questions/${q.id}/review`, {
        client_message_id: actionId(
          status + ":" + note + ":" + q.answer_revision,
        ),
        status,
        expected_answer_revision: q.answer_revision,
        note: status === "needs_clarification" ? note : "",
      });
      setClarify(false);
      setNote("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const staleAnswer = baseRevision !== q.answer_revision;
  const showAnswerForm =
    !readOnly &&
    !mine &&
    (!q.answer || editing || q.review_status === "needs_clarification");
  return (
    <article
      id={`question-${q.id}`}
      aria-label={`Câu hỏi: ${q.question}`}
      className="rounded-2xl border border-[rgb(var(--line)/0.14)] bg-ink-900 p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          {mine
            ? "Bạn hỏi " + (role === "sender" ? "người nhận" : "người gửi")
            : (q.asker_role === "sender" ? "Người gửi" : "Người nhận") +
              " hỏi bạn"}
        </p>
        <span
          className={
            q.review_status === "accepted"
              ? "chip-safe"
              : q.review_status === "needs_clarification"
                ? "chip-critical"
                : "chip-neutral"
          }
        >
          {LABEL[q.review_status]}
        </span>
      </div>
      <h3 className="whitespace-pre-wrap break-words text-base font-semibold">
        {q.question}
      </h3>
      {q.answer && (
        <div className="mt-4 rounded-xl bg-ink-850 p-4">
          <p className="text-sm text-slate-500">
            {mine ? "Câu trả lời nhận được" : "Câu trả lời của bạn"}
          </p>
          <p className="mt-2 whitespace-pre-wrap break-words text-slate-200">
            {q.answer}
          </p>
        </div>
      )}
      {q.review_note && (
        <p className="mt-3 rounded-xl bg-banana-soft p-3 text-sm text-slate-200">
          <strong>Điều cần làm rõ: </strong>
          {q.review_note}
        </p>
      )}
      {mine && !q.answer && (
        <p className="mt-3 text-sm text-slate-500">
          {readOnly
            ? "Câu hỏi chưa được trả lời trong phiên này."
            : "Đã lưu câu hỏi. Câu trả lời của bên kia sẽ hiện ngay tại đây."}
        </p>
      )}
      {showAnswerForm && (
        <form className="mt-4 space-y-3" onSubmit={reply}>
          <label
            className="block text-sm font-medium text-white"
            htmlFor={`answer-${q.id}`}
          >
            Câu trả lời của bạn
          </label>
          <textarea
            id={`answer-${q.id}`}
            className="input"
            required
            maxLength={2000}
            rows={3}
            value={answer}
            onChange={(e) => {
              setAnswer(e.target.value);
              onTyping();
            }}
            disabled={disabled || busy}
            placeholder="Trả lời rõ thông tin mà bên kia đang hỏi…"
          />
          {q.answer && (
            <p className="text-sm text-slate-500">
              Bản bổ sung sẽ cần người hỏi xem lại.
            </p>
          )}
          {staleAnswer && (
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
          <button
            className="btn-primary"
            disabled={disabled || busy || !answer.trim() || staleAnswer}
          >
            {busy
              ? "Đang gửi…"
              : q.answer
                ? "Gửi câu trả lời bổ sung"
                : "Gửi câu trả lời"}
          </button>
        </form>
      )}
      {!mine && q.answer && !showAnswerForm && !disabled && (
        <button
          className="btn-ghost mt-3"
          onClick={() => {
            setAnswer(q.answer || "");
            setBaseRevision(q.answer_revision);
            setEditing(true);
          }}
        >
          Sửa hoặc bổ sung
        </button>
      )}
      {mine && q.answer && !disabled && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {q.review_status !== "accepted" && (
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() => review("accepted")}
              >
                Khớp thông tin tôi biết
              </button>
            )}
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={() => setClarify(!clarify)}
            >
              Cần làm rõ
            </button>
          </div>
          {clarify && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                review("needs_clarification");
              }}
            >
              <label className="block text-sm">
                Bạn muốn bên kia làm rõ điều gì?
                <textarea
                  className="input mt-2"
                  maxLength={500}
                  required
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ví dụ: vì sao số tiền khác với thỏa thuận trước đó?"
                />
              </label>
              <button className="btn-ghost" disabled={busy || !note.trim()}>
                Gửi yêu cầu làm rõ
              </button>
            </form>
          )}
        </div>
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
  const [tab, setTab] = useState<"incoming" | "mine">(
    data.role === "sender" &&
      data.verification_questions.some((q) => q.asker_role === data.role) &&
      !data.verification_questions.some((q) => q.asker_role !== data.role)
      ? "mine"
      : "incoming",
  );
  const [question, setQuestion] = useState("");
  const [manualAsk, setManualAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const actionId = useActionId();
  const own = data.verification_questions.filter(
    (q) => q.asker_role === data.role,
  );
  const incoming = data.verification_questions.filter(
    (q) => q.asker_role !== data.role,
  );
  const visible = tab === "incoming" ? incoming : own;
  const needAnswer = incoming.filter(
    (q) => !q.answer || q.review_status === "needs_clarification",
  ).length;
  const needReview = own.filter(
    (q) => q.review_status === "awaiting_review",
  ).length;
  const openAsk = manualAsk || (!own.length && !needAnswer);
  useEffect(() => {
    if (focus.kind === "ask") {
      setManualAsk(true);
      setTab("mine");
      setTimeout(() => input.current?.focus(), 0);
    } else if (focus.kind === "answer") setTab("incoming");
    else if (focus.kind === "review") setTab("mine");
    if (focus.question_id)
      setTimeout(
        () =>
          document
            .getElementById(`question-${focus.question_id}`)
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
      setTab("mine");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const suggestions =
    data.role === "sender"
      ? [
          "Khoản tiền này sẽ được dùng vào việc gì?",
          "Chúng ta đã thống nhất số tiền và thời điểm nào?",
          "Tôi có thể liên hệ lại qua kênh quen thuộc nào?",
        ]
      : [
          "Bạn đang chuyển khoản theo thỏa thuận nào giữa chúng ta?",
          "Bạn có thể xác nhận lại số tiền và mục đích không?",
          "Chúng ta có thể gọi lại qua kênh đã biết nào?",
        ];
  return (
    <section
      className="panel overflow-hidden"
      aria-label="Câu hỏi xác minh hai bên"
    >
      <div className="border-b border-[rgb(var(--line)/0.1)] px-4 py-4 sm:px-6">
        <h2 className="text-lg">Hỏi và đối chiếu cùng nhau</h2>
        <p className="mt-1 text-sm text-slate-500">
          Mỗi câu hỏi có câu trả lời riêng. Người đặt câu hỏi tự đánh dấu khớp
          hoặc yêu cầu làm rõ.
        </p>
        <span
          className={`${data.verification_progress.ready ? "chip-safe" : "chip-neutral"} mt-3`}
        >
          {data.verification_progress.ready
            ? "Đã hoàn tất các mục đối chiếu"
            : `Đã đối chiếu ${data.verification_progress.accepted_questions}/${data.verification_progress.total_questions} câu`}
        </span>
        <div
          className="mt-4 flex gap-2"
          role="tablist"
          aria-label="Câu hỏi của hai bên"
        >
          <button
            role="tab"
            aria-selected={tab === "incoming"}
            className={`${tab === "incoming" ? "btn-primary" : "btn-ghost"} min-w-0 flex-1 !px-3 !text-sm sm:!text-base`}
            onClick={() => setTab("incoming")}
          >
            Cần tôi trả lời{needAnswer ? ` (${needAnswer})` : ""}
          </button>
          <button
            role="tab"
            aria-selected={tab === "mine"}
            className={`${tab === "mine" ? "btn-primary" : "btn-ghost"} min-w-0 flex-1 !px-3 !text-sm sm:!text-base`}
            onClick={() => setTab("mine")}
          >
            Tôi đã hỏi{needReview ? ` (${needReview} mới)` : ""}
          </button>
        </div>
      </div>
      <div className="space-y-4 p-4 sm:p-6" role="tabpanel">
        <div className="space-y-4">
          {data.verification_questions.map((q) => (
            <div
              key={q.id}
              hidden={(q.asker_role === data.role) !== (tab === "mine")}
            >
              <QuestionCard
                q={q}
                role={data.role}
                disabled={disabled}
                mutate={mutate}
                onTyping={onTyping}
                readOnly={FINAL.includes(data.status)}
              />
            </div>
          ))}
          {!visible.length && (
            <div className="rounded-2xl bg-ink-850 p-5">
              <h3>
                {tab === "incoming"
                  ? "Chưa có câu hỏi dành cho bạn"
                  : "Bạn chưa đặt câu hỏi cho bên kia"}
              </h3>
              <p className="mt-2 text-sm">
                {tab === "incoming"
                  ? "Bạn có thể đặt câu hỏi trước bằng ô bên dưới. Khi bên kia hỏi, câu hỏi sẽ hiện ngay tại đây."
                  : "Hãy hỏi về mục đích chuyển tiền hoặc thông tin hai bên đã biết từ trước."}
              </p>
            </div>
          )}
        </div>
        {!disabled && openAsk && (
          <form
            className="space-y-3 border-t border-[rgb(var(--line)/0.12)] pt-5"
            onSubmit={ask}
          >
            <label
              htmlFor="new-verification-question"
              className="block font-medium text-white"
            >
              Đặt câu hỏi cho{" "}
              {data.role === "sender" ? "người nhận" : "người gửi"}
            </label>
            <details>
              <summary className="cursor-pointer text-sm text-slate-500">
                Chọn gợi ý câu hỏi
              </summary>
              <div className="mt-3 flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button
                    type="button"
                    key={s}
                    className="rounded-full border border-[rgb(var(--line)/0.14)] px-3 py-2 text-left text-sm text-slate-400 hover:text-white"
                    disabled={own.length >= 5}
                    onClick={() => {
                      setQuestion(s);
                      input.current?.focus();
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </details>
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
              placeholder="Nhập điều bạn cần bên kia xác nhận…"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                {own.length >= 5
                  ? "Đã dùng đủ 5 câu hỏi trong phiên."
                  : `Còn ${5 - own.length} câu hỏi. Không hỏi OTP, mật khẩu hoặc bí mật.`}
              </p>
              <button
                className="btn-primary"
                disabled={busy || own.length >= 5 || !question.trim()}
              >
                {busy ? "Đang gửi…" : "Gửi câu hỏi"}
              </button>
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
            {own.length
              ? "Đặt thêm câu hỏi"
              : `Đặt câu hỏi cho ${data.role === "sender" ? "người nhận" : "người gửi"}`}
          </button>
        )}
      </div>
    </section>
  );
}
