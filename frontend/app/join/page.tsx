"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiPost, currentUser } from "@/lib/api";
import Icon from "@/components/Icon";

export default function Join() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const t =
      window.location.hash.slice(1) ||
      sessionStorage.getItem("antam_invitation") ||
      "";
    setToken(t);
    if (t) sessionStorage.setItem("antam_invitation", t);
    window.history.replaceState(null, "", "/join");
    setUser(currentUser());
  }, []);

  async function join() {
    setBusy(true);
    setError("");
    try {
      const r = await apiPost<{
        session_id: string;
        guest_credential: string | null;
      }>("/invitations/redeem", { token });
      if (r.guest_credential) {
        sessionStorage.setItem(
          `antam_guest_${r.session_id}`,
          r.guest_credential,
        );
      }
      sessionStorage.removeItem("antam_invitation");
      router.replace(`/verification/${r.session_id}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel space-y-5 p-6">
      <div>
        <span className="tile-icon h-14 w-14">
          <Icon name="shield" size={28} />
        </span>
        <h1 className="mt-4 text-xl font-bold text-white">Có người muốn xác minh trước khi chuyển tiền</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
          Người gửi đặt một câu hỏi để chắc chắn đúng là bạn. Bạn chỉ gửi câu trả lời một lần.
        </p>
      </div>
      {(!token || error) && (
        <p role="alert" className="note-critical">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
          {error || "Hãy mở link mời người gửi đã chia sẻ."}
        </p>
      )}
      <button
        className="btn-primary w-full"
        disabled={!token || busy}
        onClick={join}
      >
        {busy && <span className="btn-spinner" />}
        {busy ? "Đang vào…" : "Mở yêu cầu xác thực"}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgb(var(--line)/0.06)] pt-4 text-sm">
        <p className="text-slate-500">
          {user
            ? "Đang dùng tài khoản " + user.email
            : "Không cần đăng nhập để trả lời qua link khách."}
        </p>
        <Link
          href="/login"
          className="inline-flex min-h-[44px] items-center font-semibold text-momo-text"
          onClick={() => sessionStorage.setItem("antam_after_login", "/join")}
        >
          Dùng tài khoản được mời
        </Link>
      </div>
    </div>
  );
}
