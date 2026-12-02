"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import NavBar from "./NavBar";
import Footer from "./Footer";
import { BananaMark } from "./Banana";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (/^\/verification\/[^/]+$/.test(path) && path !== "/verification/new")
    return <main>{children}</main>;
  if (path === "/verification/new" || path === "/join")
    return (
      <div className="min-h-dvh bg-ink-950">
        <header className="mx-auto flex max-w-xl items-center gap-2 px-5 py-5">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold text-white"
          >
            <BananaMark size={26} />
            An Tâm AI
          </Link>
          <Link href="/history" className="ml-auto text-sm text-slate-500">
            Lịch sử
          </Link>
        </header>
        <main className="mx-auto max-w-xl px-5 pb-8 pt-3">{children}</main>
      </div>
    );
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-10 sm:px-8">
        {children}
      </main>
      <Footer />
    </>
  );
}
