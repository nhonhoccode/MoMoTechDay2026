"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiGet, apiDelete, currentUser } from "@/lib/api";
import { STATUS, date } from "@/lib/verification";
import ResultView from "@/components/ResultView";
import Icon from "@/components/Icon";
export default function History() {
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [result, setResult] = useState<any>(null);
  const [loaded, setLoaded] = useState(false);
  const [auth, setAuth] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  async function load(n = 0) {
    try {
      const r = await apiGet<{ items: any[]; has_more: boolean }>(
        `/history?limit=20&offset=${n}`,
      );
      setItems(r.items);
      setHasMore(r.has_more);
      setOffset(n);
      setLoaded(true);
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    setAuth(!!currentUser());
    if (currentUser()) load();
  }, []);
  async function erase(item: any) {
    if (
      !window.confirm(
        "Xóa nội dung này khỏi nguồn dữ liệu? Phiên đang mở cần được hủy trước.",
      )
    )
      return;
    try {
      await apiDelete(`/history/${item.kind}/${item.id}`);
      setResult(null);
      load(offset);
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function show(id: string) {
    try {
      setResult(await apiGet(`/scan/${id}`));
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-[1.75rem] sm:text-3xl">Lịch sử</h1>
          <p className="mt-1 text-sm text-slate-500">
            Phiên xác minh và nội dung đã kiểm tra trong tài khoản này.{" "}
            <Link href="/privacy" className="font-semibold text-momo-text">
              Chính sách lưu và xóa
            </Link>
          </p>
        </div>
        {auth && (
          <Link className="btn-primary !min-h-[44px]" href="/transfer">
            <Icon name="shield" size={18} strokeWidth={1.9} />
            Tạo phiên xác minh
          </Link>
        )}
      </header>
      {!auth ? (
        <div className="panel flex flex-col items-center px-6 py-10 text-center">
          <span className="tile-icon h-14 w-14">
            <Icon name="lock" size={26} />
          </span>
          <p className="mt-4 text-base font-semibold text-white">Đăng nhập để xem lịch sử riêng</p>
          <p className="mt-1 max-w-xs text-sm text-slate-500">
            Lịch sử chỉ hiện với chính tài khoản của bạn.
          </p>
          <Link href="/login" className="btn-primary mt-6 w-full max-w-xs">
            Đăng nhập
          </Link>
        </div>
      ) : (
        <>
          {error && (
            <p role="alert" className="note-critical">
              <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
          {!loaded && !error && (
            <div className="space-y-3" aria-label="Đang tải">
              <div className="skeleton h-28" />
              <div className="skeleton h-28" />
            </div>
          )}
          {loaded && !items.length && (
            <div className="panel px-6 py-10 text-center">
              <p className="font-semibold text-white">Chưa có lịch sử</p>
              <p className="mt-1 text-sm text-slate-500">Phiên xác minh và lượt kiểm tra sẽ hiện ở đây.</p>
            </div>
          )}
          <ul className="space-y-3">
            {items.map((item) => (
              <li className="panel p-4 sm:p-5" key={`${item.kind}-${item.id}`}>
                <div className="flex items-start gap-3">
                  <span className="tile-icon h-11 w-11 shrink-0 rounded-xl">
                    <Icon name={item.kind === "session" ? "shield" : "scan"} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <h2 className="min-w-0 truncate text-[15px] font-semibold text-white">
                        {item.title}
                      </h2>
                      <span className="chip-neutral">
                        {STATUS[item.status] || item.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {item.kind === "session" ? "Phiên xác minh" : "Kiểm tra"} · {date(item.created_at)}
                    </p>
                    <p className="mt-2 line-clamp-2 break-words text-sm text-slate-400">{item.preview}</p>
                  </div>
                </div>
                <div className="mt-3.5 flex gap-2.5 sm:pl-14">
                  {item.kind === "session" ? (
                    <Link
                      className="btn-soft !min-h-[40px] !px-4 !text-sm"
                      href={`/verification/${item.id}`}
                    >
                      Xem phiên
                    </Link>
                  ) : (
                    <button className="btn-soft !min-h-[40px] !px-4 !text-sm" onClick={() => show(item.id)}>
                      Xem kết quả
                    </button>
                  )}
                  {item.role !== "recipient" && (
                    <button className="btn-danger !min-h-[40px] !px-4 !text-sm" onClick={() => erase(item)}>
                      Xóa nội dung
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex gap-3">
            <button
              className="btn-ghost"
              disabled={offset === 0}
              onClick={() => load(Math.max(0, offset - 20))}
            >
              Trang trước
            </button>
            <button
              className="btn-ghost"
              disabled={!hasMore}
              onClick={() => load(offset + 20)}
            >
              Trang tiếp
            </button>
          </div>
        </>
      )}
      {result && <ResultView result={result} />}
    </div>
  );
}
