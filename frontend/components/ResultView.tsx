'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from './Icon';
import RiskGauge from './RiskGauge';
import { SOURCE_STATUS_VI, VERDICT_VI, categoryVi, formatDate } from '@/lib/format';

/**
 * Three things are visible immediately: the verdict, what was found, what to do.
 * Everything else — scoring maths, every source, live inspection, raw JSON — sits
 * behind a disclosure. Nothing is removed; the evidence is one click away.
 */

function Detail({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <details className="disclosure border-t border-[rgb(var(--line)/0.1)]">
      <summary>
        <span>{title}</span>
        <Icon name="chevronRight" size={16} className="caret shrink-0 text-slate-600" />
      </summary>
      <div className="pb-6">
        {note && <p className="mb-4 text-xs leading-relaxed text-slate-500">{note}</p>}
        {children}
      </div>
    </details>
  );
}

function verdictChip(verdict: string, status: string) {
  if (status !== 'available') return <span className="chip-neutral">{SOURCE_STATUS_VI[status] || status}</span>;
  const cls: Record<string, string> = {
    phishing: 'chip-critical',
    malware: 'chip-critical',
    suspicious: 'chip-caution',
    no_record: 'chip-neutral',
    clean: 'chip-safe',
  };
  return <span className={cls[verdict] || 'chip-neutral'}>{VERDICT_VI[verdict] || verdict}</span>;
}

/** Read the verdict aloud. Mounted client-side only so SSR and the client agree. */
function ReadAloud({ text }: { text: string }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => setAvailable('speechSynthesis' in window), []);
  if (!available) return null;
  return (
    <button
      className="btn-ghost !px-3.5 !py-2 !text-xs"
      onClick={() => {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'vi-VN';
        window.speechSynthesis.speak(u);
      }}
    >
      <Icon name="speaker" size={15} />
      Đọc kết quả
    </button>
  );
}

export default function ResultView({ result }: { result: any }) {
  const ex = result.explanation || {};
  const intel: any[] = result.threat_intelligence || [];
  const heuristics = intel.find((r) => r.source === 'trustlens_heuristics');
  const indicators = (ex.indicators || []).slice(0, 5);
  const actions = (ex.recommended_actions || []).slice(0, 4);
  /* "AI" here means a model actually wrote this summary. A timed-out call falls
     back to the deterministic explainer, and saying so is the honest thing. */
  const aiWrote = ex.provider && ex.provider !== 'template' && ex.provider_status === 'ok';

  return (
    <div className="space-y-5">
      <RiskGauge
        score={result.risk_score}
        level={result.risk_level}
        levelVi={result.risk_level_vi}
        sufficiency={result.evidence_sufficiency_vi}
        statement={result.verdict_statement}
      />

      {ex.summary && (
        <section className="panel-pad animate-fade-up">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium text-white">
              {aiWrote ? 'AI phân tích' : 'Phân tích nội bộ'}
            </h3>
            <span className={`chip ${aiWrote ? 'chip-momo' : 'chip-neutral'}`}>
              <Icon name={aiWrote ? 'sparkle' : 'shield'} size={12} />
              {aiWrote ? ex.provider : 'không dùng AI'}
            </span>
          </div>
          <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-slate-300">
            {ex.summary}
          </p>
          {ex.provider_status === 'fallback' && ex.note && (
            <p className="mt-3 text-xs leading-relaxed text-[rgb(var(--warn-text))]">{ex.note}</p>
          )}
          <div className="mt-4">
            <ReadAloud text={ex.summary} />
          </div>
        </section>
      )}

      {!ex.summary && (
        <ReadAloud text={result.verdict_statement || 'Chưa đủ thông tin'} />
      )}

      {result.decoded_qr && (
        <section className="panel-pad">
          <h3 className="text-sm font-medium text-white">Nội dung mã QR</h3>
          <p className="mt-1.5 text-2xs text-slate-500">Đích đến chưa được mở.</p>
          <p className="mt-3 whitespace-pre-wrap break-all font-mono text-xs text-slate-300">
            {result.decoded_qr.text}
          </p>
        </section>
      )}

      {/* ---- What was found ---- */}
      {!!indicators.length && (
        <section className="panel-pad animate-fade-up">
          <h3 className="text-sm font-medium text-white">Dấu hiệu phát hiện</h3>
          <ul className="mt-4 space-y-4">
            {indicators.map((ind: any, i: number) => (
              <li key={i} className="flex gap-3.5">
                <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-banana" />
                <div className="min-w-0">
                  <div className="text-sm text-slate-200">{ind.title}</div>
                  {ind.quote && (
                    <p className="mt-1 font-mono text-xs text-[rgb(var(--banana-text))]">“{ind.quote}”</p>
                  )}
                  {ind.why && <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{ind.why}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- What to do ---- */}
      {!!actions.length && (
        <section className="panel-pad animate-fade-up">
          <h3 className="text-sm font-medium text-white">Bạn nên làm gì</h3>
          <ul className="mt-4 space-y-3">
            {actions.map((v: string, i: number) => (
              <li key={i} className="flex gap-3.5 text-sm leading-relaxed text-slate-300">
                <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-slate-600" />
                {v}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- Everything else, folded away ---- */}
      <section className="panel px-6 sm:px-7">
        <Detail
          title="Cách tính điểm"
          note="Mỗi điểm gắn với một bằng chứng. Bằng chứng trùng nhóm không được cộng hai lần."
        >
          {result.score_breakdown?.length ? (
            <ol className="space-y-3">
              {result.score_breakdown.map((b: any, i: number) => (
                <li key={i} className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm text-slate-200">{b.label}</div>
                    <div className="mt-0.5 font-mono text-2xs text-slate-600">{b.source}</div>
                    {b.basis && <p className="mt-1 text-xs leading-relaxed text-slate-500">{b.basis}</p>}
                  </div>
                  <span className="shrink-0 font-mono text-sm tabular-nums text-slate-400">
                    +{b.points_applied}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-500">
              Không có bằng chứng nào được tính điểm. Điều này không có nghĩa là an toàn.
            </p>
          )}
          {!!result.discarded_duplicate_evidence?.length && (
            <p className="mt-4 text-2xs text-slate-500">
              {result.discarded_duplicate_evidence.length} tín hiệu bị loại để tránh cộng điểm trùng.
            </p>
          )}
        </Detail>

        {!!intel.length && (
          <Detail title={`Nguồn dữ liệu đã kiểm tra (${intel.length})`}>
            <ul className="space-y-3.5">
              {intel.map((r: any, i: number) => (
                <li key={i}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-200">{r.source_name}</span>
                    {verdictChip(r.verdict, r.status)}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{r.detail}</p>
                </li>
              ))}
            </ul>
          </Detail>
        )}

        {!!heuristics?.evidence?.findings?.length && (
          <Detail title="Phân tích tên miền">
            <ul className="space-y-2.5">
              {heuristics.evidence.findings.map((f: any, i: number) => (
                <li key={i} className="text-xs leading-relaxed text-slate-400">
                  <span className="font-mono text-2xs text-slate-600">{f.code}</span>
                  <span className="mx-1.5 text-slate-700">·</span>
                  {f.text}
                </li>
              ))}
            </ul>
          </Detail>
        )}

        {result.live_inspection?.performed !== undefined && (
          <Detail
            title="Kiểm tra trực tiếp đường dẫn"
            note="Không thực thi JavaScript, không tải tệp, chặn mọi địa chỉ nội bộ."
          >
            <dl className="grid gap-x-8 gap-y-3 text-xs sm:grid-cols-2">
              {[
                ['Trạng thái', result.live_inspection.status],
                ['HTTP', result.live_inspection.http_status ?? '-'],
                ['URL cuối', result.live_inspection.final_url ?? '-'],
                ['Tiêu đề trang', result.live_inspection.title ?? '-'],
                ['IP phân giải', (result.live_inspection.resolved_ips || []).join(', ') || '-'],
                [
                  'Có ô nhập mật khẩu',
                  result.live_inspection.has_password_field === null
                    ? '-'
                    : result.live_inspection.has_password_field
                    ? 'Có'
                    : 'Không',
                ],
              ].map(([k, v]: any) => (
                <div key={k} className="min-w-0">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="mt-0.5 break-all text-slate-300">{String(v)}</dd>
                </div>
              ))}
            </dl>
            {result.live_inspection.reason && (
              <p className="mt-4 text-xs text-[rgb(var(--alert-text))]">{result.live_inspection.reason}</p>
            )}
          </Detail>
        )}

        {result.document?.text && (
          <Detail title="Văn bản trích từ tài liệu">
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-ink-850 p-4 font-mono text-xs leading-relaxed text-slate-400">
              {result.document.text}
            </pre>
          </Detail>
        )}

        {!!result.ocr && (
          <Detail title="Văn bản đọc từ ảnh (OCR)" note={result.ocr.note}>
            <p className="mb-3 text-2xs text-slate-500">
              {result.ocr.engine} · {result.ocr.language} · độ tin cậy {result.ocr.confidence}%
            </p>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-ink-850 p-4 font-mono text-xs leading-relaxed text-slate-400">
              {result.ocr.text || '(không đọc được văn bản)'}
            </pre>
          </Detail>
        )}

        {!!result.extracted_urls?.length && (
          <Detail title={`Đường dẫn trong nội dung (${result.extracted_urls.length})`}>
            <ul className="space-y-3">
              {result.extracted_urls.map((u: any, i: number) => (
                <li key={i}>
                  <div className="break-all font-mono text-xs text-slate-300">{u.url}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {u.results.map((r: any, j: number) => (
                      <span key={j}>{verdictChip(r.verdict, r.status)}</span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Detail>
        )}

        {!!result.extracted_phones?.length && (
          <Detail title="Số điện thoại trong nội dung" note={result.spoofing_warning}>
            <ul className="space-y-2">
              {result.extracted_phones.map((p: any, i: number) => (
                <li key={i} className="flex items-center justify-between text-sm">
                  <span className="font-mono text-slate-300">{p.masked_number}</span>
                  <span className="text-2xs text-slate-500">
                    {p.report_count} báo cáo · {p.status_vi}
                  </span>
                </li>
              ))}
            </ul>
          </Detail>
        )}

        {result.community && (
          <Detail title="Dữ liệu cộng đồng" note={result.community.caveat}>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-4">
              {[
                ['Báo cáo', result.community.report_count],
                ['Đã xác minh', result.community.verified_report_count],
                ['Người báo', result.community.distinct_reporters],
                ['Tin cậy', `${result.community.community_confidence}%`],
              ].map(([k, v]: any) => (
                <div key={k}>
                  <dt className="text-2xs text-slate-500">{k}</dt>
                  <dd className="mt-0.5 tabular-nums text-slate-200">{v}</dd>
                </div>
              ))}
            </dl>
            {!!result.official_channels?.length && (
              <ul className="mt-5 space-y-1.5 text-xs text-slate-500">
                {result.official_channels.map((c: any, i: number) => (
                  <li key={i}>
                    {c.name}: <span className="text-slate-300">{c.value}</span>
                  </li>
                ))}
              </ul>
            )}
          </Detail>
        )}

        {!!ex.verification_steps?.length && (
          <Detail title="Cách tự xác minh">
            <ol className="space-y-3">
              {ex.verification_steps.map((v: string, i: number) => (
                <li key={i} className="flex gap-3.5 text-sm leading-relaxed text-slate-300">
                  <span className="font-mono text-2xs text-slate-600">{String(i + 1).padStart(2, '0')}</span>
                  {v}
                </li>
              ))}
            </ol>
          </Detail>
        )}

        {result.campaign && (
          <Detail title="Chiến dịch liên quan" note={result.campaign.caveat}>
            <Link
              href={`/intelligence/campaigns/${result.campaign.campaign_id}`}
              className="block rounded-xl bg-banana-soft p-4 transition-opacity hover:opacity-85"
            >
              <div className="font-mono text-2xs text-[rgb(var(--banana-text))]">
                {result.campaign.code}
              </div>
              <div className="mt-1 text-sm text-slate-200">{result.campaign.name}</div>
              <p className="mt-1.5 text-xs text-slate-500">{result.campaign.reason}</p>
            </Link>
          </Detail>
        )}

        {ex.uncertainty && (
          <Detail title="Mức độ bất định">
            <p className="text-xs leading-relaxed text-slate-400">{ex.uncertainty}</p>
            <p className="mt-3 text-2xs text-slate-500">
              Phân loại: {result.category_vi || categoryVi(result.category)} · Nguồn diễn giải:{' '}
              {ex.provider} · {result.duration_ms} ms · {formatDate(result.created_at)}
            </p>
          </Detail>
        )}

        <Detail title="Dữ liệu JSON thô">
          <pre className="max-h-96 overflow-auto rounded-xl bg-ink-850 p-4 font-mono text-[11px] leading-relaxed text-slate-500">
            {JSON.stringify(result, null, 2)}
          </pre>
        </Detail>
      </section>

      <p className="px-1 text-2xs leading-relaxed text-slate-500">{result.disclaimer}</p>
    </div>
  );
}
