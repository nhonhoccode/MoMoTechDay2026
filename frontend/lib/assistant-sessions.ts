export type AssistantAnswer = {
  reply: string;
  suggested_questions: string[];
  action_guidance: string[];
  sources: { id: string; title: string; url: string; publisher: string }[];
};

export type AssistantTurn = {
  role: "user" | "assistant";
  content: string;
  answer?: AssistantAnswer;
  status?: string;
  streaming?: boolean;
  interrupted?: boolean;
};

export type AssistantSession = {
  id: string;
  title: string;
  updatedAt: string;
  messages: AssistantTurn[];
};

export type AssistantSessionStore = {
  sessions: AssistantSession[];
  currentSessionId: string | null;
};

const VERSION = 1;
const MAX_SESSIONS = 20;
const MAX_MESSAGES = 80;
const MAX_MESSAGE_CHARS = 3000;
const MAX_SESSION_CHARS = 24000;

function storageKey(userId: string) {
  return `antam_assistant_sessions_v${VERSION}:${encodeURIComponent(userId)}`;
}

function safeString(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function safeAnswer(value: unknown): AssistantAnswer | undefined {
  if (!value || typeof value !== "object") return undefined;
  const answer = value as Record<string, unknown>;
  const sources = Array.isArray(answer.sources)
    ? answer.sources
        .slice(0, 3)
        .flatMap((value) => {
          if (!value || typeof value !== "object") return [];
          const source = value as Record<string, unknown>;
          const url = safeString(source.url, 1000);
          // Most guidance articles live in this app ("/academy#otp"), so a
          // relative path is a valid source and used to be dropped on reload.
          // "//host" only looks relative — it is another origin.
          const internal = url.startsWith("/") && !url.startsWith("//");
          if (!internal) {
            try {
              if (new URL(url).protocol !== "https:") return [];
            } catch {
              return [];
            }
          }
          return [
            {
              id: safeString(source.id, 100),
              title: safeString(source.title, 300),
              url,
              publisher: safeString(source.publisher, 200),
            },
          ];
        })
    : [];
  return {
    reply: safeString(answer.reply, MAX_MESSAGE_CHARS),
    suggested_questions: Array.isArray(answer.suggested_questions)
      ? answer.suggested_questions
          .slice(0, 3)
          .map((item) => safeString(item, 600))
          .filter(Boolean)
      : [],
    action_guidance: Array.isArray(answer.action_guidance)
      ? answer.action_guidance
          .slice(0, 3)
          .map((item) => safeString(item, 600))
          .filter(Boolean)
      : [],
    sources,
  };
}

function safeMessages(value: unknown): AssistantTurn[] {
  if (!Array.isArray(value)) return [];
  const messages: AssistantTurn[] = [];
  let chars = 0;
  for (const item of value.slice(-MAX_MESSAGES).reverse()) {
    if (!item || typeof item !== "object") continue;
    const turn = item as Record<string, unknown>;
    if (turn.role !== "user" && turn.role !== "assistant") continue;
    const content = safeString(turn.content, MAX_MESSAGE_CHARS);
    if (!content.trim() && !turn.interrupted) continue;
    if (chars + content.length > MAX_SESSION_CHARS) break;
    chars += content.length;
    messages.push({
      role: turn.role,
      content,
      answer: safeAnswer(turn.answer),
      interrupted: Boolean(turn.interrupted || turn.streaming),
    });
  }
  return messages.reverse();
}

function safeSession(value: unknown): AssistantSession | null {
  if (!value || typeof value !== "object") return null;
  const session = value as Record<string, unknown>;
  const id = safeString(session.id, 100);
  const messages = safeMessages(session.messages);
  if (!id || !messages.some((message) => message.role === "user")) return null;
  const firstQuestion = messages.find((message) => message.role === "user")?.content;
  const title = safeString(session.title, 100).trim() || firstQuestion || "Cuộc trò chuyện mới";
  const parsedDate = Date.parse(safeString(session.updatedAt, 40));
  return {
    id,
    title: title.replace(/\s+/g, " ").slice(0, 70),
    updatedAt: Number.isFinite(parsedDate)
      ? new Date(parsedDate).toISOString()
      : new Date(0).toISOString(),
    messages,
  };
}

export function readAssistantSessions(userId: string): AssistantSessionStore {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { sessions: [], currentSessionId: null };
    const data = JSON.parse(raw) as Record<string, unknown>;
    const sessions = Array.isArray(data.sessions)
      ? data.sessions
          .map(safeSession)
          .filter((item): item is AssistantSession => item !== null)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, MAX_SESSIONS)
      : [];
    const requested = safeString(data.currentSessionId, 100);
    return {
      sessions,
      currentSessionId: sessions.some((session) => session.id === requested)
        ? requested
        : null,
    };
  } catch {
    return { sessions: [], currentSessionId: null };
  }
}

export function writeAssistantSessions(
  userId: string,
  sessions: AssistantSession[],
  currentSessionId: string | null,
): boolean {
  try {
    const safe = sessions
      .map(safeSession)
      .filter((item): item is AssistantSession => item !== null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_SESSIONS);
    localStorage.setItem(
      storageKey(userId),
      JSON.stringify({ version: VERSION, sessions: safe, currentSessionId }),
    );
    return true;
  } catch {
    return false;
  }
}

export function deleteAssistantSessions(userId: string): boolean {
  try {
    localStorage.removeItem(storageKey(userId));
    return true;
  } catch {
    return false;
  }
}

export function newAssistantSessionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function assistantSessionTitle(messages: AssistantTurn[]): string {
  return (
    messages.find((message) => message.role === "user")?.content
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 70) || "Cuộc trò chuyện mới"
  );
}
