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
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);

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
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="animate-fade-up">
        <h1 className="display text-3xl sm:text-4xl">Kiểm tra</h1>
        <p className="mt-2 text-sm text-slate-500">Không cần đăng nhập.</p>
      </header>

      <div className="animate-fade-up delay-100 flex flex-wrap gap-4 border-b border-[rgb(var(--line)/0.1)]">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => reset(t.key)}
            className={`relative -mb-px flex items-center gap-2 pb-3 text-sm transition-colors ${
              tab === t.key ? 'text-white' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Icon name={t.icon} size={16} />
            {t.label}
            {tab === t.key && <span className="absolute bottom-0 left-0 h-[2px] w-full bg-momo" />}
          </button>
        ))}
      </div>

      <div className="animate-fade-up delay-150">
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
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-10 text-center transition-colors ${
              dragging
                ? 'border-[rgb(var(--banana-deep))] bg-banana-soft'
                : 'border-[rgb(var(--line)/0.18)] hover:border-[rgb(var(--line)/0.35)]'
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
                <Icon name="upload" size={22} className="text-slate-500" />
                <span className="text-sm text-slate-400">Kéo tệp vào đây hoặc bấm để chọn</span>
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
          <div className="mt-4">
            <button className="btn-ghost !px-3.5 !py-2 !text-xs" onClick={dictate}>
              <Icon name="mic" size={15} />
              {listening ? 'Dừng' : 'Nhập bằng giọng nói'}
            </button>
            <p className="mt-2 text-2xs text-slate-500">
              Giọng nói có thể được trình duyệt gửi đi để nhận dạng.
            </p>
          </div>
        )}
        {!!SAMPLES[tab].length && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-2xs text-slate-500">Thử nhanh</span>
            {SAMPLES[tab].map((s) => (
              <button
                key={s.label}
                onClick={() => setText(s.value)}
                className="chip-neutral transition-opacity hover:opacity-70"
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        <div className="mt-5 flex items-center gap-3">
          <button className="btn-primary" disabled={!canRun || loading} onClick={run}>
            {loading && <span className="btn-spinner" />}
            {loading ? 'Đang phân tích' : 'Phân tích'}
          </button>
          {(result || text || file) && !loading && (
            <button className="text-sm text-slate-500 transition-colors hover:text-white" onClick={() => reset()}>
              Xóa
            </button>
          )}
        </div>

        {tab === 'url' && (
          <p className="mt-4 text-2xs leading-relaxed text-slate-500">
            Chỉ đối chiếu dữ liệu và cấu trúc tên miền. Đường dẫn đáng ngờ không tự được truy cập.
          </p>
        )}
        {tab === 'phone' && (
          <p className="mt-4 text-2xs leading-relaxed text-slate-500">
            Kết quả dựa trên báo cáo cộng đồng. Số gọi đến có thể bị giả mạo.
          </p>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-[rgb(var(--critical)/0.1)] p-4 text-sm text-critical-400">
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
                sessionStorage.setItem(
                  "antam_assistant_draft",
                  `Tôi vừa kiểm tra tình huống sau: ${text.slice(0, 1800) || result.input_preview || "Nội dung tải lên"}. Kết quả: ${String(result.explanation?.summary || "").slice(0, 700)}. Tôi nên đối chiếu thêm điều gì?`,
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
