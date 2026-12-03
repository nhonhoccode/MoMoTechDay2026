"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { API_BASE, ApiError, apiGet, authHeaders, currentUser } from "@/lib/api";
import {
  assistantSessionTitle,
  deleteAssistantSessions,
  newAssistantSessionId,
  readAssistantSessions,
  writeAssistantSessions,
  type AssistantAnswer,
  type AssistantSession,
  type AssistantTurn,
} from "@/lib/assistant-sessions";
import FullScreenPage from "@/components/FullScreenPage";
import Icon from "@/components/Icon";

type Answer = AssistantAnswer;
type Turn = AssistantTurn;
type Availability = { available: boolean; notice: string };
type ScannerTool = "message" | "url" | "phone";

/** A stream that failed after sending text. `discard` means the server refused
 *  the answer, so what arrived was never validated and must not be kept. */
class AssistantStreamError extends Error {
  discard: boolean;
  constructor(message: string, discard: boolean) {
    super(message);
    this.discard = discard;
  }
}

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
    else if (event === "error")
      throw new AssistantStreamError(
        payload.message || "AI chưa trả lời được.",
        Boolean(payload.discard),
      );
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
  const [sessions, setSessions] = useState<AssistantSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const active = useRef<AbortController | null>(null);
  const sessionsRef = useRef<AssistantSession[]>([]);
  const pendingSessionId = useRef<string | null>(null);
  const pendingTurns = useRef<Turn[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  function writeStore(next: AssistantSession[], selectedId: string | null) {
    sessionsRef.current = next;
    setSessions(next);
    if (user?.id && !writeAssistantSessions(user.id, next, selectedId)) {
      setError("Trình duyệt không lưu được lịch sử này. Anh/chị có thể xóa bớt phiên cũ.");
    }
  }

  function persistSession(
    id: string,
    turns: Turn[],
    selectedId: string | null = id,
  ) {
    if (!user?.id) return;
    const savedTurns = turns
      .map((turn) => ({
        ...turn,
        status: undefined,
        streaming: false,
        interrupted: Boolean(turn.interrupted || turn.streaming),
      }))
      .filter((turn) => turn.content.trim() || turn.interrupted);
    if (!savedTurns.some((turn) => turn.role === "user")) return;

    const existing = sessionsRef.current.find((session) => session.id === id);
    const session: AssistantSession = {
      id,
      title: existing?.title || assistantSessionTitle(savedTurns),
      updatedAt: new Date().toISOString(),
      messages: savedTurns.slice(-80),
    };
    const next = [session, ...sessionsRef.current.filter((item) => item.id !== id)]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 20);
    writeStore(next, selectedId);
  }

  function stopGeneration() {
    const controller = active.current;
    if (!controller) return;
    controller.abort();
    const id = pendingSessionId.current;
    const turns = pendingTurns.current;
    if (id && turns.length) {
      const interrupted = turns.map((turn, index) =>
        index === turns.length - 1 && turn.role === "assistant"
          ? { ...turn, streaming: false, status: undefined, interrupted: true }
          : turn,
      );
      persistSession(id, interrupted, id);
      setMessages(interrupted);
    }
    active.current = null;
    pendingSessionId.current = null;
    pendingTurns.current = [];
    setBusy(false);
  }

  function scannerPrefill(tool: ScannerTool) {
    const source = input.trim() || [...messages].reverse().find((item) => item.role === "user")?.content || "";
    let text = source;
    if (tool === "url") {
      text = source.match(/https?:\/\/[^\s<>"']+|(?:www\.)?[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s<>"']*)?/i)?.[0] || "";
    } else if (tool === "phone") {
      text = source.match(/(?:\+?84|0)[\d\s().-]{8,16}\d/)?.[0]?.trim() || "";
    }
    try {
      sessionStorage.setItem("antam_scanner_draft", JSON.stringify({ tab: tool, text: text.slice(0, 4000) }));
    } catch {
      setError("Trình duyệt không giữ được bản nháp để mở công cụ quét.");
      return;
    }
    router.push(`/scanner?tab=${tool}`);
  }

  function loadStatus() {
    apiGet<Availability>("/assistant/status")
      .then(setAvailability)
      .catch(() => {
        setError("Chưa kết nối được trợ lý. Bạn có thể thử lại.");
      });
  }

  useEffect(() => {
    const account = currentUser();
    setUser(account);
    if (account?.id) {
      const stored = readAssistantSessions(account.id);
      sessionsRef.current = stored.sessions;
      setSessions(stored.sessions);
      const current = stored.sessions.find(
        (session) => session.id === stored.currentSessionId,
      );
      setCurrentSessionId(current?.id || null);
      setMessages(current?.messages || []);
    }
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
    return () => {
      const controller = active.current;
      const sessionId = pendingSessionId.current;
      const turns = pendingTurns.current;
      if (!controller || !sessionId || !user?.id || !turns.length) return;

      controller.abort();
      const interrupted = turns.map((turn, index) =>
        index === turns.length - 1 && turn.role === "assistant"
          ? { ...turn, streaming: false, status: undefined, interrupted: true }
          : turn,
      );
      const existing = sessionsRef.current.find((item) => item.id === sessionId);
      const session: AssistantSession = {
        id: sessionId,
        title: existing?.title || assistantSessionTitle(interrupted),
        updatedAt: new Date().toISOString(),
        messages: interrupted
          .map((turn) => ({
            ...turn,
            status: undefined,
            streaming: false,
            interrupted: Boolean(turn.interrupted || turn.streaming),
          }))
          .filter((turn) => turn.content.trim() || turn.interrupted)
          .slice(-80),
      };
      const next = [session, ...sessionsRef.current.filter((item) => item.id !== sessionId)]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 20);
      writeAssistantSessions(user.id, next, sessionId);
    };
  }, [user?.id]);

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
    stopGeneration();
    if (user?.id) writeStore(sessionsRef.current, null);
    setCurrentSessionId(null);
    setMessages([]);
    setInput("");
    setError("");
    setBusy(false);
    field.current?.focus();
  }

  function openSession(id: string) {
    if (active.current) stopGeneration();
    const session = sessionsRef.current.find((item) => item.id === id);
    if (!session) return;
    setCurrentSessionId(id);
    setMessages(session.messages);
    setInput("");
    setError("");
    if (user?.id) writeStore(sessionsRef.current, id);
  }

  function renameSession(session: AssistantSession) {
    setEditingSessionId(session.id);
    setEditingTitle(session.title);
  }

  function saveSessionTitle(event: FormEvent, id: string) {
    event.preventDefault();
    const title = editingTitle.trim().slice(0, 70);
    if (!title) return;
    const next = sessionsRef.current.map((session) =>
      session.id === id ? { ...session, title } : session,
    );
    writeStore(next, currentSessionId);
    setEditingSessionId(null);
    setEditingTitle("");
  }

  function removeSession(id: string) {
    if (!window.confirm("Xóa cuộc trò chuyện đã lưu trên thiết bị này?")) return;
    if (active.current && currentSessionId === id) stopGeneration();
    const next = sessionsRef.current.filter((session) => session.id !== id);
    const selectedId = currentSessionId === id ? null : currentSessionId;
    writeStore(next, selectedId);
    if (currentSessionId === id) {
      setCurrentSessionId(null);
      setMessages([]);
      setInput("");
    }
  }

  function removeAllSessions() {
    if (!user?.id || !sessionsRef.current.length) return;
    if (!window.confirm("Xóa toàn bộ lịch sử chatbot đã lưu trong trình duyệt này?")) return;
    if (active.current) stopGeneration();
    const removed = deleteAssistantSessions(user.id);
    sessionsRef.current = [];
    setSessions([]);
    setCurrentSessionId(null);
    setMessages([]);
    setInput("");
    if (!removed) setError("Không xóa được lịch sử trong trình duyệt này.");
  }

  function retryLast() {
    const lastQuestion = [...messages].reverse().find((message) => message.role === "user");
    if (lastQuestion) void send(undefined, lastQuestion.content);
  }

  async function send(event?: FormEvent, retryContent?: string) {
    event?.preventDefault();
    if (!user) return login();
    const content = (retryContent ?? input).trim();
    if (!content || busy) return;
    let retryIndex = -1;
    if (retryContent) {
      for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (messages[index].role === "user" && messages[index].content === content) {
          retryIndex = index;
          break;
        }
      }
    }
    const baseMessages = retryIndex >= 0 ? messages.slice(0, retryIndex + 1) : messages;
    const lastMessage = baseMessages[baseMessages.length - 1];
    const history =
      lastMessage?.role === "user" && lastMessage.content === content
        ? baseMessages
        : [...baseMessages, { role: "user" as const, content }];
    let context = history
      .slice(-15)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 3000) }));
    while (
      context.reduce((n, m) => n + m.content.length, 0) > 11500 &&
      context.length > 1
    )
      context = context.slice(2);
    const controller = new AbortController();
    const sessionId = currentSessionId || newAssistantSessionId();
    active.current = controller;
    pendingSessionId.current = sessionId;
    setCurrentSessionId(sessionId);
    setBusy(true);
    setError("");
    const pending = [
      ...history,
      {
        role: "assistant",
        content: "",
        status: "Đang nhận tình huống…",
        streaming: true,
      },
    ] as Turn[];
    pendingTurns.current = pending;
    setMessages(pending);
    try {
      const answer = await streamAssistant(
        context,
        controller.signal,
        (status) => {
          const pendingNow = pendingTurns.current;
          const pendingLast = pendingNow[pendingNow.length - 1];
          if (pendingLast?.role === "assistant") {
            pendingTurns.current = [
              ...pendingNow.slice(0, -1),
              { ...pendingLast, status },
            ];
          }
          setMessages((current) => {
            const last = current[current.length - 1];
            if (!last || last.role !== "assistant" || !last.streaming) return current;
            const next = [...current];
            next[next.length - 1] = { ...last, status };
            return next;
          });
        },
        (text) => {
          const pendingNow = pendingTurns.current;
          const pendingLast = pendingNow[pendingNow.length - 1];
          if (pendingLast?.role === "assistant") {
            pendingTurns.current = [
              ...pendingNow.slice(0, -1),
              { ...pendingLast, content: pendingLast.content + text },
            ];
          }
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
      const finishedTurns: Turn[] = [
        ...history,
        { role: "assistant", content: memory, answer },
      ];
      persistSession(sessionId, finishedTurns, sessionId);
      pendingSessionId.current = null;
      pendingTurns.current = [];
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
        // The server refused this answer, so the text that already arrived was
        // never validated. Drop the turn instead of keeping it as a truncated
        // reply — neither on screen nor in the saved history.
        const discard = e instanceof AssistantStreamError && e.discard;
        setError(e.message || "Chưa nhận được câu trả lời. Hãy thử lại.");
        const currentPending = pendingTurns.current;
        if (currentPending.length) {
          const last = currentPending[currentPending.length - 1];
          const failed =
            discard && last?.role === "assistant"
              ? currentPending.slice(0, -1)
              : currentPending.map((turn, index) =>
                  index === currentPending.length - 1 && turn.role === "assistant"
                    ? { ...turn, streaming: false, status: undefined, interrupted: !!turn.content }
                    : turn,
                );
          persistSession(sessionId, failed, sessionId);
        }
        pendingSessionId.current = null;
        pendingTurns.current = [];
        setMessages((current) => {
          const last = current[current.length - 1];
          if (!last || last.role !== "assistant" || !last.streaming) return current;
          if (discard || !last.content) return current.slice(0, -1);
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
        pendingSessionId.current = null;
        pendingTurns.current = [];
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

      {user && (
        <details className="panel mb-3 flex-none px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-200">
            Lịch sử trên thiết bị này ({sessions.length})
          </summary>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Chỉ lưu trong trình duyệt này, không gửi lên máy chủ và không được ứng dụng mã hóa. Có thể đổi tên hoặc xóa bất cứ lúc nào.
          </p>
          {sessions.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              Cuộc trò chuyện sẽ được lưu sau tin nhắn đầu tiên.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className={`rounded-xl border px-3 py-2 ${
                    session.id === currentSessionId
                      ? "border-momo-text/40 bg-momo-soft/60"
                      : "border-[rgb(var(--line)/0.12)] bg-ink-900"
                  }`}
                >
                  {editingSessionId === session.id ? (
                    <form
                      className="flex items-center gap-2"
                      onSubmit={(event) => saveSessionTitle(event, session.id)}
                    >
                      <input
                        autoFocus
                        className="input min-h-9 min-w-0 flex-1 !py-1.5 text-sm"
                        aria-label="Tên cuộc trò chuyện"
                        maxLength={70}
                        value={editingTitle}
                        onChange={(event) => setEditingTitle(event.target.value)}
                      />
                      <button className="btn-primary !min-h-9 !px-3 !text-xs">Lưu</button>
                      <button
                        type="button"
                        className="btn-ghost !min-h-9 !px-3 !text-xs"
                        onClick={() => setEditingSessionId(null)}
                      >
                        Hủy
                      </button>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => openSession(session.id)}
                      >
                        <span className="block truncate text-sm font-medium text-slate-200">
                          {session.title}
                        </span>
                        <span className="mt-0.5 block text-2xs text-slate-500">
                          {new Date(session.updatedAt).toLocaleString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !min-h-8 !px-2.5 !text-xs"
                        onClick={() => renameSession(session)}
                      >
                        Đổi tên
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !min-h-8 !px-2.5 !text-xs"
                        onClick={() => removeSession(session.id)}
                      >
                        Xóa
                      </button>
                    </div>
                  )}
                </div>
              ))}
              <button
                type="button"
                className="text-xs font-medium text-critical-400 underline"
                onClick={removeAllSessions}
              >
                Xóa toàn bộ lịch sử trên thiết bị này
              </button>
            </div>
          )}
        </details>
      )}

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
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-critical-400" role="status">
                  <span>Phản hồi bị ngắt giữa chừng.</span>
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={retryLast}
                    disabled={busy}
                  >
                    Thử lại câu hỏi
                  </button>
                </div>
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
            {messages[messages.length - 1]?.role === "user" && (
              <button
                type="button"
                className="ml-3 font-semibold underline"
                onClick={retryLast}
                disabled={busy}
              >
                Gửi lại câu hỏi
              </button>
            )}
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
              type={busy ? "button" : "submit"}
              className={`min-h-[52px] !px-4 ${busy ? "btn-ghost" : "btn-primary"}`}
              aria-label={busy ? "Dừng trả lời" : "Gửi"}
              onClick={busy ? stopGeneration : undefined}
              disabled={!busy && (!input.trim() || availability?.available === false)}
            >
              {busy ? <span className="h-3 w-3 rounded-sm bg-current" /> : <Icon name="send" size={20} strokeWidth={1.9} />}
              <span>{busy ? "Dừng" : "Gửi"}</span>
            </button>
          </form>
        ) : (
          <button className="btn-primary w-full" onClick={login}>
            Đăng nhập để hỏi trợ lý
          </button>
        )}
        {user && (
          <details className="mt-2 rounded-xl border border-[rgb(var(--line)/0.12)] px-3 py-2">
            <summary className="cursor-pointer text-xs font-semibold text-slate-400">
              Công cụ kiểm tra
            </summary>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              Dùng nội dung đang soạn hoặc tin nhắn gần nhất. Trang quét chỉ gửi đi khi anh/chị bấm “Phân tích”.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn-ghost !min-h-9 !px-3 !text-xs" disabled={busy} onClick={() => scannerPrefill("message")}>
                <Icon name="message" size={15} /> Quét tin nhắn
              </button>
              <button type="button" className="btn-ghost !min-h-9 !px-3 !text-xs" disabled={busy} onClick={() => scannerPrefill("url")}>
                <Icon name="link" size={15} /> Kiểm tra đường link
              </button>
              <button type="button" className="btn-ghost !min-h-9 !px-3 !text-xs" disabled={busy} onClick={() => scannerPrefill("phone")}>
                <Icon name="phone" size={15} /> Tra cứu số điện thoại
              </button>
            </div>
          </details>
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
