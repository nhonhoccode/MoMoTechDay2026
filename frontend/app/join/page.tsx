"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiPost, currentUser } from "@/lib/api";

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
    <div className="space-y-5 py-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-white">Trả lời người gửi</h1>
        <p className="text-slate-500">
          Vào cuộc trò chuyện để trả lời trước khi chuyển khoản.
        </p>
      </div>
      {(!token || error) && (
        <p role="alert" className="text-sm text-critical-400">
          {error || "Hãy mở link mời người gửi đã chia sẻ."}
        </p>
      )}
      <button
        className="btn-primary w-full"
        disabled={!token || busy}
        onClick={join}
      >
        {busy ? "Đang vào…" : "Vào trò chuyện"}
      </button>
      <p className="text-sm text-slate-500">
        {user
          ? "Đang dùng tài khoản " + user.email
          : "Không cần đăng nhập để trả lời qua link khách."}
      </p>
      <Link
        href="/login"
        className="inline-block py-2 text-sm underline"
        onClick={() => sessionStorage.setItem("antam_after_login", "/join")}
      >
        Dùng tài khoản được mời
      </Link>
    </div>
  );
}
