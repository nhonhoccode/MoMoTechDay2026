"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE, apiGet, authHeaders } from "./api";
import {
  ChatMessage,
  PendingMessage,
  Verification,
  FINAL,
} from "./verification";

type Connection =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "closed"
  | "unavailable";
function id() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (
      Number(c) ^
      (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))
    ).toString(16),
  );
}
export function useSessionRoom(sessionId: string) {
  const [data, setData] = useState<Verification | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [error, setError] = useState("");
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const state = useRef<Verification | null>(null);
  const outbox = useRef<PendingMessage[]>([]);
  const peerSeen = useRef<Record<string, { role: string; at: number }>>({});
  const typingUntil = useRef(0);
  const lastTyping = useRef(0);
  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((previous) => {
      const merged = new Map(previous.map((m) => [m.id, m]));
      incoming.forEach((m) => merged.set(m.id, m));
      return [...merged.values()].sort((a, b) => a.sequence - b.sequence);
    });
    const delivered = new Set(incoming.map((m) => m.client_message_id));
    outbox.current = outbox.current.filter(
      (m) => !delivered.has(m.client_message_id),
    );
    setPending([...outbox.current]);
  }, []);
  const update = useCallback(
    (v: Verification) => {
      if (state.current && v.version < state.current.version) return;
      state.current = v;
      setData(v);
      merge(v.messages || []);
    },
    [merge],
  );
  useEffect(() => {
    let disposed = false;
    let retry: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let fatal = false;
    function connect() {
      if (disposed) return;
      setConnection(attempts ? "reconnecting" : "connecting");
      const url = new URL(API_BASE, window.location.origin);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      url.pathname =
        url.pathname.replace(/\/$/, "") + `/sessions/${sessionId}/ws`;
      url.search = "";
      url.hash = "";
      const ws = new WebSocket(url);
      socket.current = ws;
      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        const h = authHeaders();
        ws.send(
          JSON.stringify({
            type: "authenticate",
            access_token: h.Authorization?.replace(/^Bearer /, ""),
            guest_credential: h["X-Session-Guest"],
          }),
        );
      };
      ws.onmessage = (event) => {
        if (disposed) return;
        let frame: any;
        try {
          frame = JSON.parse(event.data);
        } catch {
          return;
        }
        if (frame.type === "snapshot") {
          update(frame.session);
          setError("");
          setConnection("connected");
          attempts = 0;
          for (const message of outbox.current.filter((m) => !m.failed))
            ws.send(JSON.stringify({ type: "message", ...message }));
        } else if (frame.type === "message_ack") {
          merge([frame.message]);
        } else if (frame.type === "presence") {
          if (frame.online)
            peerSeen.current[frame.connection_id] = {
              role: frame.role,
              at: Date.now(),
            };
          else delete peerSeen.current[frame.connection_id];
          setPeerOnline(
            Object.values(peerSeen.current).some(
              (p) =>
                p.role !== state.current?.role && Date.now() - p.at < 35000,
            ),
          );
        } else if (
          frame.type === "typing" &&
          frame.role !== state.current?.role
        ) {
          typingUntil.current = Date.now() + 3000;
          setPeerTyping(true);
        } else if (frame.type === "error") {
          if (frame.client_message_id) {
            outbox.current = outbox.current.map((m) =>
              m.client_message_id === frame.client_message_id
                ? { ...m, failed: true, error: frame.detail }
                : m,
            );
            setPending([...outbox.current]);
          }
          setError(frame.detail || "Không gửi được tin nhắn.");
        } else if (frame.type === "unavailable") {
          fatal = true;
          setConnection("unavailable");
          setError(frame.detail || "Không thể truy cập phòng chat.");
          state.current = null;
          setData(null);
          setMessages([]);
          ws.close();
        } else if (frame.type === "closed") {
          if (state.current) update({ ...state.current, status: frame.status });
          fatal = true;
          setConnection("closed");
          ws.close();
        }
      };
      ws.onerror = () => {
        if (!disposed) setError("Mất kết nối. Đang thử kết nối lại…");
      };
      ws.onclose = () => {
        if (disposed || fatal) return;
        if (state.current && FINAL.includes(state.current.status)) {
          setConnection("closed");
          return;
        }
        attempts += 1;
        setConnection("reconnecting");
        setPeerOnline(false);
        setPeerTyping(false);
        retry = setTimeout(
          connect,
          Math.min(1000 * 2 ** Math.min(attempts - 1, 4), 10000),
        );
      };
    }
    connect();
    const heartbeat = setInterval(() => {
      if (socket.current?.readyState === WebSocket.OPEN)
        socket.current.send(JSON.stringify({ type: "ping" }));
    }, 15000);
    const presence = setInterval(() => {
      setPeerTyping(typingUntil.current > Date.now());
      setPeerOnline(
        Object.values(peerSeen.current).some(
          (p) => p.role !== state.current?.role && Date.now() - p.at < 35000,
        ),
      );
    }, 1000);
    return () => {
      disposed = true;
      clearTimeout(retry);
      clearInterval(heartbeat);
      clearInterval(presence);
      socket.current?.close();
    };
  }, [sessionId, merge, update]);
  const send = useCallback(
    (content: string, clientId?: string) => {
      if (
        socket.current?.readyState !== WebSocket.OPEN ||
        connection !== "connected"
      )
        return false;
      const message: PendingMessage = {
        client_message_id: clientId || id(),
        content: content.trim(),
        failed: false,
      };
      if (!message.content) return false;
      outbox.current = [
        ...outbox.current.filter(
          (m) => m.client_message_id !== message.client_message_id,
        ),
        message,
      ];
      setPending([...outbox.current]);
      setError("");
      socket.current.send(
        JSON.stringify({
          type: "message",
          client_message_id: message.client_message_id,
          content: message.content,
        }),
      );
      return true;
    },
    [connection],
  );
  const typing = useCallback(() => {
    if (
      socket.current?.readyState === WebSocket.OPEN &&
      Date.now() - lastTyping.current > 1200
    ) {
      socket.current.send(JSON.stringify({ type: "typing" }));
      lastTyping.current = Date.now();
    }
  }, []);
  const loadOlder = useCallback(async () => {
    const first = messages[0]?.sequence;
    if (!first || first <= 1) return;
    try {
      const r = await apiGet<{ items: ChatMessage[] }>(
        `/sessions/${sessionId}/messages?before_sequence=${first}`,
      );
      merge(r.items);
    } catch (e: any) {
      setError(e.message);
    }
  }, [messages, merge, sessionId]);
  return {
    data,
    update,
    messages,
    pending,
    connection,
    error,
    setError,
    peerOnline,
    peerTyping,
    send,
    typing,
    loadOlder,
    hasMore: !!messages.length && messages[0].sequence > 1,
  };
}
