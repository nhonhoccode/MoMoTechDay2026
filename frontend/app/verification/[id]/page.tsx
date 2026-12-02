"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { apiGet, apiPost, invitationQr } from "@/lib/api";
import {
  Verification,
  STATUS,
  FINAL,
  RISK,
  money,
  date,
} from "@/lib/verification";
const ACTION: Record<string, string> = {
  created: "Tạo bản nháp",
  draft_updated: "Sửa bản nháp",
  published: "Phát hành lời mời",
  joined: "Người nhận tham gia",
  responses_submitted: "Gửi phản hồi",
  analysis_started: "Bắt đầu phân tích",
  analysis_completed: "Phân tích hoàn tất",
  analysis_failed: "Phân tích thất bại",
  approved: "Người gửi chấp thuận",
  rejected: "Người gửi từ chối",
  cancelled: "Hủy phiên",
  expired: "Hết hạn",
};
export default function Session({ params }: { params: { id: string } }) {
  const [data, setData] = useState<Verification | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<string[]>([]);
  const [counter, setCounter] = useState([""]);
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [clock, setClock] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const [related, setRelated] = useState<any[]>([]);
  const [copied, setCopied] = useState(false);
  const qrRef = useRef("");
  function apply(v: Verification) {
    setData(v);
    setOffset(new Date(v.server_now).getTime() - Date.now());
  }
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const v = await apiGet<Verification>(`/sessions/${params.id}`);
        if (live) {
          apply(v);
          setError("");
        }
      } catch (e: any) {
        if (live) setError(e.message);
      }
    }
    load();
    const poll = setInterval(load, 4000);
    const tick = setInterval(() => setClock(Date.now()), 1000);
    return () => {
      live = false;
      clearInterval(poll);
      clearInterval(tick);
      if (qrRef.current) URL.revokeObjectURL(qrRef.current);
    };
  }, [params.id]);
  useEffect(() => {
    if (data?.remember_related && data.role === "sender")
      apiGet<{ items: any[] }>(`/sessions/${params.id}/related`)
        .then((r) => setRelated(r.items))
        .catch(() => {});
  }, [data?.remember_related, params.id, data?.role]);
  async function action(path: string, body: unknown = {}) {
    setBusy(true);
    setError("");
    try {
      const r = await apiPost<Verification & { invitation_url?: string }>(
        `/sessions/${params.id}/${path}`,
        body,
      );
      apply(r);
      if (r.invitation_url) {
        setLink(r.invitation_url);
        setCopied(false);
        try {
          const img = await invitationQr(
            params.id,
            r.invitation_url.split("#")[1],
          );
          if (qrRef.current) URL.revokeObjectURL(qrRef.current);
          qrRef.current = img;
          setQr(img);
        } catch {
          setError(
            "Link đã phát hành. Chưa tạo được QR; anh/chị có thể sao chép link.",
          );
        }
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError(
        "Trình duyệt không cho sao chép tự động. Hãy chọn và sao chép link bên dưới.",
      );
    }
  }
  const seconds = data?.expires_at
    ? Math.max(
        0,
        Math.floor(
          (new Date(data.expires_at).getTime() - clock - offset) / 1000,
        ),
      )
    : null;
  const ended = !!data && (FINAL.includes(data.status) || seconds === 0);
  const sender = data?.role === "sender";
  const mine = data?.responses[data.role];
  const qs = sender ? data?.counter_questions : data?.questions;
  if (!data)
    return (
      <div className="panel-pad">
        <h1 className="display text-3xl">Phiên xác minh</h1>
        <p className="mt-4" role={error ? "alert" : "status"}>
          {error || "Đang tải phiên…"}
        </p>
        <Link href="/history" className="btn-ghost mt-4">
          Về lịch sử
        </Link>
      </div>
    );
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="eyebrow">
          {sender ? "Anh/chị là người gửi" : "Anh/chị là người nhận"}
        </p>
        <h1 className="display mt-2 text-3xl">
          {money(data.amount_vnd)} · {data.recipient_label}
        </h1>
        <p className="mt-3 whitespace-pre-wrap break-words">{data.purpose}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <span className="chip-caution">{STATUS[data.status]}</span>
          <span className="chip-neutral">
            {data.identity_status === "linked_account"
              ? "Tài khoản đã liên kết"
              : "Chưa xác minh danh tính"}
          </span>
        </div>
        <p className="mt-3">{data.identity_note}</p>
        {data.expires_at && (
          <p className="mt-3 font-medium text-white">
            {ended ? "Thời hạn phiên" : "Còn lại"}:{" "}
            {seconds === 0
              ? "Đã hết hạn"
              : `${Math.floor((seconds || 0) / 60)} phút ${(seconds || 0) % 60} giây`}{" "}
            · Hết hạn {date(data.expires_at)}
          </p>
        )}
      </header>
      {error && (
        <p className="panel-pad text-critical-400" role="alert">
          {error}
        </p>
      )}
      {sender && data.status === "DRAFT" && (
        <section className="panel-pad space-y-4">
          <h2>Kiểm tra trước khi phát hành</h2>
          <ol className="list-decimal space-y-2 pl-6">
            {data.questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ol>
          <p>
            {data.two_way
              ? "Phiên hai chiều: cả hai bên phải trả lời trước khi phân tích."
              : "Người nhận gửi một bộ phản hồi."}
          </p>
          <p>
            Sau phát hành, số tiền, người nhận, mục đích và câu hỏi được khóa.
          </p>
          <Link
            className="btn-ghost mr-3"
            href={`/verification/new?draft=${data.id}`}
          >
            Sửa bản nháp
          </Link>
          <button
            className="btn-primary"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "Phát hành và khóa thông tin giao dịch cùng các câu hỏi này?",
                )
              )
                action("publish");
            }}
          >
            Phát hành link mời
          </button>
        </section>
      )}
      {sender &&
        data.status === "OPEN" &&
        !data.responses.recipient &&
        !ended && (
          <section className="panel-pad space-y-4">
            <h2>Chia sẻ với người nhận</h2>
            {link ? (
              <>
                <label className="block">
                  Link mời dùng một lần
                  <input
                    readOnly
                    className="input mt-2"
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <button className="btn-primary" onClick={copy}>
                  {copied ? "Đã sao chép" : "Sao chép link"}
                </button>
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <button
                    className="btn-ghost ml-3"
                    onClick={() =>
                      navigator
                        .share({
                          title: "Lời mời xác minh An Tâm AI",
                          url: link,
                        })
                        .catch(() => {})
                    }
                  >
                    Chia sẻ
                  </button>
                )}
                {qr && (
                  <img
                    src={qr}
                    alt="QR chứa link mời xác minh"
                    className="h-56 w-56 rounded-xl bg-white p-3"
                  />
                )}
                <p className="text-sm">
                  Gửi riêng qua ứng dụng nhắn tin. Ai có link khách có thể dùng
                  quyền tham gia; hãy xác nhận qua kênh đã biết.
                </p>
              </>
            ) : (
              <p>
                Chờ người nhận trả lời. Nếu cần link mới trước khi có người tham
                gia, link cũ sẽ bị thu hồi.
              </p>
            )}
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={() => action("publish")}
            >
              Cấp link mới
            </button>
          </section>
        )}
      {data.status === "OPEN" && !mine && !!qs?.length && !ended && (
        <form
          className="panel-pad space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            action("responses", {
              answers: qs.map((_, i) => answers[i] || ""),
              counter_questions: sender ? [] : data.two_way ? counter : [],
            });
          }}
        >
          <h2>{sender ? "Trả lời người nhận" : "Trả lời các câu hỏi"}</h2>
          {qs.map((q, i) => (
            <label key={i} className="block">
              {q}
              <textarea
                className="input mt-2"
                required
                maxLength={2000}
                value={answers[i] || ""}
                onChange={(e) =>
                  setAnswers((prev) =>
                    qs.map((_, j) =>
                      j === i ? e.target.value : prev[j] || "",
                    ),
                  )
                }
              />
            </label>
          ))}
          {!sender && data.two_way && (
            <div className="space-y-4">
              <h3>Câu hỏi của anh/chị dành cho người gửi</h3>
              {counter.map((q, i) => (
                <label className="block" key={i}>
                  Câu {i + 1}
                  <textarea
                    className="input mt-2"
                    required
                    maxLength={500}
                    value={q}
                    onChange={(e) =>
                      setCounter(
                        counter.map((v, j) => (j === i ? e.target.value : v)),
                      )
                    }
                  />
                  {counter.length > 1 && (
                    <button
                      type="button"
                      className="btn-ghost mt-2"
                      onClick={() =>
                        setCounter(counter.filter((_, j) => j !== i))
                      }
                    >
                      Xóa câu hỏi
                    </button>
                  )}
                </label>
              ))}
              {counter.length < 5 && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setCounter([...counter, ""])}
                >
                  Thêm câu hỏi
                </button>
              )}
            </div>
          )}
          <p className="text-sm">
            Không gửi OTP, mật khẩu hoặc bí mật. Phản hồi sẽ khóa sau khi gửi.
          </p>
          <button className="btn-primary" disabled={busy}>
            Gửi phản hồi
          </button>
        </form>
      )}
      {!!Object.keys(data.responses).length && (
        <section className="panel-pad space-y-5">
          <h2>Phản hồi đã gửi</h2>
          {Object.entries(data.responses).map(([role, values]) => (
            <div key={role}>
              <h3>{role === "sender" ? "Người gửi" : "Người nhận"}</h3>
              {values.map((answer, i) => (
                <div className="mt-4" key={i}>
                  <p className="font-medium text-white">
                    {
                      (role === "recipient"
                        ? data.questions
                        : data.counter_questions)[i]
                    }
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words">
                    {answer}
                  </p>
                </div>
              ))}
            </div>
          ))}
          {data.two_way && data.status === "OPEN" && (
            <p role="status">Đang chờ người gửi trả lời câu hỏi hai chiều.</p>
          )}
        </section>
      )}
      {sender && data.status === "SUBMITTED" && !ended && (
        <section className="panel-pad space-y-4">
          <h2>Phân tích phản hồi</h2>
          <p>
            Hệ thống đối chiếu ngữ cảnh và dấu hiệu đáng ngờ. Kết quả hỗ trợ xem
            xét, không xác minh danh tính.
          </p>
          <p className="text-sm">
            Nếu quản trị viên cấu hình LLM ngoài, dữ liệu tối thiểu đã che một
            phần sẽ được gửi tới nhà cung cấp. Chỉ dùng dữ liệu giả lập cho
            demo.{" "}
            <Link href="/privacy" className="underline">
              Chính sách dữ liệu
            </Link>
          </p>
          {data.analysis_error && <p role="alert">{data.analysis_error}</p>}
          <button
            disabled={busy || data.analysis_running}
            className="btn-primary"
            onClick={() => action("analyze")}
          >
            {busy || data.analysis_running
              ? "Đang phân tích…"
              : "Phân tích phản hồi"}
          </button>
          {data.analysis_running && (
            <button
              className="btn-ghost ml-2"
              disabled={busy}
              onClick={() => action("analyze")}
            >
              Thử lại nếu đã chờ quá lâu
            </button>
          )}
        </section>
      )}
      {data.analysis.summary_vi && (
        <section className="panel-pad space-y-5">
          <span className="chip-caution">
            {RISK[data.analysis.risk_level || "insufficient"]}
          </span>
          <h2>{data.analysis.summary_vi}</h2>
          {(
            [
              "contradictions",
              "unverified_claims",
              "action_guidance",
              "limitations",
            ] as const
          ).map(
            (key) =>
              !!data.analysis[key]?.length && (
                <div key={key}>
                  <h3>
                    {
                      {
                        contradictions: "Mâu thuẫn cần làm rõ",
                        unverified_claims: "Tuyên bố chưa xác minh",
                        action_guidance: "Hành động tiếp theo",
                        limitations: "Giới hạn phân tích",
                      }[key]
                    }
                  </h3>
                  <ul className="mt-2 list-disc space-y-2 pl-6">
                    {data.analysis[key]!.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              ),
          )}
          {!!data.analysis.evidence?.length && (
            <div>
              <h3>Căn cứ trong nội dung</h3>
              {data.analysis.evidence.map((ev, i) => (
                <blockquote
                  className="mt-3 border-l-2 border-current pl-4"
                  key={i}
                >
                  “{ev.quote}” <span className="text-sm">({ev.source})</span>
                </blockquote>
              ))}
            </div>
          )}
          {!!(data.analysis as any).knowledge_sources?.length && (
            <details>
              <summary className="cursor-pointer text-white">
                Tài liệu được truy xuất
              </summary>
              {(data.analysis as any).knowledge_sources.map((a: any) => (
                <p key={a.id} className="mt-3">
                  <Link className="underline" href={a.url}>
                    {a.title}
                  </Link>
                  <span className="block text-sm">
                    {a.publisher} · {a.published_at}
                  </span>
                </p>
              ))}
            </details>
          )}
          <p className="text-sm">
            Nguồn phân tích: {data.analysis.provider} · {data.analysis.model}
          </p>
        </section>
      )}
      {sender && !ended && (
        <section className="panel-pad space-y-4">
          <h2>Quyết định của anh/chị</h2>
          <p>{data.notice}</p>
          <div className="flex flex-wrap gap-3">
            {data.status === "REVIEW_READY" && (
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Anh/chị đã xem căn cứ và xác nhận qua kênh độc lập? Chấp thuận này không thực hiện chuyển tiền.",
                    )
                  )
                    action("decision", { decision: "APPROVED" });
                }}
              >
                Chấp thuận phiên
              </button>
            )}
            {data.status !== "DRAFT" && (
              <button
                className="btn-danger"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Từ chối và kết thúc phiên này?"))
                    action("decision", { decision: "REJECTED" });
                }}
              >
                Từ chối
              </button>
            )}
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Hủy phiên và thu hồi quyền tham gia?"))
                  action("cancel");
              }}
            >
              Hủy phiên
            </button>
          </div>
        </section>
      )}
      {ended && (
        <section className="panel-pad space-y-3">
          <h2>Phiên đã kết thúc</h2>
          <p>
            {STATUS[data.status]}
            {data.decided_at ? ` lúc ${date(data.decided_at)}` : ""}. Để đổi số
            tiền, người nhận, mục đích hoặc câu hỏi, hãy tạo phiên mới.
          </p>
          <p>{data.notice}</p>
          {sender && (
            <Link className="btn-primary" href="/verification/new">
              Tạo phiên mới
            </Link>
          )}
        </section>
      )}
      {!!related.length && (
        <section className="panel-pad">
          <h2>Tình huống liên quan trong lịch sử riêng</h2>
          {related.map((r) => (
            <p className="mt-3" key={r.id}>
              <Link href={`/verification/${r.id}`} className="underline">
                {r.purpose}
              </Link>
              <span className="block text-sm">{r.reason}</span>
            </p>
          ))}
        </section>
      )}
      <details className="panel-pad">
        <summary className="cursor-pointer text-white">Nhật ký phiên</summary>
        <ol className="mt-4 space-y-3">
          {data.timeline.map((e, i) => (
            <li key={i}>
              {ACTION[e.action] || e.action}
              <span className="block text-sm">
                {date(e.at)} ·{" "}
                {e.role === "sender"
                  ? "Người gửi"
                  : e.role === "recipient"
                    ? "Người nhận"
                    : "Hệ thống"}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
