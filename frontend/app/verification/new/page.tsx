"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiPost, apiPatch, apiGet, currentUser } from "@/lib/api";

export default function CreateSession() {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [step, setStep] = useState<"details" | "question">("details");
  const [draftId, setDraftId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [duration, setDuration] = useState("30");
  const [candidates, setCandidates] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  const [question, setQuestion] = useState("");
  const [editing, setEditing] = useState(false);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setAuthenticated(!!currentUser());
    const id = new URLSearchParams(window.location.search).get("draft");
    if (id)
      apiGet<any>("/sessions/" + id)
        .then((r) => {
          if (r.status !== "DRAFT") {
            router.replace("/verification/" + id);
            return;
          }
          setDraftId(id);
          setRecipient(r.recipient_label);
          setEmail(r.recipient_email || "");
          setAmount(String(r.amount_vnd));
          setPurpose(r.purpose);
          setDuration(String(r.duration_minutes));
          setRemember(r.remember_related);
        })
        .catch((e) => setError(e.message));
  }, []);
  async function suggest(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await apiPost<{ questions: string[] }>("/sessions/questions", {
        purpose,
      });
      setCandidates(r.questions);
      setSelected(0);
      setQuestion(r.questions[0]);
      setEditing(false);
      setStep("question");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    let saved = draftId;
    try {
      if (saved) {
        const existing = await apiGet<{ status: string }>("/sessions/" + saved);
        if (existing.status !== "DRAFT") {
          router.replace("/verification/" + saved);
          return;
        }
      }
      const r = await (saved ? apiPatch : apiPost)<{ id: string }>(
        saved ? "/sessions/" + saved : "/sessions",
        {
          recipient_label: recipient,
          recipient_email: email || null,
          amount_vnd: Number(amount),
          purpose,
          duration_minutes: Number(duration),
          questions: [question.trim()],
          two_way: false,
          remember_related: remember,
        },
      );
      saved = r.id;
      setDraftId(r.id);
      const published = await apiPost<{ invitation_url: string }>(
        "/sessions/" + r.id + "/publish",
        {},
      );
      sessionStorage.setItem("antam_invite_" + r.id, published.invitation_url);
      router.replace("/verification/" + r.id);
    } catch (e: any) {
      setError((saved ? "Yêu cầu đã được lưu. " : "") + e.message);
    } finally {
      setBusy(false);
    }
  }
  if (authenticated === null) return <p>Đang mở…</p>;
  if (!authenticated)
    return (
      <div className="space-y-5 py-8">
        <h1 className="text-2xl font-semibold text-white">
          Gửi yêu cầu xác thực
        </h1>
        <Link
          className="btn-primary"
          href="/login"
          onClick={() =>
            sessionStorage.setItem("antam_after_login", "/verification/new")
          }
        >
          Đăng nhập
        </Link>
      </div>
    );
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">
          {step === "details"
            ? "Xác thực trước khi chuyển"
            : "Chọn câu hỏi xác thực"}
        </h1>
        {step === "question" && (
          <p className="mt-2 text-sm text-slate-500">
            Chọn một câu. Yêu cầu chỉ gửi một lần.
          </p>
        )}
      </div>
      {step === "details" ? (
        <form onSubmit={suggest} className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <label className="block text-sm font-medium text-white">
              Tên người nhận
              <input
                className="input mt-2"
                required
                maxLength={120}
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Ví dụ: Mẹ Minh"
              />
            </label>
            <label className="block text-sm font-medium text-white">
              Số tiền (VND)
              <input
                className="input mt-2"
                inputMode="numeric"
                required
                value={
                  amount
                    ? new Intl.NumberFormat("vi-VN").format(Number(amount))
                    : ""
                }
                onChange={(e) =>
                  setAmount(e.target.value.replace(/\D/g, "").slice(0, 12))
                }
                placeholder="1.000.000"
              />
            </label>
          </div>
          <label className="block text-sm font-medium text-white">
            Mục đích
            <input
              className="input mt-2"
              required
              minLength={3}
              maxLength={2000}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Ví dụ: Tiền chữa bệnh"
            />
          </label>
          <details className="text-sm">
            <summary className="cursor-pointer py-2 text-slate-500">
              Thời hạn & tùy chọn
            </summary>
            <div className="mt-3 space-y-4 rounded-xl bg-ink-850 p-4">
              <label className="block">
                Thời hạn (phút)
                <input
                  className="input mt-2"
                  type="number"
                  min={1}
                  max={1440}
                  required
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </label>
              <label className="block">
                Email tài khoản người nhận (không bắt buộc)
                <input
                  className="input mt-2"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="flex gap-3">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                Liên kết với lịch sử riêng của tôi.
              </label>
            </div>
          </details>
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? "Đang gợi ý…" : "Gợi ý câu hỏi"}
          </button>
        </form>
      ) : (
        <form onSubmit={send} className="space-y-4">
          <fieldset className="space-y-3">
            <legend className="sr-only">Câu hỏi được gợi ý</legend>
            {candidates.map((text, i) => (
              <label
                key={i}
                className={
                  "flex cursor-pointer gap-3 rounded-2xl border p-4 " +
                  (selected === i
                    ? "border-[rgb(var(--momo))] bg-banana-soft"
                    : "border-[rgb(var(--line)/0.12)]")
                }
              >
                <input
                  type="radio"
                  name="suggested-question"
                  checked={selected === i}
                  disabled={busy}
                  onChange={() => {
                    setSelected(i);
                    setQuestion(text);
                    setEditing(false);
                  }}
                />
                <span className="text-base text-slate-200">{text}</span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="min-h-11 text-sm underline"
            onClick={() => setEditing(!editing)}
          >
            Chỉnh câu hỏi đã chọn
          </button>
          {editing && (
            <div>
              <label htmlFor="selected-question" className="text-sm">
                Câu hỏi sẽ gửi
              </label>
              <textarea
                id="selected-question"
                className="input mt-2"
                required
                maxLength={500}
                rows={3}
                value={question}
                disabled={busy}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </div>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => setStep("details")}
            >
              Quay lại
            </button>
            <button
              className="btn-primary flex-1"
              disabled={busy || !question.trim()}
            >
              {busy ? "Đang gửi…" : "Gửi yêu cầu xác thực"}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-critical-400">
          {error}
          {draftId && (
            <>
              {" "}
              <Link className="underline" href={"/verification/" + draftId}>
                Mở yêu cầu đã lưu
              </Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}
