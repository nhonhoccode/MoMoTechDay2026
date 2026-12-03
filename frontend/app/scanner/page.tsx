'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Icon, { type IconName } from '@/components/Icon';
import ResultView from '@/components/ResultView';
import ScanProgress from '@/components/ScanProgress';
import { apiPost, apiUpload } from '@/lib/api';

type Tab = 'message' | 'url' | 'phone' | 'image' | 'qr' | 'document';

const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'message', label: 'Tin nhắn', icon: 'message' },
  { key: 'url', label: 'Đường dẫn', icon: 'link' },
  { key: 'phone', label: 'Số điện thoại', icon: 'phone' },
  { key: 'image', label: 'Ảnh chụp', icon: 'image' },
  { key: 'qr', label: 'QR', icon: 'qr' },
  { key: 'document', label: 'Tài liệu', icon: 'document' },
];

const SAMPLES: Record<Tab, { label: string; value: string }[]> = {
  message: [
    {
      label: 'Giả mạo ngân hàng',
      value:
        'TB: Tai khoan Vietcombank cua Quy khach se bi khoa trong 24h do chua cap nhat sinh trac hoc. Vui long dang nhap tai http://vcb-capnhat-sinhtrac.top/login de xac thuc ngay.',
    },
    {
      label: 'Việc nhẹ lương cao',
      value:
        'Tuyen gap cong tac vien chot don Shopee, lam tai nha, thu nhap 700k/ngay. Dat coc don dau tien 300k se duoc hoan ngay. Ket ban Zalo 0900000222 de nhan nhiem vu.',
    },
    {
      label: 'Tin nhắn thật',
      value:
        'Vietcombank: TK 0071000xxxxx +2,500,000VND luc 09:12 01/12. So du 8,420,000VND. Noi dung: LUONG THANG 11.',
    },
  ],
  url: [
    { label: 'Tên miền giả mạo', value: 'http://vcb-capnhat-sinhtrac.top/login' },
    { label: 'Tên miền chính thức', value: 'https://www.vietcombank.com.vn' },
  ],
  phone: [
    { label: 'Số đã bị báo cáo', value: '0900000111' },
    { label: 'Số chưa có báo cáo', value: '0912345678' },
  ],
  image: [], qr: [], document: [],
};

const PLACEHOLDER: Record<Tab, string> = {
  message: 'Dán nội dung tin nhắn, email hoặc bài đăng…',
  url: 'https://ten-mien-can-kiem-tra.com',
  phone: '0901234567',
  image: '', qr: '', document: '',
};

export default function ScannerPage() {
  const router = useRouter();
  const recognitionRef = useRef<any>(null);
  const [voiceAvailable,setVoiceAvailable]=useState(false);
  const [listening,setListening]=useState(false);
  useEffect(()=>{setVoiceAvailable(!!((window as any).SpeechRecognition||(window as any).webkitSpeechRecognition));return()=>recognitionRef.current?.abort();},[]);
  const [tab, setTab] = useState<Tab>('message');
  // Deep link from the home service grid: /scanner?tab=url opens that tab.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (wanted && TABS.some((t) => t.key === wanted)) setTab(wanted as Tab);
  }, []);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('antam_scanner_draft');
      if (!raw) return;
      sessionStorage.removeItem('antam_scanner_draft');
      const draft = JSON.parse(raw);
      if (['message', 'url', 'phone'].includes(draft?.tab)) setTab(draft.tab);
      if (typeof draft?.text === 'string') setText(draft.text.slice(0, 4000));
    } catch {
      /* scanner stays usable if a local draft is malformed */
    }
  }, []);

  function reset(next?: Tab) {
    if (next) setTab(next);
    setResult(null);
    setError('');
    setText('');
    setFile(null);
    if(preview)URL.revokeObjectURL(preview);
    setPreview(null);
    recognitionRef.current?.abort();
  }

  function acceptFile(f: File | null) {
    if(preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  }

  async function run() {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      let data: any;
      if (tab === 'message') data = await apiPost('/scan/message', { content: text, deep_url_check: false });
      else if (tab === 'url') data = await apiPost('/scan/url', { url: text, deep: false });
      else if (tab === 'phone') data = await apiPost('/scan/phone', { phone: text });
      else {
        if (!file) throw new Error('Hãy chọn một ảnh.');
        data = await apiUpload(`/scan/${tab}`, file);
      }
      setResult(data);
    } catch (e: any) {
      setError(e.message || 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  }

  const upload = ['image','qr','document'].includes(tab);
  const canRun = upload ? !!file : text.trim().length > 0;
  function dictate(){
    if(listening){recognitionRef.current?.stop();return;}
    const Speech=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!Speech)return;
    const recognition=new Speech();recognitionRef.current=recognition;recognition.lang='vi-VN';recognition.continuous=false;
    recognition.onresult=(e:any)=>setText(previous=>previous+' '+e.results[0][0].transcript);
    recognition.onerror=()=>{setError('Không nhận được giọng nói. Anh/chị có thể gõ nội dung.');setListening(false);};
    recognition.onend=()=>setListening(false);
    setListening(true);recognition.start();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="animate-fade-up">
        <h1 className="display text-[1.75rem] sm:text-4xl">Kiểm tra lừa đảo</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Dán tin nhắn, đường link, số điện thoại hoặc tải ảnh lên. Không cần đăng nhập.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Loại nội dung"
        className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => reset(t.key)}
            className="pill"
          >
            <Icon name={t.icon} size={17} />
            {t.label}
          </button>
        ))}
      </div>

      <div className="panel p-4 sm:p-6">
        {tab === 'message' && (
          <textarea
            className="input min-h-[150px]"
            placeholder={PLACEHOLDER.message}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}

        {(tab === 'url' || tab === 'phone') && (
          <input
            className="input"
            placeholder={PLACEHOLDER[tab]}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && canRun && !loading && run()}
          />
        )}

        {upload && (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              acceptFile(e.dataTransfer.files?.[0] || null);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center transition-colors duration-150 ${
              dragging
                ? 'border-[rgb(var(--momo-deep))] bg-momo-soft'
                : 'border-[rgb(var(--line)/0.12)] bg-ink-850 hover:border-[rgb(var(--momo-deep)/0.6)]'
            }`}
          >
            <input
              type="file"
              accept={tab==='document'?'application/pdf,text/plain':'image/png,image/jpeg,image/webp'}
              className="hidden"
              onChange={(e) => acceptFile(e.target.files?.[0] || null)}
            />
            {preview ? (
              <>
                <img src={preview} alt="Xem trước" className="max-h-48 rounded-xl object-contain" />
                <span className="mt-1 text-2xs text-slate-500">{file?.name} - bấm để đổi ảnh</span>
              </>
            ) : (
              <>
                <span className="tile-icon mb-1">
                  <Icon name="upload" size={22} />
                </span>
                <span className="text-sm font-medium text-slate-300">Kéo tệp vào đây hoặc bấm để chọn</span>
                <span className="text-2xs text-slate-500">
                  {tab === 'document' ? 'PDF · TXT, tối đa 10 trang' : 'PNG · JPEG · WebP'} · tối đa 5MB
                </span>
              </>
            )}
          </label>
        )}

        {file && !preview && (
          <p className="mt-3 text-sm text-slate-400">Đã chọn: {file.name}</p>
        )}

        {tab === 'message' && voiceAvailable && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              className={`pill !min-h-[36px] !px-3 !text-[13px] ${listening ? 'animate-blink' : ''}`}
              aria-pressed={listening}
              onClick={dictate}
            >
              <Icon name="mic" size={16} />
              {listening ? 'Dừng' : 'Nhập bằng giọng nói'}
            </button>
            <p className="text-xs text-slate-500">Giọng nói có thể được trình duyệt gửi đi để nhận dạng.</p>
          </div>
        )}
        {!!SAMPLES[tab].length && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Thử nhanh:</span>
            {SAMPLES[tab].map((s) => (
              <button
                key={s.label}
                onClick={() => setText(s.value)}
                className="chip-momo transition-transform duration-150 active:scale-95"
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {tab === 'url' && (
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            Chỉ đối chiếu dữ liệu và cấu trúc tên miền. Đường dẫn đáng ngờ không tự được truy cập.
          </p>
        )}
        {tab === 'phone' && (
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            Kết quả dựa trên báo cáo cộng đồng. Số gọi đến có thể bị giả mạo.
          </p>
        )}

        <div className="mt-5 flex items-center gap-3">
          <button className="btn-primary flex-1 sm:flex-none sm:px-10" disabled={!canRun || loading} onClick={run}>
            {loading && <span className="btn-spinner" />}
            {loading ? 'Đang phân tích' : 'Phân tích'}
          </button>
          {(result || text || file) && !loading && (
            <button className="btn-ghost" onClick={() => reset()}>
              Xóa
            </button>
          )}
        </div>

        {error && (
          <div className="note-critical mt-4" role="alert">
            <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {loading && <ScanProgress />}
      {result && (
        <>
          <ResultView result={result} />
          <button
            className="btn-ghost"
            onClick={() => {
              try {
                const risk = result.risk_level_vi || result.risk_level || "chưa đủ dữ liệu";
                const score = result.risk_score != null && Number.isFinite(Number(result.risk_score))
                  ? `, chỉ số cảnh báo ${result.risk_score}/100`
                  : "";
                const indicators = Array.isArray(result.explanation?.indicators)
                  ? result.explanation.indicators
                      .slice(0, 3)
                      .map((item: any) => [item.title, item.why || item.quote].filter(Boolean).join(": ").slice(0, 250))
                      .filter(Boolean)
                  : [];
                const ruleSignals = Array.isArray(result.rule_signals)
                  ? result.rule_signals
                      .slice(0, 3)
                      .map((item: any) => [item.label || item.code, item.explanation].filter(Boolean).join(": ").slice(0, 250))
                      .filter(Boolean)
                  : [];
                const evidence = indicators.length ? indicators : ruleSignals;
                const original = (text || result.input_preview || "Nội dung tải lên").slice(0, 1300);
                const summary = String(
                  result.explanation?.summary || result.verdict_statement || "",
                ).slice(0, 500);
                sessionStorage.setItem(
                  "antam_assistant_draft",
                  [
                    `Tôi vừa quét tình huống này: ${original}`,
                    `Kết quả quét: mức cảnh báo ${risk}${score}. ${summary}`,
                    evidence.length ? `Dấu hiệu ghi nhận: ${evidence.join("; ")}` : "",
                    "Hãy giải thích kết quả và gợi ý cách xác minh qua một kênh độc lập.",
                  ]
                    .filter(Boolean)
                    .join("\n")
                    .slice(0, 3000),
                );
              } catch {
                /* navigation still works */
              }
              router.push("/assistant");
            }}
          >
            Hỏi trợ lý AI về tình huống này
          </button>
        </>
      )}
    </div>
  );
}
