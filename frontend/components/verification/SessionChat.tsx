"use client";
import { useEffect, useRef, useState } from "react";
import type { useSessionRoom } from "@/lib/useSessionRoom";
import { ChatMessage, RoomMutation, newRequestId } from "@/lib/verification";
import styles from "./room.module.css";

type Reply = { id: string; revision: number; question: string };
type Room = ReturnType<typeof useSessionRoom>;
export default function SessionChat({
  room,
  mutate,
  disabled,
  ended,
  children,
}: {
  room: Room;
  mutate: RoomMutation;
  disabled: boolean;
  ended: boolean;
  children?: React.ReactNode;
}) {
  const data = room.data!;
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<Reply | null | undefined>(undefined);
  const draftReply = useRef<Reply | null>(null);
  const request = useRef({ key: "", id: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    if (!text && input.current) input.current.style.height = "auto";
  }, [text]);
  const incoming = data.verification_questions.find(
    (q) => q.asker_role !== data.role && !q.answer,
  );
  const autoReply = incoming
    ? {
        id: incoming.id,
        revision: incoming.answer_revision,
        question: incoming.question,
      }
    : null;
  const target = text
    ? draftReply.current
    : selected === undefined
      ? autoReply
      : selected;
  const visible = room.messages.filter(
    (m) => m.kind !== "review" && m.kind !== "confirmation",
  );
  // Some sessions predate chat. Keep their questions/answers readable without copying data.
  const legacy: ChatMessage[] = data.verification_questions.flatMap((q) => {
    const rows: ChatMessage[] = [];
    if (
      !room.messages.some(
        (m) => m.kind === "question" && m.question_id === q.id,
      ) &&
      room.messages.length < 100
    )
      rows.push({
        id: "legacy-q-" + q.id,
        sequence: 0,
        client_message_id: "",
        sender_role: q.asker_role,
        content: q.question,
        kind: "question",
        question_id: q.id,
        details: {},
        created_at: q.created_at,
      });
    if (
      q.answer &&
      !room.messages.some(
        (m) => m.kind === "answer" && m.question_id === q.id,
      ) &&
      room.messages.length < 100
    )
      rows.push({
        id: "legacy-a-" + q.id,
        sequence: 0,
        client_message_id: "",
        sender_role: q.asker_role === "sender" ? "recipient" : "sender",
        content: q.answer,
        kind: "answer",
        question_id: q.id,
        details: {},
        created_at: q.answered_at || q.created_at,
      });
    return rows;
  });
  const messages = [...legacy, ...visible];
  useEffect(() => {
    if (pinned.current && thread.current)
      thread.current.scrollTop = thread.current.scrollHeight;
  }, [room.messages.length, room.pending.length, room.peerTyping]);
  function replyTo(qid: string) {
    const q = data.verification_questions.find((q) => q.id === qid);
    if (!q || q.asker_role === data.role) return;
    const value = {
      id: q.id,
      revision: q.answer_revision,
      question: q.question,
    };
    setSelected(value);
    draftReply.current = value;
    input.current?.focus();
  }
  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (disabled || busy || !text.trim()) return;
    if (!target) {
      if (room.send(text)) {
        setText("");
        setSelected(undefined);
        pinned.current = true;
      }
      return;
    }
    const body = {
      answer: text.trim(),
      expected_answer_revision: target.revision,
    };
    const key = JSON.stringify([target.id, body]);
    if (request.current.key !== key)
      request.current = { key, id: newRequestId() };
    setBusy(true);
    setError("");
    try {
      await mutate("questions/" + target.id + "/answer", {
        ...body,
        client_message_id: request.current.id,
      });
      setText("");
      setSelected(undefined);
      pinned.current = true;
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div
        ref={thread}
        className={styles.thread}
        role="log"
        aria-label="Cuộc trò chuyện"
        aria-live="polite"
        aria-relevant="additions"
        onScroll={() => {
          const el = thread.current!;
          pinned.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        }}
      >
        {room.hasMore && (
          <button
            className="btn-ghost mx-auto mb-4 flex"
            onClick={room.loadOlder}
          >
            Tin nhắn trước
          </button>
        )}
        {!messages.length && (
          <p className={styles.empty}>
            {data.role === "sender"
              ? "Đặt câu hỏi để bắt đầu cuộc trò chuyện."
              : "Bạn có thể trả lời người gửi tại đây."}
          </p>
        )}
        {messages.map((m) => {
          const mine = m.sender_role === data.role;
          const q = data.verification_questions.find(
            (q) => q.id === m.question_id,
          );
          return (
            <article
              key={m.id}
              data-message-id={m.id}
              className={styles.row + (mine ? " " + styles.mine : "")}
            >
              <div className={styles.bubble}>
                {m.kind === "answer" && q && (
                  <div className={styles.quote}>{q.question}</div>
                )}
                <p>{m.content}</p>
                <div className={styles.meta}>
                  {m.kind === "question" && !mine && !disabled && (
                    <button
                      className={styles.reply}
                      onClick={() => replyTo(m.question_id!)}
                    >
                      Trả lời
                    </button>
                  )}
                  <time>
                    {new Date(m.created_at).toLocaleTimeString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {mine ? " · Đã gửi" : ""}
                  </time>
                </div>
              </div>
            </article>
          );
        })}
        {room.pending.map((m) => (
          <article
            key={m.client_message_id}
            className={styles.row + " " + styles.mine}
          >
            <div className={styles.bubble}>
              <p>{m.content}</p>
              <div className={styles.meta}>
                {m.failed ? m.error : "Đang gửi…"}
                {m.failed && !disabled && (
                  <button
                    onClick={() => room.send(m.content, m.client_message_id)}
                    className={styles.reply}
                  >
                    Gửi lại
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
        {room.peerTyping && !ended && (
          <p className={styles.system}>Đang nhập…</p>
        )}
      </div>
      {!ended && (
        <div className={styles.dock}>
          {target && (
            <div className={styles.replyTo}>
              <span>Trả lời: {target.question}</span>
              <button
                aria-label="Bỏ trích dẫn"
                onClick={() => {
                  setSelected(null);
                  draftReply.current = null;
                }}
              >
                ×
              </button>
            </div>
          )}
          <form className={styles.composer} onSubmit={send}>
            <label className="sr-only" htmlFor="room-message">
              Tin nhắn
            </label>
            <textarea
              ref={input}
              id="room-message"
              rows={1}
              maxLength={2000}
              value={text}
              disabled={disabled || busy}
              placeholder={target ? "Nhập câu trả lời…" : "Nhắn tin…"}
              onChange={(e) => {
                if (!text) draftReply.current = target;
                setText(e.target.value);
                room.typing();
                e.target.style.height = "auto";
                e.target.style.height =
                  Math.min(e.target.scrollHeight, 120) + "px";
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
            <button disabled={disabled || busy || !text.trim()}>
              {busy ? "Đang gửi" : "Gửi"}
            </button>
          </form>
          {error && (
            <div className={styles.error} role="alert">
              {error}
              <button
                className="ml-2 underline"
                onClick={() => {
                  const q = data.verification_questions.find(
                    (q) => q.id === target?.id,
                  );
                  if (q) {
                    draftReply.current = {
                      id: q.id,
                      revision: q.answer_revision,
                      question: q.question,
                    };
                    setSelected(draftReply.current);
                    setError("");
                  }
                }}
              >
                Xem lại và thử gửi
              </button>
            </div>
          )}
          {children}
        </div>
      )}
    </>
  );
}
