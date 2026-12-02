"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiPost, apiPatch, apiGet, currentUser } from "@/lib/api";

const OPENERS = [
  "Bạn có thể xác nhận mục đích nhận khoản tiền này không?",
  "Chúng ta đã thống nhất số tiền và thời điểm nào?",
  "Tôi có thể gọi lại qua kênh liên lạc quen thuộc nào?",
];
export default function CreateSession() {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [draftId, setDraftId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [duration, setDuration] = useState("10");
  const [customMinutes, setCustomMinutes] = useState("10");
  const [questions, setQuestions] = useState([OPENERS[0]]);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    setAuthenticated(!!currentUser());
    const id = new URLSearchParams(window.location.search).get("draft");
    if (id)
      apiGet<any>(`/sessions/${id}`)
        .then((r) => {
          if (r.status !== "DRAFT")
            throw Error("Phiên này đã mở. Vui lòng xem thông tin trong phiên.");
          setDraftId(id);
          setRecipient(r.recipient_label);
          setEmail(r.recipient_email || "");
          setAmount(String(r.amount_vnd));
          setPurpose(r.purpose);
          setQuestions(r.questions);
          setRemember(r.remember_related);
          if ([5, 10, 30, 60, 1440].includes(r.duration_minutes))
            setDuration(String(r.duration_minutes));
          else {
            setDuration("custom");
            setCustomMinutes(String(r.duration_minutes));
          }
        })
        .catch((e) => setError(e.message));
  }, []);
  async function suggest() {
    setBusy(true);
    setError("");
    try {
      const r = await apiPost<{ questions: string[]; note?: string }>(
        "/sessions/questions",
        { purpose },
      );
      setQuestions(r.questions);
      setNote("Bạn có thể sửa hoặc bỏ các gợi ý trước khi gửi.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    let saved = draftId;
    try {
      const r = await (saved ? apiPatch : apiPost)<{ id: string }>(
        saved ? `/sessions/${saved}` : "/sessions",
        {
          recipient_label: recipient,
          recipient_email: email || null,
          amount_vnd: Number(amount),
          purpose,
          duration_minutes: Number(
            duration === "custom" ? customMinutes : duration,
          ),
          questions: questions.filter((q) => q.trim()),
          two_way: true,
          remember_related: remember,
        },
      );
      saved = r.id;
      setDraftId(r.id);
      const published = await apiPost<{ invitation_url: string }>(
        `/sessions/${r.id}/publish`,
        {},
      );
      sessionStorage.setItem(`antam_invite_${r.id}`, published.invitation_url);
      router.push(`/verification/${r.id}`);
    } catch (e: any) {
      setError((saved ? "Thông tin đã được lưu. " : "") + e.message);
    } finally {
      setBusy(false);
    }
  }
  if (authenticated === null) return <p>Đang mở…</p>;
  if (!authenticated)
    return (
      <div className="space-y-5 py-8">
        <h1 className="text-2xl font-semibold text-white">
          Tạo phiên xác minh
        </h1>
        <p>Đăng nhập để đặt câu hỏi cho người nhận.</p>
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
      <h1 className="text-2xl font-semibold text-white">Tạo phiên xác minh</h1>
      <form onSubmit={create} className="space-y-5">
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
              autoComplete="off"
            />
          </label>
          <label className="block text-sm font-medium text-white">
            Số tiền (VND)
            <input
              className="input mt-2"
              type="text"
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
              autoComplete="off"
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
        <div>
          <label
            htmlFor="opening-question"
            className="block text-sm font-medium text-white"
          >
            Câu hỏi cho người nhận
          </label>
          <textarea
            id="opening-question"
            className="input mt-2"
            required
            maxLength={500}
            rows={3}
            value={questions[0] || ""}
            onChange={(e) =>
              setQuestions([e.target.value, ...questions.slice(1)])
            }
            placeholder="Anh/chị muốn hỏi điều gì?"
          />
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer py-2 text-slate-500">
            Thời hạn & tùy chọn
          </summary>
          <div className="mt-3 space-y-4 rounded-xl bg-ink-850 p-4">
            <label className="block">
              Thời hạn
              <select
                className="input mt-2"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              >
                <option value="5">5 phút</option>
                <option value="10">10 phút</option>
                <option value="30">30 phút</option>
                <option value="60">1 giờ</option>
                <option value="1440">24 giờ</option>
                <option value="custom">Tự chọn</option>
              </select>
            </label>
            {duration === "custom" && (
              <label className="block">
                Số phút (1–1440)
                <input
                  className="input mt-2"
                  required
                  type="number"
                  min={1}
                  max={1440}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                />
              </label>
            )}
            <label className="block">
              Email tài khoản người nhận (không bắt buộc)
              <input
                className="input mt-2"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {questions.slice(1).map((q, i) => (
              <div key={i}>
                <label htmlFor={"extra-question-" + i} className="block">
                  Câu hỏi thêm {i + 1}
                </label>
                <textarea
                  id={"extra-question-" + i}
                  className="input mt-2"
                  maxLength={500}
                  rows={2}
                  value={q}
                  onChange={(e) =>
                    setQuestions(
                      questions.map((v, j) =>
                        j === i + 1 ? e.target.value : v,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="mt-1 underline"
                  onClick={() =>
                    setQuestions(questions.filter((_, j) => j !== i + 1))
                  }
                >
                  Bỏ câu hỏi
                </button>
              </div>
            ))}
            <div className="flex flex-wrap gap-4">
              {questions.length < 5 && (
                <button
                  type="button"
                  className="min-h-11 underline"
                  onClick={() => setQuestions([...questions, ""])}
                >
                  Thêm câu hỏi
                </button>
              )}
              <button
                type="button"
                className="min-h-11 underline"
                disabled={busy || purpose.trim().length < 3}
                onClick={suggest}
              >
                Gợi ý câu hỏi
              </button>
            </div>
            {note && <p>{note}</p>}
            <label className="flex gap-3">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              Liên kết với các phiên tương tự trong lịch sử riêng của tôi.
            </label>
          </div>
        </details>
        {error && (
          <p role="alert" className="text-sm text-critical-400">
            {error}
            {draftId && (
              <>
                {" "}
                <Link className="underline" href={"/verification/" + draftId}>
                  Mở phiên đã lưu
                </Link>
              </>
            )}
          </p>
        )}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? "Đang tạo…" : "Tạo phiên"}
        </button>
      </form>
    </div>
  );
}
