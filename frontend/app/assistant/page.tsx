"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ApiError, apiGet, apiPost, currentUser } from "@/lib/api";
import FullScreenPage from "@/components/FullScreenPage";

type Answer = {
  reply: string;
  suggested_questions: string[];
  action_guidance: string[];
  sources: { id: string; title: string; url: string; publisher: string }[];
};
type Turn = { role: "user" | "assistant"; content: string; answer?: Answer };
type Availability = { available: boolean; notice: string };

const STARTERS = [
  "Mẹ nhắn mượn tiền qua một tài khoản mới. Tôi nên xác nhận thế nào?",
  "Gợi ý câu hỏi xác thực trước khi đặt cọc mua hàng qua mạng.",
  "Người tuyển cộng tác viên yêu cầu nạp tiền làm nhiệm vụ. Tôi nên làm gì?",
];

export default function AssistantPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [messages, setMessages] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  function loadStatus() {
    apiGet<Availability>("/assistant/status")
      .then(setAvailability)
      .catch(() => {
        setError("Chưa kết nối được trợ lý. Bạn có thể thử lại.");
      });
  }

  useEffect(() => {
    setUser(currentUser());
    try {
      const draft = sessionStorage.getItem("antam_assistant_draft");
      if (draft) {
        setInput(draft.slice(0, 3000));
        sessionStorage.removeItem("antam_assistant_draft");
      }
    } catch {
      /* input remains usable when storage is unavailable */
    }
    loadStatus();
    setReady(true);
    return () => active.current?.abort();
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages, busy]);

  function login() {
    try {
      sessionStorage.setItem("antam_after_login", "/assistant");
      sessionStorage.setItem("antam_assistant_draft", input);
    } catch {
      /* navigation still works */
    }
    router.push("/login");
  }

  function newTopic() {
    active.current?.abort();
    active.current = null;
    setMessages([]);
    setInput("");
    setError("");
    setBusy(false);
    field.current?.focus();
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!user) return login();
    if (!input.trim() || busy) return;
    const content = input.trim();
    const history = [...messages, { role: "user" as const, content }];
    let context = history
      .slice(-15)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 3000) }));
    while (
      context.reduce((n, m) => n + m.content.length, 0) > 11500 &&
      context.length > 1
    )
      context = context.slice(2);
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const answer = await apiPost<Answer>(
        "/assistant/chat",
        { messages: context },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      const memory = [
        answer.reply.slice(0, 1200),
        ...answer.suggested_questions.map((q, i) => `${i + 1}. ${q}`),
        ...answer.action_guidance,
      ].join("\n");
      setMessages([...history, { role: "assistant", content: memory, answer }]);
      setInput((current) => (current.trim() === content ? "" : current));
    } catch (e: any) {
      if (!controller.signal.aborted) {
        setError(e.message || "Chưa nhận được câu trả lời. Hãy thử lại.");
        if (e instanceof ApiError && e.status === 401) setUser(null);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  function chooseQuestion(question: string) {
    try {
      sessionStorage.setItem(
        "antam_question_draft",
        JSON.stringify({ question, owner_id: user?.id }),
      );
    } catch {
      setError(
        "Trình duyệt không giữ được câu hỏi. Bạn có thể sao chép câu hỏi trước khi chuyển màn hình.",
      );
      return;
    }
    router.push("/transfer");
  }

  if (!ready) return <div className="skeleton h-64" />;

  return (
    <section
      className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col"
      data-assistant-ui="chat"
    >
      <FullScreenPage />
      <header className="flex flex-none items-start justify-between gap-4 pb-4">
        <div>
          <h1 className="display text-2xl">Trợ lý An Tâm</h1>
          <p className="mt-1 text-sm text-slate-500">
            Cùng bạn kiểm tra trước khi chuyển tiền.
          </p>
        </div>
        {messages.length > 0 && (
          <button className="btn-ghost !px-3 !text-xs" onClick={newTopic}>
            Chủ đề mới
          </button>
        )}
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-[rgb(var(--line)/0.12)] bg-ink-950/60 p-4"
        role="log"
        aria-label="Trò chuyện với trợ lý AI"
        aria-live="polite"
      >
        {messages.length === 0 && (
          <div className="mx-auto max-w-lg py-5">
            <p className="text-base font-medium text-white">
              Bạn đang băn khoăn điều gì?
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Kể lại tình huống hoặc nhờ gợi ý câu hỏi xác thực.
            </p>
            <div className="mt-5 grid gap-2">
              {STARTERS.map((text) => (
                <button
                  key={text}
                  className="rounded-xl border border-[rgb(var(--line)/0.14)] px-4 py-3 text-left text-sm leading-relaxed text-slate-400 hover:border-[rgb(var(--banana))]"
                  onClick={() => {
                    setInput(text);
                    field.current?.focus();
                  }}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-5">
          {messages.map((message, index) => (
            <article
              key={index}
              className={
                message.role === "user"
                  ? "ml-auto max-w-[90%] rounded-2xl bg-banana-soft p-4"
                  : "max-w-full rounded-2xl border border-[rgb(var(--line)/0.1)] p-4"
              }
            >
              <p className="mb-2 text-xs font-medium text-slate-500">
                {message.role === "user" ? "Bạn" : "An Tâm AI"}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
                {message.answer?.reply || message.content}
              </p>
              {!!message.answer?.suggested_questions.length && (
                <div className="mt-4 grid gap-2">
                  <p className="text-xs text-slate-500">
                    Chọn câu hỏi để dùng trong yêu cầu xác thực
                  </p>
                  {message.answer.suggested_questions.map((q) => (
                    <button
                      key={q}
                      onClick={() => chooseQuestion(q)}
                      className="rounded-xl border border-[rgb(var(--banana)/0.4)] bg-banana-soft px-3 py-3 text-left text-sm leading-relaxed text-slate-200"
                    >
                      {q}
                      <span className="mt-1 block text-xs text-[rgb(var(--banana-text))]">
                        Dùng câu hỏi này →
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {!!message.answer?.action_guidance.length && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-400">
                  {message.answer.action_guidance.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              {!!message.answer?.sources.length && (
                <details className="mt-3 text-xs text-slate-500">
                  <summary className="cursor-pointer">Nguồn tham khảo</summary>
                  <ul className="mt-2 space-y-2">
                    {message.answer.sources.map((source) => (
                      <li key={source.id}>
                        <a
                          href={source.url}
                          target={
                            source.url.startsWith("https:")
                              ? "_blank"
                              : undefined
                          }
                          rel="noreferrer"
                          className="underline"
                        >
                          {source.title}
                        </a>
                        <span className="block">{source.publisher}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </article>
          ))}
          {busy && (
            <p className="py-2 text-sm text-slate-500" role="status">
              An Tâm đang xem tình huống…
            </p>
          )}
          <div ref={end} />
        </div>
      </div>

      <div className="flex-none pt-3">
        {error && (
          <p
            className="mb-2 rounded-xl bg-[rgb(var(--critical)/0.1)] px-3 py-2 text-sm text-critical-400"
            role="alert"
          >
            {error}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setError("");
                loadStatus();
              }}
            >
              Kiểm tra kết nối
            </button>
          </p>
        )}
        {availability && !availability.available && (
          <p className="mb-3 text-sm text-slate-500">
            Trợ lý AI chưa sẵn sàng. Bạn có thể{" "}
            <Link href="/transfer" className="underline">
              tạo yêu cầu với câu hỏi mẫu
            </Link>
            .
          </p>
        )}
        {user ? (
          <form onSubmit={send} className="flex items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Nội dung hỏi trợ lý</span>
              <textarea
                ref={field}
                className="input min-h-[52px] resize-none text-sm"
                rows={2}
                maxLength={3000}
                placeholder="Kể ngắn gọn tình huống của bạn…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    window.matchMedia("(min-width: 768px)").matches
                  ) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
            </label>
            <button
              className="btn-primary min-h-[52px] !px-5"
              disabled={
                busy || !input.trim() || availability?.available === false
              }
            >
              {busy ? "Đang xem…" : "Gửi"}
            </button>
          </form>
        ) : (
          <button className="btn-primary w-full" onClick={login}>
            Đăng nhập để hỏi trợ lý
          </button>
        )}
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          Không nhập OTP, mật khẩu hoặc giấy tờ. Nội dung được gửi tới AI; AI
          chỉ gợi ý, bạn tự quyết định.{" "}
          <Link href="/privacy" className="underline">
            Quyền riêng tư
          </Link>
        </p>
      </div>
    </section>
  );
}
