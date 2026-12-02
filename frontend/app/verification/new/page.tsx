"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiPost, apiPatch, apiGet, currentUser } from "@/lib/api";

export default function CreateSession() {
  const [draftId, setDraftId] = useState("");
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [recipient, setRecipient] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [duration, setDuration] = useState("10");
  const [questions, setQuestions] = useState([""]);
  const [twoWay, setTwoWay] = useState(false);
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
          if (r.status !== "DRAFT") throw new Error("Chỉ sửa được phiên nháp.");
          setDraftId(id);
          setRecipient(r.recipient_label);
          setEmail(r.recipient_email || "");
          setAmount(String(r.amount_vnd));
          setPurpose(r.purpose);
          setDuration(String(r.duration_minutes));
          setQuestions(r.questions);
          setTwoWay(r.two_way);
          setRemember(r.remember_related);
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
      setNote(r.note || "Gợi ý AI: hãy duyệt và sửa trước khi phát hành.");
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
    try {
      const r = await (draftId ? apiPatch : apiPost)<{ id: string }>(
        draftId ? `/sessions/${draftId}` : "/sessions",
        {
          recipient_label: recipient,
          recipient_email: email || null,
          amount_vnd: Number(amount),
          purpose,
          duration_minutes: Number(duration),
          questions,
          two_way: twoWay,
          remember_related: remember,
        },
      );
      router.push(`/verification/${r.id}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (authenticated === null) return <p>Đang kiểm tra tài khoản…</p>;
  if (!authenticated)
    return (
      <div className="panel-pad space-y-4">
        <h1 className="display text-3xl">Đăng nhập để tạo phiên</h1>
        <p>Lịch sử và quyền quyết định gắn với tài khoản của anh/chị.</p>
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
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <p className="eyebrow">Xác minh trước, chuyển tiền sau</p>
        <h1 className="display mt-3 text-3xl">Tạo phiên xác minh</h1>
        <p className="mt-3">
          Đặt câu hỏi theo tình huống. Người nhận trả lời, anh/chị xem xét và
          quyết định.
        </p>
      </header>
      <form onSubmit={create} className="panel-pad space-y-5">
        <label className="block">
          Tên người nhận
          <input
            className="input mt-2"
            required
            maxLength={120}
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
          />
        </label>
        <label className="block">
          Email tài khoản người nhận (tùy chọn)
          <input
            type="email"
            className="input mt-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <span className="mt-2 block text-sm">
            Để trống để mời khách qua link. Khách sẽ mang nhãn chưa xác minh
            danh tính.
          </span>
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <label>
            Số tiền VND
            <input
              className="input mt-2"
              type="number"
              min={1}
              max={100000000000}
              step={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label>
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
            <span className="text-sm">
              Từ 1 phút đến 24 giờ, bắt đầu khi phát hành.
            </span>
          </label>
        </div>
        <label className="block">
          Mục đích chuyển tiền
          <textarea
            className="input mt-2"
            required
            minLength={3}
            maxLength={2000}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Câu hỏi ban đầu</h2>
          <button
            type="button"
            className="btn-ghost"
            disabled={busy || purpose.trim().length < 3}
            onClick={suggest}
          >
            Gợi ý câu hỏi
          </button>
        </div>
        <p className="text-sm">
          Không hỏi OTP, mật khẩu, CCCD, thông tin thẻ hay bí mật. Tối đa 5 câu
          hỏi.
        </p>
        {note && <p role="status">{note}</p>}
        {questions.map((q, i) => (
          <div key={i} className="flex items-start gap-2">
            <label className="flex-1">
              Câu {i + 1}
              <textarea
                className="input mt-2"
                required
                maxLength={500}
                value={q}
                onChange={(e) =>
                  setQuestions(
                    questions.map((v, j) => (j === i ? e.target.value : v)),
                  )
                }
              />
            </label>
            <button
              type="button"
              aria-label={`Xóa câu ${i + 1}`}
              className="btn-ghost mt-8"
              disabled={questions.length === 1}
              onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
            >
              Xóa
            </button>
          </div>
        ))}
        {questions.length < 5 && (
          <button
            className="btn-ghost"
            type="button"
            onClick={() => setQuestions([...questions, ""])}
          >
            Thêm câu hỏi
          </button>
        )}
        <label className="flex gap-3">
          <input
            type="checkbox"
            checked={twoWay}
            onChange={(e) => setTwoWay(e.target.checked)}
          />
          Xác minh hai chiều: người nhận cũng đặt câu hỏi, anh/chị trả lời trước
          khi phân tích.
        </label>
        <label className="flex gap-3">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          Cho phép liên kết phiên này với các tình huống tương tự trong lịch sử
          riêng của tôi.
        </label>
        <p className="text-sm">
          Dữ liệu đang là bản nháp. Sau khi phát hành, thay đổi giao dịch hoặc
          câu hỏi cần tạo phiên mới.
        </p>
        {error && (
          <p role="alert" className="text-critical-400">
            {error}
          </p>
        )}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? "Đang xử lý…" : "Lưu bản nháp và xem lại"}
        </button>
      </form>
    </div>
  );
}
