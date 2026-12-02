'use client';

/**
 * The sender settles on ONE question before the invite link exists.
 *
 * Suggestions from An Tâm AI sit in a compact list — tap one to use it, then
 * edit the wording, or ignore them and type / dictate your own. Questions are
 * locked once published, so this is the last point where it can change.
 *
 * The server rejects questions that fish for OTP / passwords / ID numbers, so
 * that rule is stated up front instead of only appearing as an error.
 */

import { useState } from 'react';
import { apiPatch, apiPost } from '@/lib/api';
import VoiceInput from './VoiceInput';

export default function QuestionEditor({
  session,
  onPublished,
  onError,
}: {
  session: any;
  onPublished: (v: any) => void;
  onError: (m: string) => void;
}) {
  const [suggestions, setSuggestions] = useState<string[]>(session.questions || []);
  const [question, setQuestion] = useState<string>(session.questions?.[0] || '');
  const [busy, setBusy] = useState<'' | 'suggest' | 'publish'>('');
  async function suggest() {
    setBusy('suggest');
    onError('');
    try {
      // `relation` is also inferable from the purpose server-side; sending it
      // explicitly keeps the suggestions correct if the wording ever changes.
      const r = await apiPost<{ questions: string[] }>('/sessions/questions', {
        purpose: session.purpose,
        ...(session.relation ? { relation: session.relation } : {}),
      });
      if (r.questions?.length) {
        setSuggestions(r.questions);
        setQuestion(r.questions[0]);
      }
    } catch (e: any) {
      onError(e.message || 'Chưa gợi ý được câu hỏi. Anh/chị có thể tự nhập.');
    } finally {
      setBusy('');
    }
  }

  async function publish() {
    const clean = question.trim();
    if (!clean) return onError('Hãy chọn hoặc nhập một câu hỏi.');
    setBusy('publish');
    onError('');
    try {
      // Save the edit first — the draft body carries every locked field.
      await apiPatch(`/sessions/${session.id}`, {
        recipient_label: session.recipient_label,
        recipient_email: session.recipient_email || null,
        amount_vnd: session.amount_vnd,
        purpose: session.purpose,
        duration_minutes: session.duration_minutes,
        questions: [clean],
        two_way: session.two_way,
        remember_related: session.remember_related,
      });
      const published = await apiPost<any>(`/sessions/${session.id}/publish`, {});
      onPublished(published);
    } catch (e: any) {
      onError(e.message || 'Không phát hành được lời mời.');
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="panel space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Câu hỏi gửi người nhận</h2>
        <button className="btn-ghost !px-3 !py-1.5 !text-2xs" disabled={busy !== ''} onClick={suggest}>
          {busy === 'suggest' ? 'Đang gợi ý…' : 'Gợi ý lại'}
        </button>
      </div>

      {!!suggestions.length && (
        <div>
          <p className="text-2xs text-slate-500">Gợi ý — bấm để chọn một câu:</p>
          <ul className="mt-1.5 space-y-0.5">
            {suggestions.map((sug, i) => {
              const on = sug.trim() === question.trim();
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => setQuestion(sug)}
                    className={`flex w-full items-start gap-1.5 rounded-lg px-2 py-1 text-left text-2xs leading-snug transition-colors ${
                      on
                        ? 'bg-banana-soft text-[rgb(var(--banana-text))]'
                        : 'text-slate-500 hover:bg-[rgb(var(--line)/0.05)] hover:text-slate-300'
                    }`}
                  >
                    <span className="mt-[3px] shrink-0">{on ? '●' : '○'}</span>
                    <span className="min-w-0">{sug}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div>
        <label className="label !mb-1.5" htmlFor="the-question">
          Câu hỏi sẽ gửi đi
        </label>
        <div className="flex items-start gap-2">
          <textarea
            id="the-question"
            className="input min-h-[52px] flex-1 py-2.5 text-sm"
            rows={2}
            maxLength={500}
            placeholder="Chọn một gợi ý ở trên, hoặc tự nhập / bấm micro để đọc"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <div className="mt-0.5">
            <VoiceInput
              label="Đọc câu hỏi bằng giọng nói"
              onError={onError}
              onText={(t) => setQuestion((q) => (q ? q + ' ' : '') + t)}
            />
          </div>
        </div>
        <p className="mt-1.5 text-2xs leading-snug text-slate-500">
          Không hỏi mã OTP, mật khẩu, số thẻ hay giấy tờ — hệ thống sẽ từ chối.
        </p>
      </div>

      <button
        className="btn-primary w-full"
        disabled={busy !== '' || !question.trim()}
        onClick={publish}
      >
        {busy === 'publish' && <span className="btn-spinner" />}
        {busy === 'publish' ? 'Đang phát hành…' : 'Phát hành link mời'}
      </button>
      <p className="text-2xs leading-snug text-slate-500">
        Sau khi phát hành, số tiền, người nhận, mục đích và câu hỏi được khóa.
      </p>
    </section>
  );
}
