"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { API_BASE, ApiError, apiGet, authHeaders, currentUser } from "@/lib/api";
import FullScreenPage from "@/components/FullScreenPage";
import Icon from "@/components/Icon";

type Answer = {
  reply: string;
  suggested_questions: string[];
  action_guidance: string[];
  sources: { id: string; title: string; url: string; publisher: string }[];
};
type Turn = {
  role: "user" | "assistant";
  content: string;
  answer?: Answer;
  status?: string;
  streaming?: boolean;
  interrupted?: boolean;
};
type Availability = { available: boolean; notice: string };

const STARTERS = [
  "Mẹ nhắn mượn tiền qua một tài khoản mới. Tôi nên xác nhận thế nào?",
  "Gợi ý câu hỏi xác thực trước khi đặt cọc mua hàng qua mạng.",
  "Người tuyển cộng tác viên yêu cầu nạp tiền làm nhiệm vụ. Tôi nên làm gì?",
];

async function streamAssistant(
  messages: { role: "user" | "assistant"; content: string }[],
  signal: AbortSignal,
  onStatus: (message: string) => void,
  onDelta: (text: string) => void,
): Promise<Answer> {
  const response = await fetch(`${API_BASE}/assistant/chat/stream`, {
    method: "POST",
    cache: "no-store",
    credentials: "include",
    signal,
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      ...authHeaders(),
    },
    body: JSON.stringify({ messages }),
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      /* keep the HTTP status message */
    }
    throw new ApiError(detail, response.status);
  }
  if (!response.body) throw new Error("Trợ lý chưa mở được luồng trả lời.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer: Answer | null = null;

  function dispatch(frame: string) {
    let event = "message";
    const data: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    const payload = JSON.parse(data.join("\n"));
    if (event === "status") onStatus(String(payload.message || "An Tâm đang suy nghĩ…"));
    else if (event === "delta") onDelta(String(payload.text || ""));
    else if (event === "done") answer = payload as Answer;
    else if (event === "error") throw new Error(payload.message || "AI chưa trả lời được.");
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary = /\r?\n\r?\n/.exec(buffer);
      while (boundary && boundary.index !== undefined) {
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        dispatch(frame);
        boundary = /\r?\n\r?\n/.exec(buffer);
      }
      if (done) {
        if (buffer.trim()) dispatch(buffer);
        break;
      }
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }

  if (!answer) throw new Error("Luồng kết thúc trước khi An Tâm gửi câu trả lời hoàn chỉnh.");
  return answer;
}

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
    setMessages([
      ...history,
      {
        role: "assistant",
        content: "",
        status: "Đang nhận tình huống…",
        streaming: true,
      },
    ]);
    try {
      const answer = await streamAssistant(
        context,
        controller.signal,
        (status) => {
          setMessages((current) => {
            const last = current[current.length - 1];
            if (!last || last.role !== "assistant" || !last.streaming) return current;
            const next = [...current];
            next[next.length - 1] = { ...last, status };
            return next;
          });
        },
        (text) => {
          setMessages((current) => {
            const last = current[current.length - 1];
            if (!last || last.role !== "assistant" || !last.streaming) return current;
            const next = [...current];
            next[next.length - 1] = { ...last, content: last.content + text };
            return next;
          });
        },
      );
      if (controller.signal.aborted) return;
      const memory = [
        answer.reply.slice(0, 1200),
        ...answer.suggested_questions.map((q, i) => `${i + 1}. ${q}`),
        ...answer.action_guidance,
      ].join("\n");
      setMessages((current) => {
        const last = current[current.length - 1];
        if (!last || last.role !== "assistant" || !last.streaming) return current;
        const next = [...current];
        next[next.length - 1] = {
          ...last,
          content: memory,
          answer,
          status: undefined,
          streaming: false,
        };
        return next;
      });
      setInput((current) => (current.trim() === content ? "" : current));
    } catch (e: any) {
      if (!controller.signal.aborted) {
        setError(e.message || "Chưa nhận được câu trả lời. Hãy thử lại.");
        setMessages((current) => {
          const last = current[current.length - 1];
          if (!last || last.role !== "assistant" || !last.streaming) return current;
          if (!last.content) return current.slice(0, -1);
          const next = [...current];
          next[next.length - 1] = {
            ...last,
            status: undefined,
            streaming: false,
            interrupted: true,
          };
          return next;
        });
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
      <header className="flex flex-none items-center justify-between gap-4 pb-4">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-paper" style={{ background: "var(--hero)" }}>
            <Icon name="sparkle" size={22} strokeWidth={1.8} />
          </span>
          <div>
            <h1 className="text-xl font-bold leading-tight text-white">Trợ lý An Tâm</h1>
            <p className="text-sm text-slate-500">
              Cùng bạn kiểm tra trước khi chuyển tiền
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button className="btn-ghost !min-h-[40px] !px-3.5 !text-sm" onClick={newTopic}>
            Chủ đề mới
          </button>
        )}
      </header>

      <div
        className="panel min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
        role="log"
        aria-label="Trò chuyện với trợ lý AI"
        aria-live="polite"
      >
        {messages.length === 0 && (
          <div className="mx-auto max-w-lg py-3">
            <p className="text-lg font-bold text-white">
              Bạn đang băn khoăn điều gì?
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-500">
              Kể lại tình huống hoặc nhờ gợi ý câu hỏi xác thực.
            </p>
            <div className="mt-5 grid gap-2">
              {STARTERS.map((text) => (
                <button
                  key={text}
                  className="option items-center text-sm leading-relaxed text-slate-300"
                  onClick={() => {
                    setInput(text);
                    field.current?.focus();
                  }}
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-momo-soft text-momo-text">
                    <Icon name="message" size={17} />
                  </span>
                  <span className="min-w-0 flex-1">{text}</span>
                  <Icon name="chevronRight" size={18} className="shrink-0 text-slate-600" />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-4">
          {messages.map((message, index) => (
            <article
              key={index}
              className={
                message.role === "user"
                  ? "ml-auto max-w-[88%] rounded-2xl rounded-tr-md bg-momo-soft px-4 py-3"
                  : "max-w-full rounded-2xl rounded-tl-md bg-ink-850 px-4 py-3"
              }
            >
              <p className="mb-1 text-xs font-semibold text-momo-text">
                {message.role === "user" ? "Bạn" : "An Tâm AI"}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
                {message.answer?.reply || message.content}
                {message.streaming && !!message.content && (
                  <span className="ml-1 inline-block h-4 w-1 animate-pulse rounded-sm bg-momo-text align-middle" aria-hidden />
                )}
              </p>
              {message.streaming && (
                <p className="mt-2 flex items-center gap-2 text-xs text-slate-500" role="status">
                  <span className="btn-spinner !h-3 !w-3 text-momo-text" aria-hidden />
                  {message.status || "An Tâm đang suy nghĩ…"}
                </p>
              )}
              {message.interrupted && (
                <p className="mt-2 text-xs text-critical-400" role="status">
                  Phản hồi bị ngắt giữa chừng. Hãy hỏi lại để nhận câu trả lời đầy đủ.
                </p>
              )}
              {!!message.answer?.suggested_questions.length && (
                <div className="mt-4 grid gap-2">
                  <p className="text-xs font-medium text-slate-500">
                    Chọn câu hỏi để dùng trong yêu cầu xác thực
                  </p>
                  {message.answer.suggested_questions.map((q) => (
                    <button
                      key={q}
                      onClick={() => chooseQuestion(q)}
                      className="option text-sm leading-relaxed text-slate-200"
                    >
                      <span className="min-w-0 flex-1">
                        {q}
                        <span className="mt-1 block text-xs font-semibold text-momo-text">
                          Dùng câu hỏi này →
                        </span>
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
          <div ref={end} />
        </div>
      </div>

      <div className="flex-none pt-3">
        {error && (
          <p
            className="note-critical mb-2 !block"
            role="alert"
          >
            {error}{" "}
            <button
              type="button"
              className="font-semibold underline"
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
                className="input min-h-[52px] resize-none !bg-ink-900 text-sm"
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
              className="btn-primary min-h-[52px] !px-4"
              aria-label="Gửi"
              disabled={
                busy || !input.trim() || availability?.available === false
              }
            >
              {busy ? <span className="btn-spinner" /> : <Icon name="send" size={20} strokeWidth={1.9} />}
              <span className="hidden sm:inline">{busy ? "Đang xem…" : "Gửi"}</span>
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
