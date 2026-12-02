"use client";
import { useEffect, useRef, useState } from "react";
import type { useSessionRoom } from "@/lib/useSessionRoom";

type Room = ReturnType<typeof useSessionRoom>;
export default function Conversation({
  room,
  disabled,
  onQuestion,
  active,
}: {
  room: Room;
  disabled: boolean;
  onQuestion: (id: string) => void;
  active: boolean;
}) {
  const [text, setText] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    if (pinned.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [room.messages.length, room.pending.length, room.peerTyping, active]);
  function send() {
    if (!disabled && text.trim() && room.send(text)) {
      setText("");
      pinned.current = true;
    }
  }
  const labels = {
    question: "Đặt câu hỏi",
    answer: "Trả lời câu hỏi",
    review: "Xem xét câu trả lời",
    confirmation: "Đối chiếu khoản tiền",
    text: "",
  };
  return (
    <section className="panel overflow-hidden" aria-label="Trò chuyện realtime">
      <div className="flex items-center justify-between gap-3 border-b border-[rgb(var(--line)/0.1)] p-4 sm:px-6">
        <h2>Trao đổi thêm</h2>
        <p className="text-sm text-slate-500">
          {room.peerTyping
            ? "Bên kia đang nhập…"
            : room.peerOnline
              ? "Bên kia đang trong phiên"
              : "Bên kia chưa kết nối"}
        </p>
      </div>
      <div
        ref={scroll}
        onScroll={() => {
          const el = scroll.current;
          if (el)
            pinned.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        }}
        className="h-[48dvh] min-h-[300px] space-y-4 overflow-y-auto p-4 sm:p-6"
        role="log"
        aria-label="Tin nhắn trong phiên"
        aria-live="polite"
        aria-relevant="additions"
      >
        {room.hasMore && (
          <button className="btn-ghost mx-auto flex" onClick={room.loadOlder}>
            Xem tin nhắn trước
          </button>
        )}
        {!room.messages.length && (
          <p className="py-8 text-center text-slate-500">
            Nhắn để trao đổi thêm. Dùng phần Xác minh để đặt câu hỏi có liên kết
            với câu trả lời.
          </p>
        )}
        {room.messages.map((m) => {
          const mine = m.sender_role === room.data?.role;
          return (
            <article
              key={m.id}
              data-message-id={m.id}
              className={`flex ${mine ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`min-w-0 max-w-[88%] rounded-2xl p-4 ${mine ? "bg-banana-soft" : "border border-[rgb(var(--line)/0.14)] bg-ink-850"}`}
              >
                <p className="mb-1 text-sm font-medium text-white">
                  {mine
                    ? "Bạn"
                    : m.sender_role === "sender"
                      ? "Người gửi"
                      : "Người nhận"}
                </p>
                {m.kind && m.kind !== "text" && (
                  <p className="mb-2 text-sm text-slate-500">
                    {labels[m.kind]}
                  </p>
                )}
                <p className="whitespace-pre-wrap break-words text-slate-200">
                  {m.content}
                </p>
                {m.question_id && (
                  <button
                    className="mt-2 min-h-11 text-sm underline"
                    onClick={() => onQuestion(m.question_id!)}
                  >
                    Xem câu hỏi và câu trả lời
                  </button>
                )}
                <p className="mt-2 text-right text-xs text-slate-500">
                  {new Date(m.created_at).toLocaleTimeString("vi-VN", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {mine ? " · Đã gửi" : ""}
                </p>
              </div>
            </article>
          );
        })}
        {room.pending.map((m) => (
          <article key={m.client_message_id} className="flex justify-end">
            <div className="max-w-[88%] rounded-2xl bg-banana-soft p-4">
              <p className="whitespace-pre-wrap break-words">{m.content}</p>
              <p className="mt-2 text-sm">{m.failed ? m.error : "Đang gửi…"}</p>
              {m.failed && !disabled && (
                <button
                  className="btn-ghost mt-2"
                  onClick={() => room.send(m.content, m.client_message_id)}
                >
                  Gửi lại
                </button>
              )}
            </div>
          </article>
        ))}
        {room.peerTyping && (
          <p className="text-sm text-slate-500" role="status">
            Bên kia đang nhập tin nhắn…
          </p>
        )}
      </div>
      <form
        className="border-t border-[rgb(var(--line)/0.1)] p-4"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <label className="sr-only" htmlFor="conversation-message">
          Tin nhắn
        </label>
        <div className="flex items-end gap-3">
          <textarea
            id="conversation-message"
            className="input"
            rows={2}
            maxLength={2000}
            value={text}
            disabled={disabled}
            placeholder={
              disabled
                ? "Phiên chưa mở, đã kết thúc hoặc đang mất kết nối"
                : "Nhập tin nhắn trao đổi…"
            }
            onChange={(e) => {
              setText(e.target.value);
              room.typing();
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button
            className="btn-primary shrink-0"
            disabled={disabled || !text.trim()}
          >
            Gửi
          </button>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          Enter gửi · Shift + Enter xuống dòng. Không gửi OTP hoặc mật khẩu.
        </p>
      </form>
    </section>
  );
}
