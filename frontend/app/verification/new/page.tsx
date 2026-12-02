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
  if (authenticated === null) return <p>Đang kiểm tra tài khoản…</p>;
  if (!authenticated)
    return (
      <div className="panel-pad mx-auto max-w-xl space-y-4">
        <h1 className="display text-3xl">Bắt đầu phiên xác minh</h1>
        <p>Đăng nhập để tạo phiên và giữ quyền quyết định cuối cùng của bạn.</p>
        <Link
          className="btn-primary"
          href="/login"
          onClick={() =>
            sessionStorage.setItem("antam_after_login", "/verification/new")
          }
        >
          Đăng nhập để tiếp tục
        </Link>
      </div>
    );
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <p className="eyebrow">Quyết định chuyển tiền là của bạn</p>
        <h1 className="display mt-3 text-3xl sm:text-4xl">
          Bạn đang định chuyển cho ai?
        </h1>
        <p className="mt-3">
          Mời người nhận vào cùng một phiên để hai bên đặt câu hỏi, trả lời và
          đối chiếu thông tin trước khi bạn quyết định.
        </p>
      </header>
      <form onSubmit={create} className="panel-pad space-y-5">
        <label className="block font-medium text-white">
          Tên người nhận
          <input
            className="input mt-2"
            required
            maxLength={120}
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="Ví dụ: Minh, người bán sách…"
            autoComplete="off"
          />
        </label>
        <label className="block font-medium text-white">
          Số tiền dự định chuyển (VND)
          <input
            className="input mt-2 text-xl"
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
            placeholder="500.000"
            autoComplete="off"
          />
        </label>
        <label className="block font-medium text-white">
          Mục đích chuyển tiền
          <textarea
            className="input mt-2"
            required
            minLength={3}
            maxLength={2000}
            rows={2}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Ví dụ: thanh toán đơn sách đã thỏa thuận…"
          />
        </label>
        <label className="block font-medium text-white">
          Thời hạn phiên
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
        <details className="rounded-xl border border-[rgb(var(--line)/0.12)] p-4">
          <summary className="cursor-pointer font-medium text-white">
            Câu hỏi gửi trước ({questions.filter((q) => q.trim()).length})
          </summary>
          <div className="mt-4 space-y-4">
            <p className="text-sm">
              Câu hỏi sẽ hiện ngay khi người nhận vào phiên. Cả hai bên đều có
              thể đặt thêm câu hỏi sau đó.
            </p>
            <div className="flex flex-wrap gap-2">
              {OPENERS.map((q) => (
                <button
                  className="rounded-xl border border-[rgb(var(--line)/0.14)] px-3 py-2 text-left text-sm"
                  type="button"
                  key={q}
                  disabled={questions.includes(q) || questions.length >= 5}
                  onClick={() => setQuestions([...questions, q])}
                >
                  {q}
                </button>
              ))}
            </div>
            {questions.map((q, i) => (
              <div className="flex items-start gap-2" key={i}>
                <label className="flex-1 text-sm">
                  Câu hỏi {i + 1}
                  <textarea
                    className="input mt-2"
                    rows={2}
                    maxLength={500}
                    value={q}
                    onChange={(e) =>
                      setQuestions(
                        questions.map((v, j) => (i === j ? e.target.value : v)),
                      )
                    }
                  />
                </label>
                <button
                  className="btn-ghost mt-7 !px-3"
                  aria-label={`Bỏ câu hỏi ${i + 1}`}
                  type="button"
                  onClick={() =>
                    setQuestions(questions.filter((_, j) => i !== j))
                  }
                >
                  Bỏ
                </button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {questions.length < 5 && (
                <button
                  className="btn-ghost"
                  type="button"
                  onClick={() => setQuestions([...questions, ""])}
                >
                  Tự viết câu hỏi
                </button>
              )}
              <button
                className="btn-ghost"
                type="button"
                disabled={busy || purpose.trim().length < 3}
                onClick={suggest}
              >
                Gợi ý theo mục đích
              </button>
            </div>
            {note && <p className="text-sm">{note}</p>}
            <p className="text-sm text-slate-500">
              Không hỏi OTP, mật khẩu hoặc bí mật.
            </p>
          </div>
        </details>
        <details className="rounded-xl border border-[rgb(var(--line)/0.12)] p-4">
          <summary className="cursor-pointer font-medium text-white">
            Liên kết tài khoản người nhận (tùy chọn)
          </summary>
          <label className="mt-4 block text-sm">
            Email tài khoản người nhận
            <input
              className="input mt-2"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <p className="mt-2 text-sm">
            Để trống để người nhận vào bằng link. Với email, chỉ đúng tài khoản
            được mời mới tham gia được.
          </p>
        </details>
        <label className="flex gap-3 text-sm">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          Cho phép liên kết với các tình huống tương tự trong lịch sử riêng của
          tôi.
        </label>
        <div className="rounded-xl bg-ink-850 p-4 text-sm">
          <p>
            Tiếp theo, bạn sẽ nhận link để mời người nhận. Thời hạn bắt đầu khi
            phiên mở; thông tin giao dịch được giữ cố định.
          </p>
          <p className="mt-2">
            Hai bên tự đối chiếu. Bạn quyết định có chuyển tiền hay không tại
            ngân hàng/ví của mình.
          </p>
        </div>
        {error && (
          <p role="alert" className="text-critical-400">
            {error}
            {draftId && (
              <>
                {" "}
                <Link className="underline" href={`/verification/${draftId}`}>
                  Mở phiên đã lưu
                </Link>
              </>
            )}
          </p>
        )}
        <button className="btn-primary w-full" disabled={busy}>
          {busy
            ? "Đang tạo phiên…"
            : draftId
              ? "Lưu và mở phiên"
              : "Tạo phiên & lấy link mời"}
        </button>
      </form>
    </div>
  );
}
