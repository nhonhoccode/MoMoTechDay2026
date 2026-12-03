"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import NavBar from "./NavBar";
import Footer from "./Footer";
import BottomNav from "./BottomNav";
import { BananaMark } from "./Banana";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();

  // Recipient-facing entry points: someone opening an invite link may not use
  // the app at all, so they get a slim branded header and nothing else.
  if (path === "/verification/new" || path === "/join")
    return (
      <div className="min-h-dvh bg-ink-950">
        <header className="hero-band">
          <div className="mx-auto flex max-w-xl items-center gap-2.5 px-5 py-4">
            <Link href="/" className="flex items-center gap-2.5 text-[15px] font-bold">
              <BananaMark size={30} inverted />
              An Tâm AI
            </Link>
            <Link href="/history" className="ml-auto text-sm font-medium text-paper/85 hover:text-paper">
              Lịch sử
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-xl px-5 pb-10 pt-6">{children}</main>
      </div>
    );

  // The home page draws its own full-bleed pink band, so it gets no gutter.
  const home = path === "/";
  // Chat-style screens keep the whole height for the conversation.
  const room = path.startsWith("/verification/");

  return (
    <>
      <NavBar />
      <main
        className={
          home
            ? "w-full pb-16"
            : "mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-8 sm:pt-10"
        }
      >
        {children}
      </main>
      <Footer />
      {!room && <BottomNav />}
    </>
  );
}
