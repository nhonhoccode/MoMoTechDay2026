"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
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
    <div className="panel-pad mx-auto max-w-xl">
      <h1 className="display text-3xl">Tham gia phiên xác minh</h1>

      {/* One warning, stated once. The three stacked paragraphs this replaced
          said the same thing at the same weight, so none of them got read. */}
      <p className="mt-3 text-sm leading-relaxed text-slate-400">
        Link mời chỉ cấp quyền vào một phiên - nó{" "}
        <span className="text-white">không chứng minh danh tính</span> của ai
        cả.
      </p>

      <p className="mt-2 text-2xs text-slate-500">
        {user
          ? `Đang dùng tài khoản ${user.email}`
          : "Tham gia với tư cách khách sẽ mang nhãn “Chưa xác minh danh tính”."}
      </p>

      {!token && (
        <div
          role="alert"
          className="mt-5 flex gap-3 rounded-xl bg-[rgb(var(--alert)/0.12)] p-4 text-xs text-alert-400"
        >
          <Icon name="alert" size={16} className="mt-px shrink-0" />
          Không có link mời. Hãy mở đúng link người gửi đã chia sẻ.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 flex gap-3 rounded-xl bg-[rgb(var(--critical)/0.1)] p-4 text-xs text-critical-400"
        >
          <Icon name="alert" size={16} className="mt-px shrink-0" />
          {error}
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          className="btn-primary"
          disabled={!token || busy}
          onClick={join}
        >
          {busy && <span className="btn-spinner" />}
          {busy ? "Đang tham gia" : "Vào phiên xác minh"}
        </button>
        <Link
          className="btn-ghost"
          href="/login"
          onClick={() => sessionStorage.setItem("antam_after_login", "/join")}
        >
          Đăng nhập tài khoản được mời
        </Link>
      </div>
    </div>
  );
}
