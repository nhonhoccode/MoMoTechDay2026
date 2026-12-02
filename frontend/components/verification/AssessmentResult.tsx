import { Assessment, RISK } from "@/lib/verification";

export default function AssessmentResult({
  result,
}: {
  result: Partial<Assessment>;
}) {
  if (!result.summary_vi)
    return (
      <p className="text-sm text-slate-500">
        AI chỉ hỗ trợ xem căn cứ; bạn luôn tự quyết định.
      </p>
    );
  return (
    <section className="space-y-4" aria-label="Kết quả AI hỗ trợ">
      <div>
        <span className="chip-neutral">
          {RISK[result.risk_level || "insufficient"] || "Chưa đủ thông tin"}
        </span>
        <p className="mt-3 text-sm leading-relaxed">{result.summary_vi}</p>
      </div>
      {!!result.action_guidance?.length && (
        <div>
          <h3 className="text-sm font-medium">Bạn có thể làm tiếp</h3>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed">
            {result.action_guidance.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {!!result.contradictions?.length && (
        <div>
          <h3 className="text-sm font-medium">Điểm chưa khớp</h3>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">
            {result.contradictions.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {(!!result.evidence?.length ||
        !!result.unverified_claims?.length ||
        !!result.limitations?.length) && (
        <details className="text-sm">
          <summary className="min-h-[44px] cursor-pointer py-2">
            Căn cứ và giới hạn
          </summary>
          {result.evidence?.map((item, i) => (
            <blockquote
              key={i}
              className="my-3 border-l-2 border-[rgb(var(--banana))] pl-3 leading-relaxed"
            >
              “{item.quote}”
            </blockquote>
          ))}
          {!!result.unverified_claims?.length && (
            <div className="mt-3">
              <h4 className="font-medium">Chưa được xác minh</h4>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {result.unverified_claims.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <ul className="mt-3 list-disc space-y-1 pl-5 text-slate-500">
            {result.limitations?.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
          {!!result.knowledge_sources?.length && (
            <ul className="mt-3 space-y-2 text-xs text-slate-500">
              {result.knowledge_sources.map((source) => (
                <li key={source.id}>
                  <a
                    className="underline"
                    href={source.url}
                    target={
                      source.url.startsWith("https:") ? "_blank" : undefined
                    }
                    rel="noreferrer"
                  >
                    {source.title}
                  </a>
                  <span className="block">
                    {source.publisher} · {source.published_at}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">
            {result.provider === "template"
              ? "Phân tích bằng quy tắc nội bộ."
              : "Phân tích với dịch vụ AI."}{" "}
            Câu trả lời đúng không chứng minh danh tính.
          </p>
        </details>
      )}
    </section>
  );
}
