import { useEffect, useState } from 'react';
import {
  Award,
  Bot,
  CheckCircle2,
  Code2,
  Download,
  Lightbulb,
  Monitor,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { CertificateRecord, LessonCategory } from '../data/curriculum';
import {
  isCertificateEditRequest,
  requestAiCertificateAssistant,
} from '../utils/aiCertificateHelper';
import {
  getCertificateTemplateConfig,
  type CertificateTemplateConfig,
} from '../utils/certificateCanvas';
import { ResilientImage } from './ResilientImage';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  previewImageUrl?: string;
  certBadge?: string;
}

interface AiTutorSectionProps {
  activeTrack: LessonCategory;
  onSelectTrack: (track: LessonCategory) => void;
  certificates?: CertificateRecord[];
  onUpdateCertificate?: (certId: string, patch: Partial<CertificateRecord>) => Promise<void> | void;
  onTemplateUpdated?: (tpl: CertificateTemplateConfig) => void;
  initialContextTitle?: string;
  initialContextTopic?: string;
}

const STARTER_PROMPTS: Record<LessonCategory, string[]> = {
  literacy: [
    '3 GB hajmda nechta 512 MB fayl sig‘ishini qanday hisoblayman?',
    'Excelda $A$1 va A1 yozuvining farqini tushuntirib bering',
    'Soxta (fishing) sayt havolasini haqiqiysidan qanday ajrataman?',
    'Fayl nomi oxiri .pdf.exe bo‘lsa nima uchun xavfli?',
  ],
  programming: [
    'O‘zgaruvchilar qiymatini almashtirishda (swap) nima uchun 3-o‘zgaruvchi kerak?',
    'a % b (qoldiq) operatori nima beradi va qayerda ishlatiladi?',
    'for sikli necha marta aylanishini qanday kuzataman?',
    'Massiv ichidan eng katta sonni topish algoritmini qanday boshlayman?',
  ],
};

const CERT_ASSISTANT_PROMPTS: string[] = [
  'Sertifikatdagi keraksiz bezak nuqtalari va taglavhani olib tashla',
  'Sertifikat rangini yashil (emerald) qilib, muhrga PRO IT deb yoz',
  'Sertifikatdagi AI xulosasi qismini chiroyli qilib to‘g‘rila',
  'Sertifikat sarlavhasini «RASMIY IT SERTIFIKAT» deb o‘zgartir',
  'Sertifikat shablonini standart holatga qaytar',
];

export function AiTutorSection({
  activeTrack,
  onSelectTrack,
  certificates = [],
  onUpdateCertificate,
  onTemplateUpdated,
  initialContextTitle,
  initialContextTopic,
}: AiTutorSectionProps) {
  const isProg = activeTrack === 'programming';
  const [assistantMode, setAssistantMode] = useState<'study' | 'certificate'>('study');
  const [certTemplate, setCertTemplate] = useState<CertificateTemplateConfig>(() =>
    getCertificateTemplateConfig()
  );

  useEffect(() => {
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<CertificateTemplateConfig>).detail;
      if (detail) {
        setCertTemplate(detail);
      } else {
        setCertTemplate(getCertificateTemplateConfig());
      }
    };
    window.addEventListener('istudy-cert-template-updated', onUpdated);
    return () => window.removeEventListener('istudy-cert-template-updated', onUpdated);
  }, []);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: initialContextTitle
        ? `Assalomu alaykum! "${initialContextTitle}" mavzusi bo‘yicha fikrlashingizga yordam beraman. Shuningdek, sertifikat dizayni yoki matnini to‘g‘irlash kerak bo‘lsa ham bemalol yozishingiz mumkin.`
        : 'Assalomu alaykum! Men iStudy IT Kurslar AI Yordamchisiman. Dars va masalalarda yo‘naltiruvchi fikr beraman, bundan tashqari «Sertifikatni AI bilan to‘g‘irlash» orqali sertifikat dizayni, ranglari, qismlari va matnlarini ham bemalol to‘g‘rilab beraman!',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const sendMessage = async (textToSend: string, forceCertMode = false) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const useCertAssistant =
      forceCertMode || assistantMode === 'certificate' || isCertificateEditRequest(trimmed);

    setErrorMsg('');
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      if (useCertAssistant) {
        const result = await requestAiCertificateAssistant({
          instruction: trimmed,
          currentTemplate: certTemplate,
          certificates,
          history: nextMessages
            .filter((m) => m.id !== 'welcome')
            .slice(-6)
            .map((m) => ({ role: m.role, text: m.text })),
          onUpdateCertificate,
        });

        setCertTemplate(result.nextTemplate);
        if (result.templateChanged) {
          onTemplateUpdated?.(result.nextTemplate);
        }

        const badgeParts: string[] = [];
        if (result.templateChanged) badgeParts.push('Shablon yangilandi');
        if (result.updatedCertificate) {
          badgeParts.push(`Sertifikat tahrirlandi (${result.updatedCertificate.id})`);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: result.reply,
            previewImageUrl: result.previewImageUrl,
            certBadge: badgeParts.join(' · ') || undefined,
          },
        ]);
        return;
      }

      const res = await fetch('/api/ai-tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          contextTrack: activeTrack,
          contextTitle: initialContextTitle || '',
          contextTopic: initialContextTopic || '',
          history: nextMessages
            .filter((m) => m.id !== 'welcome')
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const rawBody = await res.text();
      let data: { reply?: string; error?: string } = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as { reply?: string; error?: string }) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.reply) {
        setErrorMsg(data.error || 'AI Ustoz javob bera olmadi. Qayta urinib ko‘ring.');
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: data.reply || '',
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Tarmoq xatoligi. Internet yoki serverni tekshirib qayta urining.'
      );
    } finally {
      setLoading(false);
    }
  };

  const isCertMode = assistantMode === 'certificate';

  return (
    <section className="py-10 md:py-14 bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-8rem)]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-widest mb-1.5 ${
                isCertMode
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : isProg
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-sky-700 dark:text-sky-400'
              }`}
            >
              {isCertMode ? 'AI Sertifikat Muharriri' : 'O‘rgatuvchi Sokratik Mentor'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isCertMode
                ? 'AI Yordamchi · Sertifikatni to‘g‘irlash'
                : 'AI Ustoz (Fikr va Sertifikat yordamchisi)'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {isCertMode
                ? 'Sertifikatdagi matn, rang, muhr, keraksiz bo‘limlar va xulosalarni bitta buyruq bilan bemalol to‘g‘rilang.'
                : 'Darslarda yo‘naltiruvchi fikr beradi — sertifikatni to‘g‘irlash haqida yozsangiz, darhol tahrirlab beradi.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setAssistantMode('study')}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  !isCertMode
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                <span>O‘quv ustoz</span>
              </button>
              <button
                type="button"
                onClick={() => setAssistantMode('certificate')}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  isCertMode
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Sertifikatni to‘g‘irlash</span>
              </button>
            </div>

            {!isCertMode && (
              <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => onSelectTrack('literacy')}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    !isProg
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Savodxonlik</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTrack('programming')}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    isProg
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Dasturlash</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Policy / Capability Banner */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch">
          <div className="sm:col-span-4 aspect-[4/3] sm:aspect-auto bg-slate-100 dark:bg-slate-800">
            <ResilientImage
              src="/src/assets/images/ai_mentor_learning_1795425392617.jpg"
              alt="AI Ustoz bilan birga mantiqiy fikrlash va sertifikatlarni sozlash illyustratsiyasi"
              fallbackTitle="AI Ustoz · Yordamchi"
              className="w-full h-full object-cover"
            />
          </div>
          <div
            className={`sm:col-span-8 p-4 sm:p-5 flex flex-col justify-center gap-2 ${
              isCertMode
                ? 'bg-emerald-50/70 dark:bg-emerald-950/20'
                : 'bg-amber-50/70 dark:bg-amber-950/20'
            }`}
          >
            <div
              className={`flex items-center gap-2 text-xs font-bold ${
                isCertMode
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-amber-800 dark:text-amber-300'
              }`}
            >
              {isCertMode ? (
                <Award className="w-4 h-4 shrink-0" />
              ) : (
                <Lightbulb className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isCertMode
                  ? 'AI Sertifikat Muharriri — jonli o‘zgartirish va yuklab olish'
                  : 'Ustoz qoidasi — faqat fikr va yo‘nalish'}
              </span>
            </div>
            <p
              className={`text-xs sm:text-sm leading-relaxed ${
                isCertMode
                  ? 'text-emerald-950 dark:text-emerald-100'
                  : 'text-amber-950 dark:text-amber-100'
              }`}
            >
              {isCertMode
                ? `Hozir ${certificates.length} ta chiqarilgan sertifikat mavjud. AIga oddiy tilda yozing: keraksiz joylarni olib tashlash, rangni o‘zgartirish, muhr/sarlavhani yangilash yoki sertifikatdagi ism va xulosani to‘g‘rilash — hammasini darhol bajaradi.`
                : 'Dars va masalalarda tayyor javob bermaydi — o‘zingiz topishingiz uchun yo‘naltiruvchi fikr beradi. Agar sertifikatni to‘g‘rilash haqida yozsangiz, AI darhol sertifikat shabloni yoki matnini yangilab ko‘rsatadi.'}
            </p>
          </div>
        </div>

        {/* Starter Prompts */}
        <div className="flex flex-wrap gap-2">
          {(isCertMode ? CERT_ASSISTANT_PROMPTS : STARTER_PROMPTS[activeTrack]).map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void sendMessage(prompt, isCertMode)}
              disabled={loading}
              className="text-left text-xs px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-indigo-500 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Chat Container */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Sparkles
                className={`w-4 h-4 ${
                  isCertMode ? 'text-emerald-600 dark:text-emerald-400' : 'text-sky-600 dark:text-sky-400'
                }`}
              />
              <span>{isCertMode ? 'AI Sertifikat muharriri oynasi' : 'Sokratik suhbat oynasi'}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    id: 'welcome',
                    role: 'assistant',
                    text: isCertMode
                      ? 'Sertifikat tahrirlash oynasi tayyor. Qaysi qismni to‘g‘rilaylik?'
                      : 'Suhbat yangilandi. Qaysi mavzu, masala yoki sertifikat bo‘yicha yordam kerak?',
                  },
                ])
              }
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Tozalash</span>
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-4 max-h-[520px] overflow-y-auto">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? isCertMode
                        ? 'bg-emerald-600 text-white'
                        : isProg
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 mb-1">
                      <span className="inline-flex items-center gap-1.5">
                        <Bot className="w-3.5 h-3.5" />
                        <span>{msg.certBadge ? 'AI Sertifikat Muharriri' : 'AI Ustoz fikri'}</span>
                      </span>
                      {msg.certBadge && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md">
                          <CheckCircle2 className="w-3 h-3" />
                          {msg.certBadge}
                        </span>
                      )}
                    </div>
                  )}
                  <div>{msg.text}</div>

                  {msg.previewImageUrl && (
                    <div className="mt-3 space-y-2 pt-2.5 border-t border-slate-200/80 dark:border-slate-700">
                      <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white">
                        <img
                          src={msg.previewImageUrl}
                          alt="Yangilangan IT sertifikat ko‘rinishi"
                          className="w-full h-auto block"
                        />
                      </div>
                      <div className="flex justify-end">
                        <a
                          href={msg.previewImageUrl}
                          download={`iStudy_IT_Sertifikat_AI_${Date.now()}.png`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Sertifikatni yuklab olish (PNG)</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  {isCertMode ? 'AI sertifikatni to‘g‘rilamoqda...' : 'Ustoz fikrlamoqda...'}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isCertMode
                  ? 'Sertifikatni qanday to‘g‘rilay? (Masalan: rangini yashil qil, bezaklarni olib tashla...)'
                  : 'Savolingizni yoki sertifikatni to‘g‘irlash buyrug‘ini yozing...'
              }
              maxLength={1500}
              className="flex-1 min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className={`min-h-[44px] px-4 py-2 text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer ${
                isCertMode
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : isProg
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    : 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400'
              }`}
            >
              {isCertMode ? <Wand2 className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              <span className="hidden sm:inline">{isCertMode ? 'To‘g‘irlash' : 'So‘rash'}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

interface AiHintModalProps {
  open: boolean;
  track: LessonCategory;
  title: string;
  topicPrompt: string;
  onClose: () => void;
}

export function AiHintModal({ open, track, title, topicPrompt, onClose }: AiHintModalProps) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const handleAsk = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setErrorMsg('');
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', text: trimmed };
    const next = [...messages, userMsg];
    setMessages(next);
    setQuestion('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai-tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          contextTrack: track,
          contextTitle: title,
          contextTopic: topicPrompt,
          history: next.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const rawBody = await res.text();
      let data: { reply?: string; error?: string } = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as { reply?: string; error?: string }) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.reply) {
        setErrorMsg(data.error || 'AI Ustoz javob qaytara olmadi.');
        return;
      }
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: data.reply || '' },
      ]);
    } catch {
      setErrorMsg('Serverga ulanib bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI Ustozdan fikr olish"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400">
              <Bot className="w-4 h-4 shrink-0" />
              <span>AI Ustoz · Tayyor javobsiz yordam</span>
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
              {title}
            </h3>
          </div>
          <button
            type="button"
            aria-label="Yopish"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Ustoz sizga to‘g‘ri javobni aytmaydi, faqat fikr va birinchi qadamni ko‘rsatadi:
              </p>
              <button
                type="button"
                onClick={() =>
                  void handleAsk('Shu masalani yechishni nimadan va qanday mantiqdan boshlay?')
                }
                className="w-full text-left text-xs px-3 py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 border border-sky-200 dark:border-sky-900/50 hover:opacity-90 cursor-pointer"
              >
                «Shu masalani yechishni nimadan va qanday mantiqdan boshlay?»
              </button>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 ml-8'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 mr-6'
              }`}
            >
              {m.text}
            </div>
          ))}

          {loading && (
            <div className="text-xs text-slate-500 dark:text-slate-400">Fikr tayyorlanmoqda...</div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAsk(question);
          }}
          className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Savolingizni yozing..."
            maxLength={1000}
            className="flex-1 min-h-[42px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="min-h-[42px] px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 rounded-xl disabled:opacity-50 cursor-pointer"
          >
            Yuborish
          </button>
        </form>
      </div>
    </div>
  );
}
