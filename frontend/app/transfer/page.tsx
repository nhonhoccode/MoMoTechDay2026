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
 * Styled after the MoMo app's transfer screen on purpose: this is a feature
 * proposal for MoMo, so it shows where An Tâm would sit inside that flow. The
 * "Mô phỏng" chip and notice keep it from passing as a real payment screen.
 */

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import VoiceInput from '@/components/VoiceInput';
import FullScreenPage from '@/components/FullScreenPage';
import { ApiError, apiPost, clearSession, currentUser } from '@/lib/api';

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
const PAY_STEPS = ['Người nhận', 'Số tiền', 'Xác nhận'];
/* Choosing to verify does not open a dialog on top of the wizard — it adds two
   more steps to the same wizard, so the screen never stacks. */
const VERIFY_STEPS = ['Quan hệ', 'Câu hỏi'];
const STEP_RELATION = PAY_STEPS.length;      // 3
const STEP_QUESTION = PAY_STEPS.length + 1;  // 4
const DRAFT_KEY = 'transfer_draft';

/* Reply deadlines offered as a segmented control; anything else goes through
   the "Tùy chỉnh" number field, which still accepts 1–1440 minutes. */
const DURATION_PRESETS = [
  { minutes: 5, label: '5 phút' },
  { minutes: 10, label: '10 phút' },
  { minutes: 30, label: '30 phút' },
  { minutes: 60, label: '1 giờ' },
  { minutes: 1440, label: '24 giờ' },
] as const;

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
  /* Which way the wizard is moving, so a step slides in from the side it
     came from. Always entering from the right made "Quay lại" feel like
     another step forward. */
  const [dir, setDir] = useState<1 | -1>(1);
  const [mode, setMode] = useState<'contacts' | 'manual'>('contacts');
  const [picked, setPicked] = useState('');
  const [mBank, setMBank] = useState(BANKS[0]);
  const [mAccount, setMAccount] = useState('');
  const [mName, setMName] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [relation, setRelation] = useState<RelationId | ''>('');

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [preferredQuestion, setPreferredQuestion] = useState("");
  const [recipientAvailable, setRecipientAvailable] = useState(false);
  const [suggestionNote, setSuggestionNote] = useState("");
  const [suggestedByAI, setSuggestedByAI] = useState(false);
  const [variant, setVariant] = useState(0);
  const [durationMinutes, setDurationMinutes] = useState(10);
  const [customDuration, setCustomDuration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [sent, setSent] = useState<null | { name: string; amount: number }>(null);

  const skipModal = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (confirmSkip && skipModal.current && !skipModal.current.open) skipModal.current.showModal();
  }, [confirmSkip]);

  useEffect(() => {
    /* Signed-in screen. It shows an address book and opens verification
       sessions on the account's behalf, so pasting the URL while signed out
       must not render any of it — not even for the instant before a redirect.
       `ready` stays false, so the skeleton is all an anonymous visitor sees
       on the way back to the home page. */
    const signedIn = currentUser();
    if (!signedIn) {
      router.replace('/');
      return;
    }
    setUser(signedIn);
    // Bring back whatever was typed before we left for the assistant.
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
        if (d.durationMinutes) setDurationMinutes(d.durationMinutes);
        if (d.customDuration) setCustomDuration(true);
        // A restored draft has no suggestions loaded yet, so the question
        // step would be empty. Drop back to the confirm step and let the user
        // press "Xác minh" again.
        if (typeof d.step === "number")
          setStep(Math.min(d.step, PAY_STEPS.length - 1));
        sessionStorage.removeItem(DRAFT_KEY);
      }
      const rawQuestion = sessionStorage.getItem("antam_question_draft");
      if (rawQuestion) {
        const draft = JSON.parse(rawQuestion);
        if (
          draft.owner_id === currentUser()?.id &&
          typeof draft.question === "string"
        )
          setPreferredQuestion(draft.question.slice(0, 500));
        sessionStorage.removeItem("antam_question_draft");
      }
    } catch {
      /* sessionStorage unavailable — the form just starts empty */
    }
    setReady(true);
  }, [router]);

  /* The demo address book is the same for every demo login, so the account
     that is signed in would otherwise appear in its own contact list. The
     backend refuses a self-transfer anyway; hiding it here means the user is
     not walked through three steps before being told no. */
  const contacts = useMemo(
    () =>
      CONTACTS.filter(
        (c) =>
          !user?.email ||
          !c.email ||
          c.email.toLowerCase() !== String(user.email).toLowerCase(),
      ),
    [user?.email],
  );
  const contact = contacts.find((c) => c.id === picked) || null;

  /* Signing in as someone who was already picked (restored draft, account
     switch) must not leave a self-transfer selected. */
  useEffect(() => {
    if (picked && !contacts.some((c) => c.id === picked)) setPicked("");
  }, [contacts, picked]);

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

  function persistDraft() {
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          mode,
          picked,
          mBank,
          mAccount,
          mName,
          amount,
          note,
          relation,
          step,
          durationMinutes,
          customDuration,
        }),
      );
    } catch {
      /* non-fatal: they will just retype */
    }
  }

  function askAssistant() {
    persistDraft();
    try {
      sessionStorage.setItem(
        "antam_assistant_draft",
        `Gợi ý câu hỏi xác thực ban đầu cho tình huống sau: ${questionContext()}`,
      );
    } catch {
      /* navigation still works */
    }
    router.push("/assistant");
  }

  function cancelTransfer() {
    goStep(0);
    setPicked('');
    setMAccount('');
    setMName('');
    setAmount('');
    setNote('');
    setRelation('');
    setQuestion('');
    setPreferredQuestion('');
    setSuggestions([]);
    setError('');
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* non-fatal */
    }
  }

  /* The column is centred, so a step that is 57px shorter than the last one
     teleports the header. Pinning the box to the measured height of whatever
     step is mounted lets CSS animate that difference instead.

     A callback ref, not an effect: the wizard only mounts once `ready` flips,
     which is after this hook's first run, so an effect keyed on `step` would
     measure a ref that is still null and never run again. */
  const [stepsHeight, setStepsHeight] = useState<number>();
  const stepsObserver = useRef<ResizeObserver>();
  const measureSteps = useCallback((node: HTMLDivElement | null) => {
    stepsObserver.current?.disconnect();
    if (!node) return;
    setStepsHeight(node.offsetHeight);
    if (typeof ResizeObserver === "undefined") return;
    stepsObserver.current = new ResizeObserver(() =>
      setStepsHeight(node.offsetHeight),
    );
    stepsObserver.current.observe(node);
  }, []);
  useEffect(() => () => stepsObserver.current?.disconnect(), []);

  const goStep = useCallback(
    (next: number) => {
      setDir((previous) => {
        void previous;
        return next >= step ? 1 : -1;
      });
      setStep(next);
    },
    [step],
  );

  /** "Xác minh" moves on to the relationship step of the same wizard. */
  function startVerify() {
    if (!recipient) return;
    setError('');
    goStep(STEP_RELATION);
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

  function questionContext() {
    return `Chuẩn bị chuyển ${formatVnd(amountNum)} VND. Mục đích: ${note.trim() || "Người gửi chưa mô tả"}. Quan hệ: ${relationMeta?.label || "Chưa chọn"}.${recipient?.firstTime ? " Đây là lần đầu chuyển cho người nhận." : ""}`;
  }

  const FALLBACK_QUESTIONS = [
    'Anh/chị có thể gọi video để xác nhận danh tính không?',
    'Tài khoản nhận tiền đứng tên ai, có trùng tên anh/chị không?',
    'Chúng ta có thể xác nhận lại qua kênh liên lạc đã biết từ trước không?',
  ];

  /** Relationship chosen — fetch questions aimed at that relationship. */
  async function loadQuestions(keepSelection = false, nextVariant = 0) {
    /* "Đổi gợi ý" should keep what the sender wrote themselves, but move the
       selection on if all they had done was pick one of the old suggestions —
       otherwise the field shows a question that is no longer in the list and
       nothing looks selected. */
    const shown = suggestions;
    const typedTheirOwn = (previous: string) =>
      !!previous.trim() && !shown.some((sug) => sug.trim() === previous.trim());
    setVariant(nextVariant);
    setBusy(true);
    setError("");
    setRecipientAvailable(false);
    try {
      const [q, delivery] = await Promise.all([apiPost<{
        questions: string[];
        note?: string;
        provider_status?: string;
      }>("/sessions/questions", {
        purpose: questionContext(),
        variant: nextVariant,
        ...(relation ? { relation } : {}),
      }), recipient?.email
        ? apiPost<{ available: boolean }>("/sessions/recipient", { email: recipient.email }).catch(() => ({ available: false }))
        : Promise.resolve({ available: false })]);
      setRecipientAvailable(delivery.available);
      const list = Array.from(
        new Set([
          ...(preferredQuestion ? [preferredQuestion] : []),
          ...(q.questions || []),
        ]),
      ).slice(0, 3);
      setSuggestions(list.length ? list : FALLBACK_QUESTIONS);
      setQuestion((previous) =>
        keepSelection && typedTheirOwn(previous)
          ? previous
          : list[0] || FALLBACK_QUESTIONS[0],
      );
      setSuggestedByAI(q.provider_status === "ok");
      setSuggestionNote(q.note || "");
    } catch (e) {
      /* The stored session outlived its token. Drop it and leave the same way
         an anonymous visitor does, instead of carrying on with a wizard whose
         next request will fail too. */
      if (e instanceof ApiError && e.status === 401) {
        clearSession();
        router.replace('/');
        return;
      }
      setSuggestions(FALLBACK_QUESTIONS);
      setQuestion((previous) =>
        keepSelection && typedTheirOwn(previous)
          ? previous
          : preferredQuestion || FALLBACK_QUESTIONS[0],
      );
      setSuggestedByAI(false);
      setSuggestionNote(
        "Chưa kết nối được AI. Bạn có thể dùng câu mẫu, tự nhập hoặc thử gợi ý lại.",
      );
    } finally {
      setBusy(false);
      goStep(STEP_QUESTION);
    }
  }

  /** Create the session with the chosen question and send it to the recipient. */
  async function sendRequest() {
    if (!recipient) return;
    const q = question.trim();
    if (!q) return setError("Hãy chọn hoặc nhập một câu hỏi.");
    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > 1440
    )
      return setError("Thời hạn từ 1 đến 1440 phút.");
    if (amountNum > 100_000_000_000)
      return setError("Số tiền tối đa trong phiên là 100 tỷ đồng.");
    setBusy(true);
    setError("");
    try {
      const created = await apiPost<{ id: string }>("/sessions", {
        recipient_label: recipient.name.slice(0, 120),
        // Sending it to their account means no link to copy and share.
        ...(recipient.email && recipientAvailable ? { recipient_email: recipient.email } : {}),
        amount_vnd: amountNum,
        purpose: buildPurpose().slice(0, 2000),
        duration_minutes: durationMinutes,
        questions: [q],
        two_way: false,
        remember_related: false,
      });
      const published = await apiPost<{ invitation_url?: string }>(`/sessions/${created.id}/publish`, {});
      try {
        if (published.invitation_url) sessionStorage.setItem('antam_invite_' + created.id, published.invitation_url);
        if (!recipientAvailable) sessionStorage.setItem('antam_invite_show_' + created.id, '1');
      } catch { /* invite can be regenerated from the room */ }
      router.push(`/verification/${created.id}`);
    } catch (e: any) {
      setError(e.message || "Không gửi được yêu cầu xác minh.");
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <div className="skeleton mx-auto h-64 w-full max-w-lg" />;

  // ---------------- demo receipt ----------------
  if (sent) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <FullScreenPage focus />
        <div className="panel animate-scale-in p-6 text-center sm:p-8">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-momo-soft text-momo-text">
            <Icon name="check" size={30} strokeWidth={2.2} />
          </span>
          <h1 className="display mt-4 text-xl">Đã ghi nhận trong bản demo</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            Màn hình này chỉ mô phỏng. <span className="font-semibold text-slate-300">Không có đồng nào được chuyển</span>{' '}
            và An Tâm AI không kết nối tới bất kỳ ngân hàng hay ví điện tử nào.
          </p>
          <p className="mt-6 font-display text-[2rem] font-bold tabular-nums text-white">
            {formatVnd(sent.amount)}
            <span className="ml-1 text-xl text-slate-500">đ</span>
          </p>
          <p className="mt-0.5 text-sm text-slate-500">tới {sent.name}</p>
          <button
            className="btn-ghost mt-7 w-full"
            onClick={() => {
              setSent(null);
              cancelTransfer();
            }}
          >
            Thử luồng khác
          </button>
        </div>
      </div>
    );
  }

  /* The wizard is three steps until the user asks to verify; then it is five.
     Growing the bar on demand keeps "Bước 3/3" honest for someone who taps
     "Tin tưởng người này" and never sees the verification steps. */
  const steps = step >= STEP_RELATION ? [...PAY_STEPS, ...VERIFY_STEPS] : PAY_STEPS;

  /* Re-keyed on `step` so React restarts the animation instead of reusing the
     node, and aimed the way the wizard is moving. */
  const stepIn = dir === 1 ? "animate-step" : "animate-step-back";


  const RecipientSummary = () =>
    recipient ? (
      <button
        onClick={() => goStep(0)}
        className="panel flex w-full items-center gap-3 p-3.5 text-left transition-transform duration-150 active:scale-[0.99]"
      >
        <Avatar name={recipient.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-white">{recipient.name}</span>
          <span className="block truncate text-[13px] text-slate-500">
            {recipient.bank} · {recipient.account}
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-momo-text">Đổi</span>
      </button>
    ) : null;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-3.5">
      <FullScreenPage focus />

      <header>
        <div className="flex items-center gap-3">
          {step > 0 && (
            <button
              onClick={() => goStep(step - 1)}
              aria-label="Quay lại bước trước"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink-900 text-slate-300 shadow-card transition-transform duration-150 active:scale-95"
            >
              <Icon name="chevronLeft" size={20} strokeWidth={2} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="display text-[1.6rem] leading-tight">Chuyển tiền</h1>
            <p className="text-sm text-slate-500">
              Bước {step + 1}/{steps.length} · {steps[step]}
            </p>
          </div>
          <span className="chip-momo">Mô phỏng</span>
        </div>
        <div
          className="step-bar mt-3.5 grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
          aria-hidden
        >
          {steps.map((label, i) => (
            <span
              key={label}
              className={`h-1 rounded-full transition-colors duration-300 ${
                i <= step ? 'bg-momo' : 'bg-[rgb(var(--line)/0.1)]'
              }`}
            />
          ))}
        </div>
      </header>

      <div className="steps-box" style={{ height: stepsHeight }}>
      <div ref={measureSteps} className="flex flex-col gap-3.5">

      {/* DEMO notice — spelled out on the first step; the "Mô phỏng" chip in the
          header carries it on every step after, so the confirm screen keeps its
          main action above the fold on a phone. */}
      {step === 0 && (
      <p className="note !py-2.5 text-xs">
        <Icon name="info" size={16} className="mt-0.5 shrink-0 text-momo-text" />
        <span>
          <span className="font-semibold text-slate-200">Màn hình mô phỏng</span> — không phải ứng dụng ngân hàng,
          không có giao dịch thật. Tên người và số tài khoản đều hư cấu.
        </span>
      </p>
      )}

      {/* ---------------- STEP 1 — recipient ---------------- */}
      {step === 0 && (
        <section key={step} className={`panel ${stepIn} p-4 sm:p-5`}>
          <div role="tablist" aria-label="Cách chọn người nhận" className="seg">
            {[
              { k: 'contacts', label: 'Danh bạ' },
              { k: 'manual', label: 'Số tài khoản' },
            ].map((t) => (
              <button
                key={t.k}
                role="tab"
                aria-selected={mode === t.k}
                onClick={() => setMode(t.k as any)}
                className="seg-item"
              >
                {t.label}
              </button>
            ))}
          </div>

          {mode === 'contacts' ? (
            <>
              <p className="mt-4 px-1 text-[13px] font-semibold text-slate-500">Người nhận gần đây</p>
              <ul className="-mx-1.5 mt-1">
                {contacts.map((c) => (
                  <li key={c.id}>
                    <button
                      onClick={() => {
                        setPicked(c.id);
                        goStep(1); // picking someone is the whole step — move on
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-1.5 py-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-ink-850 active:scale-[0.99]"
                    >
                      <Avatar name={c.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-white">{c.name}</span>
                        <span className="block truncate text-[13px] text-slate-500">
                          {c.bank} · {c.account}
                        </span>
                      </span>
                      {c.firstTime ? (
                        <span className="chip-momo shrink-0">Lần đầu</span>
                      ) : (
                        <span className="shrink-0 text-xs text-slate-500" title={c.history}>
                          {c.history.replace('Đã chuyển ', '')}
                        </span>
                      )}
                      <Icon name="chevronRight" size={18} className="shrink-0 text-slate-600" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="mt-4 space-y-3.5">
              <div>
                <label className="label" htmlFor="transfer-bank">Ngân hàng / ví</label>
                <select id="transfer-bank" className="input cursor-pointer" value={mBank} onChange={(e) => setMBank(e.target.value)}>
                  {BANKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="transfer-account">Số tài khoản</label>
                <input
                  id="transfer-account"
                  className="input tabular-nums"
                  inputMode="numeric"
                  placeholder="0123456789"
                  value={mAccount}
                  onChange={(e) => setMAccount(e.target.value.replace(/[^\d\s-]/g, ''))}
                  onKeyDown={(e) => e.key === 'Enter' && mAccount.trim() && goStep(1)}
                />
              </div>
              <div>
                <label className="label" htmlFor="transfer-name">Tên người nhận (nếu biết)</label>
                <input id="transfer-name" className="input" placeholder="Để trống nếu chưa rõ" value={mName} onChange={(e) => setMName(e.target.value)} />
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                Số tài khoản bạn nhập chỉ nằm trong trình duyệt và trong nội dung phiên xác minh. An Tâm AI
                không tra cứu tài khoản ngân hàng thật.
              </p>
              <button className="btn-primary w-full" disabled={!mAccount.trim()} onClick={() => goStep(1)}>
                Tiếp tục
              </button>
            </div>
          )}
        </section>
      )}

      {/* ---------------- STEP 2 — amount ---------------- */}
      {step === 1 && (
        <section key={step} className={`${stepIn} space-y-3`}>
          <RecipientSummary />

          <div className="panel p-4 sm:p-5">
            <label className="label" htmlFor="transfer-amount">Số tiền chuyển</label>
            <div className="relative">
              <input
                id="transfer-amount"
                autoFocus
                className="amount-input w-full border-b-2 border-[rgb(var(--line)/0.1)] bg-transparent pb-2 pr-8 font-display text-[2rem] font-bold tabular-nums text-white outline-none transition-colors duration-150 placeholder:text-slate-700 focus:border-[rgb(var(--momo))]"
                inputMode="numeric"
                placeholder="0"
                value={amountNum ? formatVnd(amountNum) : ''}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && amountNum > 0 && goStep(2)}
              />
              <span className="pointer-events-none absolute bottom-3.5 right-0 text-xl font-semibold text-slate-500">đ</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_AMOUNTS.map((a) => (
                <button
                  key={a}
                  onClick={() => setAmount(String(a))}
                  aria-selected={amountNum === a}
                  className="pill !min-h-[36px] !px-3.5 tabular-nums"
                >
                  {formatVnd(a)}
                </button>
              ))}
            </div>

            <div className="mt-5">
              <label className="label" htmlFor="transfer-note">Lời nhắn</label>
              <input
                id="transfer-note"
                className="input"
                placeholder="Ví dụ: dat coc mua dien thoai"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={120}
                onKeyDown={(e) => e.key === 'Enter' && amountNum > 0 && goStep(2)}
              />
            </div>
          </div>

          <button className="btn-primary w-full" disabled={amountNum <= 0} onClick={() => goStep(2)}>
            Tiếp tục
          </button>
        </section>
      )}

      {/* ---------------- STEP 3 — confirm ---------------- */}
      {step === 2 && recipient && (
        <section key={step} className={`${stepIn} space-y-3`}>
          <div className="panel overflow-hidden">
            <div className="px-5 pb-3.5 pt-4 text-center">
              <p className="text-sm text-slate-500">Số tiền chuyển</p>
              <p className="mt-0.5 font-display text-[2.1rem] font-bold leading-tight tabular-nums text-white">
                {formatVnd(amountNum)}
                <span className="ml-1 text-xl text-slate-500">đ</span>
              </p>
            </div>
            <dl className="divide-y divide-[rgb(var(--line)/0.06)] border-t border-[rgb(var(--line)/0.06)] px-5 text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="shrink-0 text-slate-500">Người nhận</dt>
                <dd className="flex min-w-0 items-center gap-2 text-right font-semibold text-white">
                  <span className="truncate">{recipient.name}</span>
                  {recipient.firstTime && <span className="chip-momo shrink-0">Lần đầu</span>}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Ngân hàng</dt>
                <dd className="text-right text-slate-200">{recipient.bank}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Số tài khoản</dt>
                <dd className="text-right tabular-nums text-slate-200">{recipient.account}</dd>
              </div>
              {note.trim() && (
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-slate-500">Lời nhắn</dt>
                  <dd className="min-w-0 break-words text-right text-slate-200">{note.trim()}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* An Tâm's moment: the reason and the recommendation sit right above
              the button. The reason keeps the caution colour — it is a risk
              signal, not branding. */}
          <div className="flex items-start gap-3 rounded-2xl border border-[rgb(var(--momo-deep)/0.3)] bg-ink-900 p-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-momo-soft text-momo-text">
              <Icon name="shield" size={20} strokeWidth={1.8} />
            </span>
            <div className="min-w-0 text-[13px] leading-relaxed text-slate-500">
              <p className="text-sm font-semibold text-white">An Tâm khuyên xác minh trước</p>
              {warning && (
                <p className="mt-1 flex items-start gap-1.5 font-medium text-[rgb(var(--warn-text))]">
                  <Icon name="alert" size={15} className="mt-[3px] shrink-0" />
                  {warning}
                </p>
              )}
              <p className="mt-0.5">Gửi một câu hỏi để người nhận trả lời, rồi mới quyết định.</p>
            </div>
          </div>

          {/* Three choices. "Xác minh" is the recommended one and carries the
              visual weight; the other two stay plain so neither is hidden nor
              shamed — trusting someone you genuinely know is a valid answer. */}
          <button className="btn-primary w-full" disabled={busy} onClick={startVerify}>
            {busy ? <span className="btn-spinner" /> : <Icon name="shield" size={19} strokeWidth={1.9} />}
            {busy ? 'Đang tạo phiên xác minh' : 'Xác minh người nhận'}
          </button>

          <div className="flex gap-3">
            <button className="btn-ghost" disabled={busy} onClick={cancelTransfer}>
              Hủy
            </button>
            <button className="btn-ghost flex-1" disabled={busy} onClick={() => setConfirmSkip(true)}>
              Tin tưởng người này
            </button>
          </div>

          {error && (
            <p className="note-critical" role="alert">
              <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
        </section>
      )}

      {/* ---- step 4: who is this person to you? ---- */}
      {step === STEP_RELATION && recipient && (
        <section key={step} className={`panel ${stepIn} p-4 sm:p-5`}>
              <h2 className="text-[17px] font-bold text-white">
                Người này là ai với bạn?
              </h2>
              <p className="mt-1 text-sm leading-snug text-slate-500">
                Câu hỏi xác minh sẽ bám theo quan hệ bạn chọn.
              </p>

              <div
                role="radiogroup"
                aria-label="Quan hệ với người nhận"
                className="mt-4 grid grid-cols-2 gap-2"
              >
                {RELATIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={relation === r.id}
                    onClick={() => setRelation(r.id)}
                    className="option"
                  >
                    <span className="radio-dot" aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-white">{r.label}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-slate-500">{r.hint}</span>
                    </span>
                  </button>
                ))}
              </div>

              {relationWarning && (
                <p className="note-caution mt-3 text-[13px]">
                  <Icon name="alert" size={17} className="mt-0.5 shrink-0 text-[rgb(var(--warn-text))]" />
                  {relationWarning}
                </p>
              )}

              <div className="mt-5 flex gap-3">
                <button
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => goStep(2)}
                >
                  Quay lại
                </button>
                <button
                  className="btn-primary flex-1"
                  disabled={!relation || busy}
                  onClick={() => loadQuestions(false, 0)}
                >
                  {busy && <span className="btn-spinner" />}
                  {busy ? "Đang gợi ý…" : "Tiếp tục"}
                </button>
              </div>
          {error && (
            <p className="note-critical mt-3 text-[13px]" role="alert">
              {error}
            </p>
          )}
        </section>
      )}

      {/* ---- step 5: the one question that gets sent ---- */}
      {step === STEP_QUESTION && recipient && (
        <section key={step} className={`panel ${stepIn} p-3.5 sm:p-5`}>
              <h2 className="text-[17px] font-bold leading-snug text-white">
                Hỏi {recipient.name} một câu{" "}
                <span className="font-normal text-slate-500">
                  {relation === "nguoi_la" || relation === "khach_hang"
                    ? "— đối chiếu thỏa thuận qua kênh anh/chị đã biết."
                    : "— điều chỉ hai người biết."}
                </span>
              </h2>

              {/* ---- suggestions: a quiet menu, not three competing cards ---- */}
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="sheet-label inline-flex items-center gap-1.5">
                  <Icon
                    name="sparkle"
                    size={13}
                    className={suggestedByAI ? "text-momo-text" : undefined}
                  />
                  {suggestedByAI ? "AI gợi ý" : "Câu hỏi mẫu"}
                </span>
                <button
                  type="button"
                  className="-mr-1.5 inline-flex min-h-[32px] items-center rounded-lg px-1.5 text-[13px] font-medium text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline disabled:opacity-50"
                  disabled={busy}
                  onClick={() => loadQuestions(true, variant + 1)}
                >
                  {busy ? "Đang gợi ý…" : "Đổi gợi ý"}
                </button>
              </div>

              <div
                role="radiogroup"
                aria-label="Câu hỏi gợi ý"
                className="suggest-group mt-1.5"
              >
                {suggestions.map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={sug.trim() === question.trim()}
                    onClick={() => setQuestion(sug)}
                    className="suggest-row"
                  >
                    <span className="radio-dot-sm" aria-hidden />
                    <span className="min-w-0">{sug}</span>
                  </button>
                ))}
              </div>
              {suggestionNote && (
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500" role="status">
                  {suggestionNote}
                </p>
              )}

              {/* ---- the single source of truth: what actually gets sent ---- */}
              <div className="mt-3 flex items-baseline justify-between">
                <label htmlFor="verification-question" className="sheet-label">
                  Câu sẽ gửi
                </label>
                <span className="text-[11px] tabular-nums text-slate-600">
                  {question.trim().length}/500
                </span>
              </div>
              <div className="relative mt-1.5">
                <textarea
                  id="verification-question"
                  className="input min-h-[64px] py-2.5 pr-[52px] text-sm"
                  rows={2}
                  maxLength={500}
                  placeholder="Chọn một gợi ý, tự nhập, hoặc bấm micro để đọc"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                />
                <span className="absolute right-2 top-2">
                  <VoiceInput
                    size="sm"
                    label="Đọc câu hỏi bằng giọng nói"
                    onError={setError}
                    onText={(t) => setQuestion((q) => (q ? q + " " : "") + t)}
                  />
                </span>
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-slate-500">
                <Icon name="lock" size={13} className="mt-px shrink-0" />
                Không hỏi OTP, mật khẩu, số thẻ. Câu trả lời để anh/chị tự
                đối chiếu, không bảo đảm danh tính.
              </p>

              {/* ---- deadline ---- */}
              <div className="mt-3 flex items-baseline justify-between">
                <span className="sheet-label">Thời hạn trả lời</span>
                <button
                  type="button"
                  className="-mr-1.5 min-h-[28px] rounded-lg px-1.5 text-[11px] font-medium text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
                  aria-pressed={customDuration}
                  onClick={() => setCustomDuration((v) => !v)}
                >
                  {customDuration ? "Dùng mốc sẵn" : "Tùy chỉnh"}
                </button>
              </div>
              {customDuration ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    aria-label="Thời hạn tùy chỉnh (phút)"
                    className="input w-28 !py-2 text-sm"
                    type="number"
                    min={1}
                    max={1440}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  />
                  <span className="text-[13px] text-slate-500">phút (1–1440)</span>
                </div>
              ) : (
                <div role="radiogroup" aria-label="Thời hạn trả lời" className="seg mt-1.5">
                  {DURATION_PRESETS.map((d) => (
                    <button
                      key={d.minutes}
                      type="button"
                      role="radio"
                      aria-checked={durationMinutes === d.minutes}
                      className="seg-item !min-h-[36px] !px-1 !text-[12px]"
                      onClick={() => setDurationMinutes(d.minutes)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              )}

              {/* ---- actions ---- */}
              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="-ml-1.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-1.5 text-[13px] font-semibold text-momo-text disabled:opacity-50"
                  disabled={busy}
                  onClick={askAssistant}
                >
                  <Icon name="sparkle" size={14} />
                  Hỏi trợ lý AI
                </button>
                {/* Direct delivery is what normally happens, so it needs no
                    caption. Only the exception is worth a line. */}
                {!recipientAvailable && (
                  <span className="text-right text-[11px] leading-snug text-slate-600">
                    Sẽ tạo link mời để gửi riêng
                  </span>
                )}
              </div>
              <div className="mt-3 flex gap-3">
                <button
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => goStep(STEP_RELATION)}
                >
                  Quay lại
                </button>
                <button
                  className="btn-primary flex-1"
                  disabled={busy || !question.trim()}
                  onClick={sendRequest}
                >
                  {busy ? <span className="btn-spinner" /> : <Icon name="send" size={17} strokeWidth={1.9} />}
                  {busy ? "Đang gửi…" : recipientAvailable ? 'Gửi câu hỏi' : 'Tạo link mời'}
                </button>
              </div>
          {error && (
            <p className="note-critical mt-3 text-[13px]" role="alert">
              {error}
            </p>
          )}
        </section>
      )}

      </div>
      </div>

      {/* ---------------- skip confirmation ---------------- */}
      {confirmSkip && recipient && (
        <dialog
          ref={skipModal}
          className="sheet sm:max-w-sm"
          aria-labelledby="skip-title"
          onCancel={(e) => {
            e.preventDefault();
            setConfirmSkip(false);
          }}
        >
          <span className="sheet-grip" aria-hidden />
          <span className="grid h-12 w-12 place-items-center rounded-full bg-[rgb(var(--warn)/0.2)] text-[rgb(var(--warn-text))]">
            <Icon name="alert" size={24} strokeWidth={1.8} />
          </span>
          <h2 id="skip-title" className="mt-4 text-lg font-bold text-white">Chuyển mà chưa xác minh?</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Bạn đang chuyển <span className="font-semibold text-slate-200">{formatVnd(amountNum)}đ</span> cho{' '}
            <span className="font-semibold text-slate-200">{recipient.name}</span>
            {recipient.firstTime && ' — người lần đầu nhận tiền từ bạn'}.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            Trong thực tế, tiền đã chuyển đi rất khó lấy lại. Nếu chưa chắc chắn, hãy xác minh trước.
          </p>
          <div className="mt-6 space-y-2.5">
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
        </dialog>
      )}
    </div>
  );
}

/** Colourful initial avatar, like a MoMo contact list. Colour is stable per name. */
const AVATAR_TONES = [
  'bg-[#FDECF5] text-[#A50064]',
  'bg-[#E3F6F0] text-[#007F6F]',
  'bg-[#FFEDE3] text-[#A82E14]',
  'bg-[#ECEEFF] text-[#3B47B5]',
  'bg-[#FEF4CC] text-[#7A5700]',
];

function Avatar({ name }: { name: string }) {
  const tone = AVATAR_TONES[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AVATAR_TONES.length];
  return (
    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-base font-bold ${tone}`}>
      {initials(name)}
    </span>
  );
}
