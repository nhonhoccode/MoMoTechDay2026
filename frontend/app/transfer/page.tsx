'use client';

/**
 * DEMO payment screen — a three-step wizard.
 *
 * Nothing here moves money and nothing is stored as a payment. It exists to
 * show the moment TrustLens is actually useful: right before someone presses
 * "chuyển tiền" to a person they do not really know.
 *
 * Flow: pick a recipient → enter the amount → confirm. Pressing "Xác minh" on
 * the confirm screen asks who the recipient is to the sender, then opens an
 * An Tâm AI verification session carrying that context.
 *
 * One step is on screen at a time and the page fills exactly one viewport, so
 * nobody has to scroll past fields that are not their turn yet.
 *
 * It is deliberately NOT styled to look like any real bank or wallet app.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import Banana from '@/components/Banana';
import VoiceInput from '@/components/VoiceInput';
import FullScreenPage from '@/components/FullScreenPage';
import { apiPost, currentUser } from '@/lib/api';

type Contact = {
  id: string;
  name: string;
  bank: string;
  account: string;
  history: string;
  firstTime: boolean;
  /** Demo account behind this contact — lets the request be delivered to them
   *  directly instead of the sender copying an invite link around. */
  email?: string;
};

/** Mock address book — fictional people and account numbers, DEMO only. */
const CONTACTS: Contact[] = [
  { id: 'mom',  name: 'Mẹ',                         bank: 'Ngân hàng A (demo)', account: '•••• 4417', history: 'Đã chuyển 23 lần', firstTime: false, email: 'me@trustlens.demo' },
  { id: 'an',   name: 'Nguyễn Văn An',              bank: 'Ngân hàng B (demo)', account: '•••• 9032', history: 'Đã chuyển 12 lần', firstTime: false, email: 'an@trustlens.demo' },
  { id: 'binh', name: 'Trần Thị Bình',              bank: 'Ngân hàng A (demo)', account: '•••• 7781', history: 'Đã chuyển 4 lần',  firstTime: false, email: 'binh@trustlens.demo' },
  { id: 'shop', name: 'Shop bán iPhone (Facebook)', bank: 'Ngân hàng C (demo)', account: '•••• 2056', history: 'Lần đầu chuyển',   firstTime: true,  email: 'shop@trustlens.demo' },
  { id: 'ctv',  name: 'Người tuyển CTV (Zalo)',      bank: 'Ngân hàng C (demo)', account: '•••• 6690', history: 'Lần đầu chuyển',   firstTime: true,  email: 'ctv@trustlens.demo' },
];

/**
 * Relationship is not decoration: it is written into the purpose that An Tâm AI
 * analyses, and it decides which caution line the prompt shows. Note that
 * "gia đình" is NOT treated as safe — impersonating a relative is one of the
 * most common scripts in Vietnam, so a never-used account still warns.
 */
const RELATIONS = [
  { id: 'gia_dinh',   label: 'Gia đình',   hint: 'Người thân trong nhà' },
  { id: 'ban_be',     label: 'Bạn bè',     hint: 'Bạn bè, đồng nghiệp đã quen' },
  { id: 'khach_hang', label: 'Khách hàng', hint: 'Mua bán, giao dịch công việc' },
  { id: 'nguoi_la',   label: 'Người lạ',   hint: 'Mới quen qua mạng, chưa gặp mặt' },
] as const;

type RelationId = (typeof RELATIONS)[number]['id'];

const BANKS = ['Ngân hàng A (demo)', 'Ngân hàng B (demo)', 'Ngân hàng C (demo)', 'Ví điện tử D (demo)'];
const QUICK_AMOUNTS = [500_000, 2_000_000, 5_000_000, 20_000_000];
const STEPS = ['Người nhận', 'Số tiền', 'Xác nhận'];
const DRAFT_KEY = 'transfer_draft';

const formatVnd = (n: number) => n.toLocaleString('vi-VN');

function initials(name: string) {
  const parts = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return (parts[parts.length - 1]?.[0] || '?').toUpperCase();
}

export default function TransferPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);

  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<'contacts' | 'manual'>('contacts');
  const [picked, setPicked] = useState('');
  const [mBank, setMBank] = useState(BANKS[0]);
  const [mAccount, setMAccount] = useState('');
  const [mName, setMName] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [relation, setRelation] = useState<RelationId | ''>('');

  const [askRelation, setAskRelation] = useState(false);
  const [askPhase, setAskPhase] = useState<'relation' | 'question'>('relation');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [sent, setSent] = useState<null | { name: string; amount: number }>(null);

  useEffect(() => {
    setUser(currentUser());
    // Bring back whatever was typed before we had to send them to the login page.
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d.mode) setMode(d.mode);
        if (d.picked) setPicked(d.picked);
        if (d.mBank) setMBank(d.mBank);
        if (d.mAccount) setMAccount(d.mAccount);
        if (d.mName) setMName(d.mName);
        if (d.amount) setAmount(d.amount);
        if (d.note) setNote(d.note);
        if (d.relation) setRelation(d.relation);
        if (typeof d.step === 'number') setStep(d.step);
        sessionStorage.removeItem(DRAFT_KEY);
      }
    } catch {
      /* sessionStorage unavailable — the form just starts empty */
    }
    setReady(true);
  }, []);

  const contact = CONTACTS.find((c) => c.id === picked) || null;

  const recipient = useMemo(() => {
    if (mode === 'contacts' && contact)
      return {
        name: contact.name,
        bank: contact.bank,
        account: contact.account,
        firstTime: contact.firstTime,
        email: contact.email,
      };
    if (mode === 'manual' && mAccount.trim())
      return {
        name: mName.trim() || 'Chủ tài khoản chưa rõ',
        bank: mBank,
        account: mAccount.trim(),
        firstTime: true,
        email: undefined as string | undefined,
      };
    return null;
  }, [mode, contact, mAccount, mName, mBank]);

  const amountNum = Number(String(amount).replace(/\D/g, '')) || 0;
  const relationMeta = RELATIONS.find((r) => r.id === relation) || null;

  /** Plain rule shown on the confirm screen, before any relationship is known. */
  const warning =
    recipient?.firstTime && amountNum >= 1_000_000
      ? 'Đây là lần đầu bạn chuyển tiền cho người nhận này.'
      : null;

  /** Caution tied to the chosen relationship — each one says WHY. */
  const relationWarning = (() => {
    if (!relation || !recipient) return null;
    const firstTime = recipient.firstTime;
    if (relation === 'nguoi_la')
      return 'Người lạ quen qua mạng là nhóm rủi ro cao nhất. Hãy xác minh trước khi chuyển bất kỳ số tiền nào.';
    if ((relation === 'gia_dinh' || relation === 'ban_be') && firstTime)
      return 'Bạn chọn người thân/bạn bè nhưng đây là tài khoản lần đầu nhận tiền. Kẻ lừa đảo thường mạo danh người quen — hãy gọi trực tiếp vào số đã lưu để xác nhận.';
    if (relation === 'khach_hang' && (firstTime || amountNum >= 1_000_000))
      return 'Giao dịch mua bán với người nhận mới. Hãy xác minh danh tính và tài khoản nhận trước khi đặt cọc.';
    return null;
  })();

  function saveDraftAndLogin() {
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ mode, picked, mBank, mAccount, mName, amount, note, relation, step }),
      );
      sessionStorage.setItem('antam_after_login', '/transfer');
    } catch {
      /* non-fatal: they will just retype */
    }
    router.push('/login');
  }

  function cancelTransfer() {
    setStep(0);
    setPicked('');
    setMAccount('');
    setMName('');
    setAmount('');
    setNote('');
    setRelation('');
    setQuestion('');
    setSuggestions([]);
    setError('');
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* non-fatal */
    }
  }

  /** Pressing "Xác minh" asks who this person is, then opens the session. */
  function startVerify() {
    if (!recipient) return;
    if (!user) return saveDraftAndLogin();
    setError('');
    setAskPhase('relation');
    setAskRelation(true);
  }

  function buildPurpose() {
    if (!recipient) return '';
    return (
      `Chuẩn bị chuyển ${formatVnd(amountNum)} VND cho "${recipient.name}" ` +
      `(${recipient.bank}, tài khoản ${recipient.account}).` +
      (note.trim() ? ` Nội dung: ${note.trim()}.` : '') +
      (relationMeta ? ` Người gửi mô tả quan hệ: ${relationMeta.label} (${relationMeta.hint}).` : '') +
      (recipient.firstTime ? ' Đây là lần đầu chuyển cho người nhận này.' : '')
    );
  }

  const FALLBACK_QUESTIONS = [
    'Anh/chị có thể gọi video để xác nhận danh tính không?',
    'Tài khoản nhận tiền đứng tên ai, có trùng tên anh/chị không?',
    'Chúng ta có thể xác nhận lại qua kênh liên lạc đã biết từ trước không?',
  ];

  /** Relationship chosen — fetch questions aimed at that relationship. */
  async function loadQuestions() {
    setBusy(true);
    setError('');
    try {
      const q = await apiPost<{ questions: string[] }>('/sessions/questions', {
        purpose: buildPurpose(),
        ...(relation ? { relation } : {}),
      });
      const list = (q.questions || []).slice(0, 3);
      setSuggestions(list.length ? list : FALLBACK_QUESTIONS);
      setQuestion(list[0] || FALLBACK_QUESTIONS[0]);
    } catch {
      setSuggestions(FALLBACK_QUESTIONS);
      setQuestion(FALLBACK_QUESTIONS[0]);
    } finally {
      setBusy(false);
      setAskPhase('question');
    }
  }

  /** Create the session with the chosen question and send it to the recipient. */
  async function sendRequest() {
    if (!recipient) return;
    const q = question.trim();
    if (!q) return setError('Hãy chọn hoặc nhập một câu hỏi.');
    setBusy(true);
    setError('');
    try {
      const created = await apiPost<{ id: string }>('/sessions', {
        recipient_label: recipient.name.slice(0, 120),
        // Sending it to their account means no link to copy and share.
        ...(recipient.email ? { recipient_email: recipient.email } : {}),
        amount_vnd: amountNum,
        purpose: buildPurpose().slice(0, 2000),
        duration_minutes: 30,
        questions: [q],
        two_way: false,
        remember_related: false,
      });
      await apiPost(`/sessions/${created.id}/publish`, {});
      router.push(`/verification/${created.id}`);
    } catch (e: any) {
      setError(e.message || 'Không gửi được yêu cầu xác minh.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <div className="skeleton h-64" />;

  // ---------------- fake receipt ----------------
  if (sent) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center text-center">
        <FullScreenPage />
        <Banana size={40} className="mx-auto -rotate-12" />
        <h1 className="display mt-5 text-2xl">Đã ghi nhận trong bản demo</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-500">
          Màn hình này chỉ mô phỏng. <span className="text-slate-300">Không có đồng nào được chuyển</span> và
          TrustLens không kết nối tới bất kỳ ngân hàng hay ví điện tử nào.
        </p>
        <div className="panel mt-7 p-5 text-left">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Người nhận</dt>
              <dd className="text-right text-slate-200">{sent.name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Số tiền</dt>
              <dd className="text-right font-medium tabular-nums text-slate-200">{formatVnd(sent.amount)} VND</dd>
            </div>
          </dl>
        </div>
        <button
          className="btn-ghost mx-auto mt-6"
          onClick={() => {
            setSent(null);
            cancelTransfer();
          }}
        >
          Thử luồng khác
        </button>
      </div>
    );
  }

  const RecipientSummary = () =>
    recipient ? (
      <button
        onClick={() => setStep(0)}
        className="flex w-full items-center gap-3.5 rounded-xl bg-[rgb(var(--line)/0.04)] px-3.5 py-3 text-left transition-colors hover:bg-[rgb(var(--line)/0.07)]"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-banana text-sm font-medium text-[#fff]">
          {initials(recipient.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-slate-200">{recipient.name}</span>
          <span className="block truncate text-2xs text-slate-500">
            {recipient.bank} · {recipient.account}
          </span>
        </span>
        <span className="shrink-0 text-2xs text-[rgb(var(--banana-text))]">Đổi</span>
      </button>
    ) : null;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4">
      <FullScreenPage />

      {/* DEMO banner — compact, but must stay impossible to miss */}
      <div className="flex items-center gap-2.5 rounded-xl bg-banana-soft px-3.5 py-2.5">
        <Banana size={16} className="shrink-0" />
        <p className="text-2xs leading-snug text-slate-400">
          <span className="font-semibold text-slate-200">Màn hình mô phỏng</span> — không phải ứng dụng ngân
          hàng, không có giao dịch thật. Tên người và số tài khoản đều hư cấu.
        </p>
      </div>

      <header className="animate-fade-up">
        <h1 className="display text-2xl">Chuyển tiền</h1>

        <ol className="mt-3 flex items-center gap-2">
          {STEPS.map((label, i) => {
            const done = i < step;
            const active = i === step;
            return (
              <li key={label} className="flex flex-1 items-center gap-2">
                <button
                  disabled={i > step}
                  onClick={() => i < step && setStep(i)}
                  title={i < step ? `Quay lại bước ${i + 1}: ${label}` : undefined}
                  className={`group flex min-w-0 items-center gap-2 text-left ${
                    i < step ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-2xs font-medium transition-colors ${
                      active || done ? 'bg-banana text-[#fff]' : 'bg-[rgb(var(--line)/0.08)] text-slate-500'
                    }`}
                  >
                    {done ? '✓' : i + 1}
                  </span>
                  <span
                    className={`hidden truncate text-xs transition-colors sm:block ${
                      active ? 'text-slate-200' : 'text-slate-500'
                    } ${done ? 'group-hover:text-white group-hover:underline' : ''}`}
                  >
                    {label}
                  </span>
                </button>
                {i < STEPS.length - 1 && (
                  <span className={`h-px flex-1 transition-colors ${done ? 'bg-banana' : 'bg-[rgb(var(--line)/0.12)]'}`} />
                )}
              </li>
            );
          })}
        </ol>
      </header>

      {/* ---------------- STEP 1 — recipient ---------------- */}
      {step === 0 && (
        <section className="panel animate-fade-up p-4 sm:p-5">
          <div className="mb-4 flex gap-6 border-b border-[rgb(var(--line)/0.1)]">
            {[
              { k: 'contacts', label: 'Danh bạ' },
              { k: 'manual', label: 'Nhập số tài khoản' },
            ].map((t) => (
              <button
                key={t.k}
                onClick={() => setMode(t.k as any)}
                className={`relative -mb-px pb-3 text-sm transition-colors ${
                  mode === t.k ? 'text-white' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {t.label}
                {mode === t.k && <span className="absolute bottom-0 left-0 h-[2px] w-full bg-banana" />}
              </button>
            ))}
          </div>

          {mode === 'contacts' ? (
            <ul className="space-y-0.5">
              {CONTACTS.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => {
                      setPicked(c.id);
                      setStep(1); // picking someone is the whole step — move on
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-[rgb(var(--line)/0.05)]"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[rgb(var(--line)/0.07)] text-xs font-medium text-slate-400">
                      {initials(c.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-200">{c.name}</span>
                      <span className="block truncate text-2xs text-slate-500">
                        {c.bank} · {c.account}
                      </span>
                    </span>
                    <span className={`shrink-0 text-2xs ${c.firstTime ? 'text-[rgb(var(--banana-text))]' : 'text-slate-500'}`}>
                      {c.history}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="label">Ngân hàng / ví</label>
                <select className="input cursor-pointer" value={mBank} onChange={(e) => setMBank(e.target.value)}>
                  {BANKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Số tài khoản</label>
                <input
                  className="input font-mono"
                  inputMode="numeric"
                  placeholder="0123456789"
                  value={mAccount}
                  onChange={(e) => setMAccount(e.target.value.replace(/[^\d\s-]/g, ''))}
                  onKeyDown={(e) => e.key === 'Enter' && mAccount.trim() && setStep(1)}
                />
              </div>
              <div>
                <label className="label">Tên người nhận (nếu biết)</label>
                <input className="input" placeholder="Để trống nếu chưa rõ" value={mName} onChange={(e) => setMName(e.target.value)} />
              </div>
              <p className="text-2xs leading-relaxed text-slate-500">
                Số tài khoản bạn nhập chỉ nằm trong trình duyệt và trong nội dung phiên xác minh. TrustLens
                không tra cứu tài khoản ngân hàng thật.
              </p>
              <button className="btn-primary w-full" disabled={!mAccount.trim()} onClick={() => setStep(1)}>
                Tiếp tục
              </button>
            </div>
          )}
        </section>
      )}

      {/* ---------------- STEP 2 — amount ---------------- */}
      {step === 1 && (
        <section className="animate-fade-up space-y-3">
          <RecipientSummary />

          <div className="panel p-4 sm:p-5">
            <label className="label">Số tiền (VND)</label>
            <input
              autoFocus
              className="input text-lg tabular-nums"
              inputMode="numeric"
              placeholder="0"
              value={amountNum ? formatVnd(amountNum) : ''}
              onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && amountNum > 0 && setStep(2)}
            />
            <div className="mt-2.5 flex flex-wrap gap-2">
              {QUICK_AMOUNTS.map((a) => (
                <button key={a} onClick={() => setAmount(String(a))} className="chip-neutral transition-opacity hover:opacity-70">
                  {formatVnd(a)}
                </button>
              ))}
            </div>

            <div className="mt-4">
              <label className="label">Nội dung chuyển khoản</label>
              <input
                className="input"
                placeholder="Ví dụ: dat coc mua dien thoai"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={120}
                onKeyDown={(e) => e.key === 'Enter' && amountNum > 0 && setStep(2)}
              />
            </div>
          </div>

          <div className="flex gap-3">
            <button className="btn-ghost" onClick={() => setStep(0)}>
              Quay lại
            </button>
            <button className="btn-primary flex-1" disabled={amountNum <= 0} onClick={() => setStep(2)}>
              Tiếp tục
            </button>
          </div>
        </section>
      )}

      {/* ---------------- STEP 3 — confirm ---------------- */}
      {step === 2 && recipient && (
        <section className="animate-fade-up space-y-3">
          <button
            onClick={() => setStep(1)}
            className="-mb-1 inline-flex items-center gap-1.5 text-xs text-slate-500 transition-colors hover:text-white"
          >
            <span aria-hidden>←</span> Quay lại
          </button>

          <div className="panel p-4 sm:p-5">
            <dl className="space-y-3">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-xs text-slate-500">Người nhận</dt>
                <dd className="text-right">
                  <span className="block text-sm text-slate-200">{recipient.name}</span>
                  <span className="block text-2xs text-slate-500">
                    {recipient.bank} · {recipient.account}
                  </span>
                </dd>
              </div>
              <div className="hairline" />
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-xs text-slate-500">Số tiền</dt>
                <dd className="display text-xl tabular-nums">
                  {formatVnd(amountNum)}
                  <span className="ml-1.5 font-sans text-base font-normal text-slate-500">VND</span>
                </dd>
              </div>
              {note.trim() && (
                <>
                  <div className="hairline" />
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-xs text-slate-500">Nội dung</dt>
                    <dd className="text-right text-sm text-slate-300">{note.trim()}</dd>
                  </div>
                </>
              )}
            </dl>
            <button onClick={() => setStep(1)} className="mt-4 text-2xs text-[rgb(var(--banana-text))] hover:underline">
              Sửa số tiền
            </button>
          </div>

          {warning && (
            <div className="rounded-xl border border-[rgb(var(--banana-deep)/0.4)] bg-banana-soft px-4 py-3">
              <p className="text-sm leading-relaxed text-slate-300">{warning}</p>
            </div>
          )}

          {!user && (
            <p className="text-xs text-slate-500">
              Cần{' '}
              <button className="text-[rgb(var(--banana-text))] hover:underline" onClick={saveDraftAndLogin}>
                đăng nhập
              </button>{' '}
              để tạo phiên xác minh — thông tin bạn vừa nhập sẽ được giữ lại.
            </p>
          )}

          {/* Three choices. "Xác minh" is the recommended one and carries the
              visual weight; the other two stay plain so neither is hidden nor
              shamed — trusting someone you genuinely know is a valid answer. */}
          <button className="btn-primary w-full" disabled={busy} onClick={startVerify}>
            {busy && <span className="btn-spinner" />}
            {busy ? 'Đang tạo phiên xác minh' : 'Xác minh'}
          </button>

          <div className="flex gap-3">
            <button className="btn-ghost" disabled={busy} onClick={cancelTransfer}>
              Hủy
            </button>
            <button className="btn-ghost flex-1" disabled={busy} onClick={() => setConfirmSkip(true)}>
              Tin tưởng người này
            </button>
          </div>

          {error && <div className="rounded-xl bg-[rgb(var(--critical)/0.1)] p-4 text-sm text-critical-400">{error}</div>}
        </section>
      )}

      {/* ------------- relationship + question, in one dialog ------------- */}
      {askRelation && recipient && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[rgb(var(--ink-950)/0.8)] p-5 backdrop-blur-sm">
          <div className="panel w-full max-w-md animate-scale-in p-5 sm:p-6">
            {askPhase === 'relation' ? (
              <>
                <h2 className="text-base font-medium text-white">Người này là ai với bạn?</h2>
                <p className="mt-1.5 text-2xs leading-snug text-slate-500">
                  Câu hỏi xác minh sẽ bám theo quan hệ anh/chị chọn.
                </p>

                <div
                  role="radiogroup"
                  aria-label="Quan hệ với người nhận"
                  className="mt-4 grid gap-2 sm:grid-cols-2"
                >
                  {RELATIONS.map((r) => {
                    const on = relation === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setRelation(r.id)}
                        className={`rounded-xl border px-3.5 py-3 text-left transition-all duration-200 ${
                          on
                            ? 'border-[rgb(var(--banana-deep))] bg-banana-soft ring-2 ring-[rgb(var(--banana)/0.3)]'
                            : 'border-[rgb(var(--line)/0.14)] hover:border-[rgb(var(--line)/0.35)]'
                        }`}
                      >
                        <span className={`block text-sm ${on ? 'text-white' : 'text-slate-200'}`}>
                          {r.label}
                        </span>
                        <span className="mt-0.5 block text-2xs leading-snug text-slate-500">
                          {r.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {relationWarning && (
                  <p className="mt-4 rounded-xl border border-[rgb(var(--banana-deep)/0.4)] bg-banana-soft px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
                    {relationWarning}
                  </p>
                )}

                <div className="mt-5 flex gap-3">
                  <button className="btn-ghost" disabled={busy} onClick={() => setAskRelation(false)}>
                    Quay lại
                  </button>
                  <button
                    className="btn-primary flex-1"
                    disabled={!relation || busy}
                    onClick={loadQuestions}
                  >
                    {busy && <span className="btn-spinner" />}
                    {busy ? 'Đang gợi ý…' : 'Tiếp tục'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-base font-medium text-white">Hỏi {recipient.name} một câu</h2>
                <p className="mt-1.5 text-2xs leading-snug text-slate-500">
                  Hãy hỏi điều chỉ hai người biết — thứ không nằm trong bất kỳ hệ thống nào.
                </p>

                <ul className="mt-4 space-y-1.5">
                  {suggestions.map((sug, i) => {
                    const on = sug.trim() === question.trim();
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => setQuestion(sug)}
                          className={`flex w-full items-start gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs leading-snug transition-all ${
                            on
                              ? 'border-[rgb(var(--banana-deep))] bg-banana-soft text-white'
                              : 'border-[rgb(var(--line)/0.14)] text-slate-400 hover:border-[rgb(var(--line)/0.35)]'
                          }`}
                        >
                          <span className="mt-[1px] shrink-0">{on ? '●' : '○'}</span>
                          <span className="min-w-0">{sug}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-3 flex items-start gap-2">
                  <textarea
                    className="input min-h-[52px] flex-1 py-2.5 text-sm"
                    rows={2}
                    maxLength={500}
                    placeholder="Chọn một gợi ý, hoặc tự nhập / bấm micro để đọc"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                  <div className="mt-0.5">
                    <VoiceInput
                      label="Đọc câu hỏi bằng giọng nói"
                      onError={setError}
                      onText={(t) => setQuestion((q) => (q ? q + ' ' : '') + t)}
                    />
                  </div>
                </div>
                <p className="mt-1.5 text-2xs leading-snug text-slate-500">
                  Không hỏi mã OTP, mật khẩu, số thẻ hay giấy tờ — hệ thống sẽ từ chối.
                </p>

                <div className="mt-5 flex gap-3">
                  <button
                    className="btn-ghost"
                    disabled={busy}
                    onClick={() => setAskPhase('relation')}
                  >
                    Quay lại
                  </button>
                  <button
                    className="btn-primary flex-1"
                    disabled={busy || !question.trim()}
                    onClick={sendRequest}
                  >
                    {busy && <span className="btn-spinner" />}
                    {busy ? 'Đang gửi…' : `Gửi cho ${recipient.name}`}
                  </button>
                </div>
              </>
            )}

            {error && (
              <p className="mt-3 rounded-xl bg-[rgb(var(--critical)/0.1)] p-3 text-xs text-critical-400">
                {error}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ---------------- skip confirmation ---------------- */}
      {confirmSkip && recipient && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[rgb(var(--ink-950)/0.8)] p-5 backdrop-blur-sm">
          <div className="panel w-full max-w-sm animate-scale-in p-5 sm:p-6">
            <h2 className="text-base font-medium text-white">Chuyển mà chưa xác minh?</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Bạn đang chuyển <span className="text-slate-200">{formatVnd(amountNum)} VND</span> cho{' '}
              <span className="text-slate-200">{recipient.name}</span>
              {recipient.firstTime && ' — người lần đầu nhận tiền từ bạn'}.
            </p>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Trong thực tế, tiền đã chuyển đi rất khó lấy lại. Nếu chưa chắc chắn, hãy xác minh trước.
            </p>
            <div className="mt-6 space-y-2">
              <button
                className="btn-primary w-full"
                onClick={() => {
                  setConfirmSkip(false);
                  startVerify();
                }}
              >
                Xác minh trước đã
              </button>
              <button
                className="btn-ghost w-full"
                onClick={() => {
                  setConfirmSkip(false);
                  setSent({ name: recipient.name, amount: amountNum });
                }}
              >
                Tôi tin tưởng, chuyển luôn (demo)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
