"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiGet, apiDelete, currentUser } from "@/lib/api";
import { STATUS, date } from "@/lib/verification";
import ResultView from "@/components/ResultView";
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
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="display text-3xl">Lịch sử riêng của anh/chị</h1>
      <p>
        Phiên xác minh và nội dung đã kiểm tra trong tài khoản này.{" "}
        <Link href="/privacy" className="underline">
          Chính sách lưu và xóa
        </Link>
      </p>
      {!auth ? (
        <Link href="/login" className="btn-primary">
          Đăng nhập để xem lịch sử
        </Link>
      ) : (
        <>
          <Link className="btn-primary" href="/transfer">
            Tạo phiên
          </Link>
          {error && (
            <p role="alert" className="text-critical-400">
              {error}
            </p>
          )}
          {!loaded && !error && <p>Đang tải…</p>}
          {loaded && !items.length && <p>Chưa có lịch sử.</p>}
          <ul className="space-y-4">
            {items.map((item) => (
              <li className="panel-pad" key={`${item.kind}-${item.id}`}>
                <div className="flex flex-wrap justify-between gap-3">
                  <h2>
                    {item.kind === "session" ? "Phiên xác minh" : "Kiểm tra"} ·{" "}
                    {item.title}
                  </h2>
                  <span className="chip-neutral">
                    {STATUS[item.status] || item.status}
                  </span>
                </div>
                <p className="my-3 break-words">{item.preview}</p>
                <p className="text-sm">{date(item.created_at)}</p>
                <div className="mt-4 flex gap-3">
                  {item.kind === "session" ? (
                    <Link
                      className="btn-ghost"
                      href={`/verification/${item.id}`}
                    >
                      Xem phiên
                    </Link>
                  ) : (
                    <button className="btn-ghost" onClick={() => show(item.id)}>
                      Xem kết quả
                    </button>
                  )}
                  {item.role !== "recipient" && (
                    <button className="btn-danger" onClick={() => erase(item)}>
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
