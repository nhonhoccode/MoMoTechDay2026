"use client";
import { useEffect, useState, useRef } from "react";
import FullScreenPage from "@/components/FullScreenPage";
import QuestionEditor from "@/components/QuestionEditor";
import VoiceInput from "@/components/VoiceInput";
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
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center">
        <FullScreenPage />
        <h1 className="display text-2xl">Phiên xác minh</h1>
        <p className="mt-4" role={error ? "alert" : "status"}>
          {error || "Đang tải phiên…"}
        </p>
        <Link href="/history" className="btn-ghost mt-4">
          Về lịch sử
        </Link>
      </div>
    );
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-2 text-sm [&_h2]:text-base [&_h2]:font-medium [&_h3]:text-sm [&_h3]:font-medium [&_li]:leading-relaxed [&_p]:leading-relaxed">
      <FullScreenPage />
      <header>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="eyebrow">
            {sender ? "Anh/chị là người gửi" : "Anh/chị là người nhận"}
          </p>
          <span className="chip-caution">{STATUS[data.status]}</span>
          <span className="chip-neutral">
            {data.identity_status === "linked_account"
              ? "Tài khoản đã liên kết"
              : "Chưa xác minh danh tính"}
          </span>
        </div>
        <h1 className="display mt-1.5 text-2xl">
          {money(data.amount_vnd)} · {data.recipient_label}
        </h1>
        <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-500">
          {data.purpose}
        </p>
        {data.expires_at && (
          <p className="mt-2 text-xs font-medium text-white">
            {ended ? "Thời hạn phiên" : "Còn lại"}:{" "}
            {seconds === 0
              ? "Đã hết hạn"
              : `${Math.floor((seconds || 0) / 60)} phút ${(seconds || 0) % 60} giây`}
            <span className="font-normal text-slate-500"> · hết hạn {date(data.expires_at)}</span>
          </p>
        )}
        <p className="mt-1 text-2xs text-slate-500">{data.identity_note}</p>
      </header>
      {error && (
        <p className="panel p-4 text-sm text-critical-400" role="alert">
          {error}
        </p>
      )}
      {sender && data.status === "DRAFT" && (
        <QuestionEditor
          session={data}
          onPublished={(v) => {
            apply(v);
            if (v.invitation_url) {
              setLink(v.invitation_url);
              setCopied(false);
              invitationQr(params.id, v.invitation_url.split("#")[1])
                .then((img) => {
                  if (qrRef.current) URL.revokeObjectURL(qrRef.current);
                  qrRef.current = img;
                  setQr(img);
                })
                .catch(() =>
                  setError(
                    "Link đã phát hành. Chưa tạo được QR; anh/chị có thể sao chép link.",
                  ),
                );
            }
          }}
          onError={setError}
        />
      )}
      {sender &&
        data.status === "OPEN" &&
        !data.responses.recipient &&
        !ended && (
          <section className="panel space-y-3 p-4 sm:p-5">
            <h2>
              {data.identity_status === "linked_account"
                ? "Đã gửi cho người nhận"
                : "Chia sẻ với người nhận"}
            </h2>
            {data.identity_status === "linked_account" ? (
              /* The recipient has an account, so the request was delivered to
                 them. There is no link to copy and nothing left to press. */
              <>
                <p className="text-sm leading-relaxed text-slate-300">
                  Yêu cầu xác minh đã được gửi tới{" "}
                  <span className="text-white">{data.recipient_label}</span>. Khi họ trả lời,
                  trang này tự cập nhật.
                </p>
                <p className="text-2xs leading-snug text-slate-500">
                  Anh/chị không cần gửi gì thêm. Nếu họ không phản hồi trước khi hết hạn, phiên sẽ
                  tự đóng.
                </p>
              </>
            ) : link ? (
              <>
                {/* QR beside the link instead of stacked, so the share step
                    still lands inside one screen. */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  {qr && (
                    <img
                      src={qr}
                      alt="QR chứa link mời xác minh"
                      className="h-32 w-32 shrink-0 self-center rounded-xl bg-white p-2 sm:self-start"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <label className="label !mb-1.5" htmlFor="invite-link">
                      Link mời dùng một lần
                    </label>
                    <input
                      id="invite-link"
                      readOnly
                      className="input !py-2 font-mono text-xs"
                      value={link}
                      onFocus={(e) => e.target.select()}
                    />
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button className="btn-primary !px-4 !py-2 !text-xs" onClick={copy}>
                        {copied ? "Đã sao chép" : "Sao chép link"}
                      </button>
                      {typeof navigator !== "undefined" && "share" in navigator && (
                        <button
                          className="btn-ghost !px-4 !py-2 !text-xs"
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
                    </div>
                    <p className="mt-2.5 text-2xs leading-snug text-slate-500">
                      Gửi riêng qua ứng dụng nhắn tin. Ai có link cũng dùng được quyền tham gia — hãy xác
                      nhận lại qua kênh đã biết.
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <p>
                Chờ người nhận trả lời. Nếu cần link mới trước khi có người tham
                gia, link cũ sẽ bị thu hồi.
              </p>
            )}
            {data.identity_status !== "linked_account" && (
              <button
                className="btn-ghost"
                disabled={busy}
                onClick={() => action("publish")}
              >
                Cấp link mới
              </button>
            )}
          </section>
        )}
      {data.status === "OPEN" && !mine && !!qs?.length && !ended && (
        <form
          className="panel space-y-4 p-4 sm:p-5"
          onSubmit={(e) => {
            e.preventDefault();
            action("responses", {
              answers: qs.map((_, i) => answers[i] || ""),
              counter_questions: sender ? [] : data.two_way ? counter : [],
            });
          }}
        >
          <h2>{sender ? "Trả lời người nhận" : "Trả lời các câu hỏi"}</h2>
          {!sender && (
            <p className="text-xs leading-relaxed text-slate-500">
              Trả lời bằng trí nhớ của anh/chị — gõ hoặc bấm micro để đọc.
              Hệ thống cố ý <span className="text-slate-300">không gợi ý gì</span>: chỉ người thật
              mới biết câu trả lời.
            </p>
          )}
          {qs.map((q, i) => (
            <div key={i}>
              <label className="block text-sm text-slate-200" htmlFor={`answer-${i}`}>
                {q}
              </label>
              <div className="mt-2 flex items-start gap-2">
                <textarea
                  id={`answer-${i}`}
                  className="input flex-1"
                  required
                  maxLength={2000}
                  rows={3}
                  /* No browser help of any kind: a suggested completion would be
                     a hint, and a hint is exactly what a scammer needs. */
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-form-type="other"
                  value={answers[i] || ""}
                  onChange={(e) =>
                    setAnswers((prev) =>
                      qs.map((_, j) => (j === i ? e.target.value : prev[j] || "")),
                    )
                  }
                />
                <div className="mt-0.5">
                  <VoiceInput
                    label="Đọc câu trả lời bằng giọng nói"
                    onError={setError}
                    onText={(t) =>
                      setAnswers((prev) =>
                        qs.map((_, j) =>
                          j === i ? ((prev[j] || "") + " " + t).trim() : prev[j] || "",
                        ),
                      )
                    }
                  />
                </div>
              </div>
            </div>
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
        <details className="disclosure panel px-4 sm:px-5">
          <summary>
            <span>
              Phản hồi đã gửi
              <span className="ml-2 text-2xs font-normal text-slate-500">
                {Object.values(data.responses).flat().length} câu trả lời
              </span>
            </span>
            <span className="caret text-slate-500">›</span>
          </summary>
          <div className="space-y-4 pb-5">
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
          </div>
        </details>
      )}
      {sender && data.status === "SUBMITTED" && !ended && (
        <section className="panel space-y-3 p-4 sm:p-5">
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
        <section className="panel space-y-3 p-4 sm:p-5">
          <span className="chip-caution">
            {RISK[data.analysis.risk_level || "insufficient"]}
          </span>
          <h2>{data.analysis.summary_vi}</h2>
          {(["contradictions", "action_guidance"] as const).map(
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
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-400">
                    {data.analysis[key]!.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              ),
          )}
          <details className="disclosure -mx-1">
            <summary>
              <span>Căn cứ, tuyên bố chưa xác minh và giới hạn</span>
              <span className="caret text-slate-500">›</span>
            </summary>
            <div className="space-y-4 pb-4">
          {(["unverified_claims", "limitations"] as const).map(
            (key) =>
              !!data.analysis[key]?.length && (
                <div key={key}>
                  <h3>
                    {
                      {
                        unverified_claims: "Tuyên bố chưa xác minh",
                        limitations: "Giới hạn phân tích",
                      }[key]
                    }
                  </h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-400">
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
          <p className="text-2xs text-slate-500">
            Nguồn phân tích: {data.analysis.provider} · {data.analysis.model}
          </p>
            </div>
          </details>
        </section>
      )}
      {sender && data.status === "DRAFT" && !ended && (
        <button
          className="self-start text-2xs text-slate-500 transition-colors hover:text-critical-400"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Hủy bản nháp này?")) action("cancel");
          }}
        >
          Hủy bản nháp
        </button>
      )}
      {sender && !ended && data.status !== "DRAFT" && (
        <section className="panel space-y-3 p-4 sm:p-5">
          <h2>Quyết định của anh/chị</h2>
          <p className="text-xs text-slate-500">{data.notice}</p>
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
        <section className="panel space-y-2.5 p-4 sm:p-5">
          <h2>Phiên đã kết thúc</h2>
          <p>
            {STATUS[data.status]}
            {data.decided_at ? ` lúc ${date(data.decided_at)}` : ""}. Để đổi số
            tiền, người nhận, mục đích hoặc câu hỏi, hãy tạo phiên mới.
          </p>
          <p className="text-xs text-slate-500">{data.notice}</p>
          {sender && (
            <Link className="btn-primary" href="/verification/new">
              Tạo phiên mới
            </Link>
          )}
        </section>
      )}
      {!!related.length && (
        <section className="panel p-4 sm:p-5">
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
      <details className="panel p-4 sm:p-5">
        <summary className="cursor-pointer text-sm text-white">Nhật ký phiên</summary>
        <ol className="mt-3 space-y-2 text-xs text-slate-400">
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
