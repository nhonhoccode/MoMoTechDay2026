"use client";
import { useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/api";
export default function Academy() {
  const [data, setData] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [grade, setGrade] = useState<any>(null);
  const [query, setQuery] = useState("");
  const [knowledge, setKnowledge] = useState<any>(null);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("");
  useEffect(() => {
    apiGet(`/academy?category=${encodeURIComponent(category)}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [category]);
  async function search(e: React.FormEvent) {
    e.preventDefault();
    try {
      setKnowledge(await apiGet(`/knowledge?q=${encodeURIComponent(query)}`));
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      setGrade(await apiPost("/academy/grade", { answers }));
    } catch (e: any) {
      setError(e.message);
    }
  }
  const articles = knowledge?.items || data?.lessons || [];
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header>
        <h1 className="display text-3xl">An Tâm Academy</h1>
        <p className="mt-3">
          Thử tình huống giả lập, luyện cách xác minh và tìm hướng dẫn có nguồn.
        </p>
      </header>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={search} className="flex gap-3">
        <label className="flex-1">
          Tìm trong kho kiến thức
          <input
            className="input mt-2"
            value={query}
            maxLength={2000}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="OTP, đặt cọc, người thân…"
          />
        </label>
        <button className="btn-primary self-end">Tìm</button>
      </form>
      {knowledge?.note && <p role="status">{knowledge.note}</p>}
      {articles.map((a: any) => (
        <article key={a.id} id={a.id} className="panel-pad space-y-3">
          <h2>{a.title}</h2>
          <p>{a.excerpt}</p>
          <p className="text-sm">
            {a.publisher} · {a.published_at}
          </p>
          <a
            href={a.external_reference}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Kênh tham khảo công khai
          </a>
        </article>
      ))}
      <section className="panel-pad space-y-5">
        <h2>Luyện qua tình huống</h2>
        <label className="block">
          Ưu tiên bài học
          <select
            className="input mt-2"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Tổng hợp</option>
            <option value="otp_scam">OTP và tài khoản</option>
            <option value="job_scam">Tuyển dụng</option>
            <option value="government_impersonation">Giả danh</option>
          </select>
        </label>
        <form className="space-y-6" onSubmit={submit}>
          {data?.quiz.map((q: any) => (
            <fieldset key={q.id} className="space-y-3">
              <legend className="font-medium text-white">{q.question}</legend>
              {q.options.map((option: string, i: number) => (
                <label className="flex min-h-11 items-center gap-3" key={i}>
                  <input
                    type="radio"
                    name={q.id}
                    required
                    checked={answers[q.id] === i}
                    onChange={() => {
                      setAnswers({ ...answers, [q.id]: i });
                      setGrade(null);
                    }}
                  />
                  {option}
                </label>
              ))}
              {grade && (
                <p role="status">
                  {grade.results.find((r: any) => r.id === q.id)?.correct
                    ? "Đúng. "
                    : "Cần xem lại. "}
                  {grade.results.find((r: any) => r.id === q.id)?.explanation}
                </p>
              )}
            </fieldset>
          ))}
          <button className="btn-primary" disabled={!data}>
            Xem kết quả
          </button>
        </form>
        {grade && (
          <p className="font-medium text-white">
            Đúng {grade.score}/{grade.total} tình huống.
          </p>
        )}
      </section>
    </div>
  );
}
