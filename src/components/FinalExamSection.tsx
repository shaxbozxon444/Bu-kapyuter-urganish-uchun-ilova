import { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronRight,
  Code2,
  Infinity as InfinityIcon,
  Layers,
  Monitor,
  RotateCcw,
  User,
  XCircle,
} from 'lucide-react';
import type { CertificateRecord, ExamQuestion, LessonCategory } from '../data/curriculum';
import { CertificateBuilderModal } from './CertificateBuilderModal';
import { ConfettiCanvas } from './ConfettiCanvas';

export type ExamScope = LessonCategory | 'all';

export interface ExamAttemptRecord {
  id: string;
  studentName: string;
  examScope: ExamScope;
  score: number;
  total: number;
  passed: boolean;
  literacyScore: number;
  literacyTotal: number;
  programmingScore: number;
  programmingTotal: number;
  tier: 'perfect' | 'great' | 'average' | 'retry';
  tierLabel: string;
  completedAt: string;
}

interface FinalExamSectionProps {
  questions: ExamQuestion[];
  activeTrack: LessonCategory;
  examAttempts: Record<ExamScope, number>;
  examLockedUntil: Record<ExamScope, number>;
  examResults?: ExamAttemptRecord[];
  issuedCertificates?: CertificateRecord[];
  defaultStudentName?: string;
  readinessSummary?: {
    lessonsDone: number;
    lessonsTotal: number;
    videosDone: number;
    videosTotal: number;
    challengesDone: number;
    challengesTotal: number;
  };
  maxAttempts?: number;
  onConsumeAttempt: (scope: ExamScope) => void;
  onLockExam24h: (scope: ExamScope) => void;
  onRecordResult: (record: ExamAttemptRecord) => void;
  onCreateCertificate?: (cert: CertificateRecord) => Promise<void> | void;
  onBackToLessons: () => void;
  onGoToChallenges?: () => void;
  onGoToCertificates?: () => void;
  onOpenAdmin?: () => void;
}

interface AnswerRecord {
  questionId: number;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
}

export function FinalExamSection({
  questions,
  activeTrack,
  examAttempts,
  examLockedUntil,
  examResults = [],
  issuedCertificates = [],
  defaultStudentName = '',
  readinessSummary,
  maxAttempts = 3,
  onConsumeAttempt,
  onLockExam24h,
  onRecordResult,
  onCreateCertificate,
  onBackToLessons,
  onGoToChallenges,
  onGoToCertificates,
  onOpenAdmin,
}: FinalExamSectionProps) {
  const [examScope, setExamScope] = useState<ExamScope>(activeTrack);
  const [phase, setPhase] = useState<'intro' | 'active' | 'result'>('intro');
  const [studentName, setStudentName] = useState(defaultStudentName);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [showReview, setShowReview] = useState(false);
  const [lastAttemptRecord, setLastAttemptRecord] = useState<ExamAttemptRecord | null>(null);
  const [certBuilderOpen, setCertBuilderOpen] = useState(false);
  const [autoGenerateCert, setAutoGenerateCert] = useState(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (phase === 'intro') {
      setExamScope(activeTrack);
    }
  }, [activeTrack, phase]);

  const clearTimer = () => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  useEffect(() => {
    if (phase !== 'active') return;
    const el = sectionRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [phase, currentIndex]);

  const QUESTION_STAGE_SLOTS = [
    { stage: 'justify-start pt-1 sm:pt-2', card: 'w-[94%] sm:w-full max-w-2xl mr-auto ml-0' },
    { stage: 'justify-center', card: 'w-full max-w-2xl mx-auto' },
    { stage: 'justify-end pb-2 sm:pb-4', card: 'w-[94%] sm:w-full max-w-2xl ml-auto mr-0' },
    { stage: 'justify-start pt-12 sm:pt-16 md:pt-20', card: 'w-[94%] sm:w-full max-w-2xl ml-auto mr-0 md:mr-6' },
    { stage: 'justify-end pb-12 sm:pb-16 md:pb-20', card: 'w-[94%] sm:w-full max-w-2xl mr-auto ml-0 md:ml-6' },
    { stage: 'justify-start pt-3 sm:pt-6', card: 'w-full max-w-2xl mx-auto' },
  ] as const;

  const activeSlot = QUESTION_STAGE_SLOTS[currentIndex % QUESTION_STAGE_SLOTS.length];

  const [activeScopeLocked, setActiveScopeLocked] = useState<ExamScope>(activeTrack);
  const currentScope = phase === 'intro' ? examScope : activeScopeLocked;
  const activeQuestions =
    currentScope === 'all' ? questions : questions.filter((q) => q.category === currentScope);

  const totalQuestions = activeQuestions.length;
  const currentQuestion = activeQuestions[currentIndex] ?? activeQuestions[0];

  const litCount = questions.filter((q) => q.category === 'literacy').length;
  const progCount = questions.filter((q) => q.category === 'programming').length;

  const getEvaluation = (points: number, total: number) => {
    const isPerfect = total > 0 && points === total;

    if (isPerfect) {
      return {
        tier: 'perfect' as const,
        message: `Tabriklaymiz! Siz ${total}/${total} (100%) natija bilan imtihondan O‘TDINGIZ!`,
        containerClass: 'bg-emerald-50 border-emerald-300 text-emerald-950',
        badgeText: 'A’lo natija · 100%',
        accentText: 'text-emerald-700',
      };
    }

    return {
      tier: 'retry' as const,
      message: `Natija yetarli emas (${points}/${total}). Sertifikat olish uchun barcha ${total} ta savolga (100%) to‘g‘ri javob berish shart!`,
      containerClass: 'bg-rose-50 border-rose-300 text-slate-950',
      badgeText: `O‘tmadi · ${total}/${total} (100%) talab qilinadi`,
      accentText: 'text-rose-700',
    };
  };

  const startExam = (scopeToStart: ExamScope = examScope) => {
    const questionsForStart =
      scopeToStart === 'all' ? questions : questions.filter((q) => q.category === scopeToStart);
    if (questionsForStart.length === 0) return;

    clearTimer();
    onConsumeAttempt(scopeToStart);
    setActiveScopeLocked(scopeToStart);
    setPhase('active');
    setCurrentIndex(0);
    setSelectedOption(null);
    setAnswers([]);
    setShowReview(false);
  };

  const finalizeExam = (finalAnswers: AnswerRecord[]) => {
    const finalScore = finalAnswers.filter((a) => a.isCorrect).length;
    const litTotal = activeQuestions.filter((q) => q.category === 'literacy').length;
    const progTotal = activeQuestions.filter((q) => q.category === 'programming').length;
    const litScore = finalAnswers.filter(
      (a, i) => a.isCorrect && activeQuestions[i]?.category === 'literacy'
    ).length;
    const progScore = finalAnswers.filter(
      (a, i) => a.isCorrect && activeQuestions[i]?.category === 'programming'
    ).length;
    const evalInfo = getEvaluation(finalScore, totalQuestions);
    const passed = evalInfo.tier !== 'retry';

    const record: ExamAttemptRecord = {
      id: `exam-${Date.now()}`,
      studentName: studentName.trim() || defaultStudentName || 'Mehmon o‘quvchi',
      examScope: activeScopeLocked,
      score: finalScore,
      total: totalQuestions,
      passed,
      literacyScore: litScore,
      literacyTotal: litTotal,
      programmingScore: progScore,
      programmingTotal: progTotal,
      tier: evalInfo.tier,
      tierLabel: evalInfo.badgeText,
      completedAt: new Date().toISOString(),
    };

    setLastAttemptRecord(record);
    onRecordResult(record);
    setPhase('result');
    if (passed) {
      setAutoGenerateCert(true);
      setCertBuilderOpen(true);
    } else {
      setAutoGenerateCert(false);
    }
  };

  const advanceQuestion = (latestAnswers?: AnswerRecord[]) => {
    clearTimer();
    const listToUse = latestAnswers ?? answers;
    if (currentIndex + 1 < totalQuestions) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedOption(null);
    } else {
      finalizeExam(listToUse);
    }
  };

  const handleSelectOption = (optionIndex: number) => {
    if (selectedOption !== null || !currentQuestion) return;

    setSelectedOption(optionIndex);
    const isCorrect = optionIndex === currentQuestion.correctIndex;

    const updatedAnswers: AnswerRecord[] = [
      ...answers,
      {
        questionId: currentQuestion.id,
        selectedIndex: optionIndex,
        correctIndex: currentQuestion.correctIndex,
        isCorrect,
      },
    ];
    setAnswers(updatedAnswers);

    clearTimer();
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      advanceQuestion(updatedAnswers);
    }, 1500);
  };

  const score = answers.filter((a) => a.isCorrect).length;
  const literacyTotal = activeQuestions.filter((q) => q.category === 'literacy').length;
  const programmingTotal = activeQuestions.filter((q) => q.category === 'programming').length;
  const literacyScore = answers.filter(
    (a, i) => a.isCorrect && activeQuestions[i]?.category === 'literacy'
  ).length;
  const programmingScore = answers.filter(
    (a, i) => a.isCorrect && activeQuestions[i]?.category === 'programming'
  ).length;

  const evaluation = getEvaluation(score, totalQuestions);
  const passThreshold =
    totalQuestions > 0 ? `${totalQuestions}/${totalQuestions}` : '0/0';
  const isPassed = totalQuestions > 0 && score === totalQuestions;

  const isProgTheme = currentScope === 'programming';

  const renderScopeFooterStatus = (scope: ExamScope) => {
    const usedCount = examAttempts[scope] ?? 0;
    return `Cheksiz · ${usedCount} ta urinilgan`;
  };

  return (
    <section
      ref={sectionRef}
      id="imtihon"
      className={`${
        phase === 'active' ? 'py-4 sm:py-6' : 'py-10 md:py-16'
      } text-white min-h-[calc(100dvh-5.5rem)] flex flex-col ${
        isProgTheme ? 'bg-slate-950' : 'bg-slate-900'
      }`}
    >
      <ConfettiCanvas
        active={phase === 'result' && totalQuestions > 0 && score === totalQuestions}
      />

      <div
        className={`w-full max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 ${
          phase === 'active' ? 'flex-1 flex flex-col' : ''
        }`}
      >
        {phase === 'intro' && (
          <div className="bg-slate-800/70 border border-slate-700 rounded-2xl p-6 sm:p-8 md:p-10 text-center">
            <p
              className={`text-sm font-semibold mb-2 ${
                isProgTheme ? 'text-indigo-400' : 'text-sky-400'
              }`}
            >
              Yakuniy bilim sinovi · Cheksiz imkoniyat
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white text-balance mb-3">
              {examScope === 'literacy'
                ? `Kompyuter savodxonligi imtihoni (${totalQuestions} ta savol)`
                : examScope === 'programming'
                  ? `Dasturlash asoslari imtihoni (${totalQuestions} ta savol)`
                  : `Umumiy katta imtihon (${totalQuestions} ta savol)`}
            </h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed mb-6">
              Savollar murakkablashtirilgan — hisob-kitob, kod tahlili va xavfsizlik ssenariylari
              beriladi. Imtihonni{' '}
              <span className="font-semibold text-white">xohlagancha qayta topshirish mumkin</span>{' '}
              — sertifikat olish uchun{' '}
              <span className="font-semibold text-emerald-300">
                100% ({totalQuestions}/{totalQuestions})
              </span>{' '}
              natija shart.
            </p>

            {/* Dedicated Exam Scope Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto mb-7 text-left">
              <button
                type="button"
                onClick={() => setExamScope('literacy')}
                className={`min-h-[88px] p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                  examScope === 'literacy'
                    ? 'bg-sky-500/20 border-sky-400 text-white'
                    : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-sky-400 mb-1">
                    <Monitor className="w-4 h-4 shrink-0" />
                    <span>1-Yo‘nalish</span>
                  </div>
                  <div className="text-sm font-bold text-white">Savodxonlik</div>
                  <div className="text-xs text-slate-400 font-mono mt-0.5">{litCount} ta savol</div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-700/70 text-[11px] font-mono tabular-nums text-emerald-300">
                  {renderScopeFooterStatus('literacy')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setExamScope('programming')}
                className={`min-h-[88px] p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                  examScope === 'programming'
                    ? 'bg-indigo-500/20 border-indigo-400 text-white'
                    : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-400 mb-1">
                    <Code2 className="w-4 h-4 shrink-0" />
                    <span>2-Yo‘nalish</span>
                  </div>
                  <div className="text-sm font-bold text-white">Dasturlash</div>
                  <div className="text-xs text-slate-400 font-mono mt-0.5">{progCount} ta savol</div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-700/70 text-[11px] font-mono tabular-nums text-emerald-300">
                  {renderScopeFooterStatus('programming')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setExamScope('all')}
                className={`min-h-[88px] p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                  examScope === 'all'
                    ? 'bg-emerald-500/20 border-emerald-400 text-white'
                    : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400 mb-1">
                    <Layers className="w-4 h-4 shrink-0" />
                    <span>Ikkala fan</span>
                  </div>
                  <div className="text-sm font-bold text-white">Umumiy imtihon</div>
                  <div className="text-xs text-slate-400 font-mono mt-0.5">
                    {questions.length} ta savol
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-700/70 text-[11px] font-mono tabular-nums text-emerald-300">
                  {renderScopeFooterStatus('all')}
                </div>
              </button>
            </div>

            {/* Pre-Exam Eligibility & Personal Results Check */}
            {(() => {
              const scopeHistory = examResults.filter((r) => r.examScope === examScope);
              const bestAttempt = scopeHistory.reduce<ExamAttemptRecord | null>((best, curr) => {
                if (!best) return curr;
                const currPct = curr.total > 0 ? curr.score / curr.total : 0;
                const bestPct = best.total > 0 ? best.score / best.total : 0;
                return currPct > bestPct ? curr : best;
              }, null);
              const bestPct =
                bestAttempt && bestAttempt.total > 0
                  ? Math.round((bestAttempt.score / bestAttempt.total) * 100)
                  : 0;

              return (
                <div className="max-w-2xl mx-auto mb-6 p-4 rounded-xl bg-slate-900/70 border border-slate-700 text-left space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Imtihon holati va natija tekshiruvi
                    </span>
                    <span className="text-xs font-semibold text-emerald-400">
                      Imtihonga ruxsat bor (Cheksiz)
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800">
                    <div>
                      <div className="text-[11px] text-slate-400">Savollar</div>
                      <div className="text-base font-bold font-mono tabular-nums text-white">
                        {totalQuestions} ta ({passThreshold})
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Urinish imkoniyati</div>
                      <div className="text-base font-bold font-mono tabular-nums text-emerald-400 inline-flex items-center gap-1">
                        <InfinityIcon className="w-4 h-4" />
                        <span>Cheksiz</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Eng yaxshi natija</div>
                      <div className="text-base font-bold font-mono tabular-nums text-white">
                        {bestAttempt ? `${bestAttempt.score}/${bestAttempt.total} (${bestPct}%)` : 'Yo‘q'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Tayyorgarlik</div>
                      <div className="text-base font-bold font-mono tabular-nums text-white">
                        {readinessSummary
                          ? `${readinessSummary.lessonsDone}/${readinessSummary.lessonsTotal} dars`
                          : `${scopeHistory.length} urinish`}
                      </div>
                    </div>
                  </div>

                  {onGoToCertificates && (
                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400">
                        Kirishdan oldin barcha urinish va sertifikatlaringizni ko‘rishingiz mumkin.
                      </span>
                      <button
                        type="button"
                        onClick={onGoToCertificates}
                        className="font-semibold text-sky-400 hover:text-sky-300 underline cursor-pointer"
                      >
                        Barcha natijalarimni tekshirish
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="max-w-sm mx-auto mb-6 text-left">
              <label
                htmlFor="student-name-input"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Ism va familiyangiz
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="student-name-input"
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Masalan: Jasur Aliyev"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-base sm:text-sm bg-slate-900 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            </div>

            {totalQuestions === 0 ? (
              <p className="text-sm text-amber-300">
                Hozircha bu yo‘nalishda imtihon savollari mavjud emas.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-300">
                  Cheklov yo‘q — xohlagancha urinib ko‘rishingiz mumkin. Sertifikat uchun{' '}
                  <span className="font-semibold text-emerald-300">100%</span> natija kerak.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => startExam(examScope)}
                    className={`w-full sm:w-auto min-h-[48px] px-7 py-3.5 text-sm font-semibold active:scale-[0.99] rounded-xl sm:rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isProgTheme
                        ? 'text-white bg-indigo-500 hover:bg-indigo-400'
                        : 'text-slate-950 bg-sky-400 hover:bg-sky-300'
                    }`}
                  >
                    Imtihonni boshlash ({totalQuestions} ta savol)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {phase === 'active' && currentQuestion && (
          <div
            className={`flex-1 min-h-[calc(100dvh-7.5rem)] flex flex-col transition-all duration-300 ${activeSlot.stage}`}
          >
            <div
              key={currentQuestion.id}
              className={`${activeSlot.card} bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-7 md:p-8 shadow-xl transition-all duration-300`}
            >
              {/* Progress Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {currentQuestion.categoryLabel} · {examAttempts[currentScope] ?? 1}-urinish (Cheksiz)
                </div>
                <div className="text-xs sm:text-sm font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  Savol {currentIndex + 1} / {totalQuestions}
                </div>
              </div>

              <div
                className="w-full h-1.5 sm:h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mb-5"
                role="progressbar"
                aria-valuenow={currentIndex + 1}
                aria-valuemin={1}
                aria-valuemax={totalQuestions}
              >
                <div
                  className={`h-full transition-all duration-300 ${
                    currentQuestion.category === 'programming' ? 'bg-indigo-600' : 'bg-sky-600'
                  }`}
                  style={{ width: `${((currentIndex + 1) / totalQuestions) * 100}%` }}
                />
              </div>

              <h3 className="text-base sm:text-xl font-semibold text-slate-900 dark:text-white leading-snug mb-4 sm:mb-5">
                {currentIndex + 1}. {currentQuestion.question}
              </h3>

              <div className="space-y-2.5">
                {currentQuestion.options.map((optionText, idx) => {
                  const isAnswered = selectedOption !== null;
                  const isSelected = selectedOption === idx;
                  const isCorrectOption = idx === currentQuestion.correctIndex;

                  let stateClasses =
                    'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300';

                  if (isAnswered) {
                    if (isCorrectOption) {
                      stateClasses =
                        'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-950 dark:text-emerald-200 font-medium';
                    } else if (isSelected && !isCorrectOption) {
                      stateClasses =
                        'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-950 dark:text-rose-200 font-medium';
                    } else {
                      stateClasses =
                        'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500';
                    }
                  }

                  return (
                    <button
                      key={`${currentQuestion.id}-${idx}`}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleSelectOption(idx)}
                      className={`w-full min-h-[46px] text-left px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-xl border active:scale-[0.99] transition-all flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${stateClasses}`}
                    >
                      <span className="text-sm sm:text-base">{optionText}</span>

                      {isAnswered && isCorrectOption && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          To‘g‘ri
                        </span>
                      )}

                      {isAnswered && isSelected && !isCorrectOption && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap shrink-0">
                          <XCircle className="w-4 h-4 shrink-0" />
                          Noto‘g‘ri
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedOption !== null && (
                <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm leading-relaxed">
                  <span
                    className={`font-semibold mr-2 ${
                      selectedOption === currentQuestion.correctIndex
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {selectedOption === currentQuestion.correctIndex
                      ? 'To‘g‘ri javob!'
                      : 'Noto‘g‘ri javob.'}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {currentQuestion.explanation}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => advanceQuestion()}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-end sm:self-auto"
                >
                  <span>
                    {currentIndex + 1 === totalQuestions ? 'Natijani ko‘rish' : 'Keyingi savol'}
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
              )}
            </div>
          </div>
        )}

        {phase === 'result' && (
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-10">
            <div className={`rounded-xl border p-6 sm:p-8 ${evaluation.containerClass}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                <div className="inline-flex items-center gap-2 text-sm font-semibold">
                  <Award className={`w-5 h-5 shrink-0 ${evaluation.accentText}`} />
                  <span className={evaluation.accentText}>{evaluation.badgeText}</span>
                </div>
                <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums">
                  {score} / {totalQuestions}
                </div>
              </div>

              <h3 className="text-xl sm:text-2xl font-bold leading-snug mb-2">
                {evaluation.message}
              </h3>
              <p className="text-sm opacity-85">
                Foiz ko‘rsatkichi:{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0}%
                </span>{' '}
                · Urinish:{' '}
                <span className="font-mono font-semibold tabular-nums">
                  Cheksiz ({examAttempts[currentScope] ?? 1} ta urinilgan)
                </span>
              </p>
            </div>

            {isPassed && lastAttemptRecord && (
              <div className="mt-5 p-4 sm:p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      <Bot className="w-4 h-4 shrink-0" />
                      <span>IT yo‘nalishiga mos sertifikat tayyor</span>
                    </div>
                    <p className="text-xs sm:text-sm text-emerald-950 dark:text-emerald-100">
                      Ism va familiyangizni kiriting — IT natijalaringiz bilan darhol rasmiy PNG
                      sertifikat chiqariladi.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoGenerateCert(false);
                        setCertBuilderOpen(true);
                      }}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Award className="w-4 h-4 shrink-0" />
                      <span>
                        {issuedCertificates.some((c) => c.attemptId === lastAttemptRecord.id)
                          ? 'Yangi IT sertifikat chiqarish'
                          : 'Hoziroq IT sertifikat chiqarish'}
                      </span>
                    </button>

                    {onGoToCertificates && (
                      <button
                        type="button"
                        onClick={onGoToCertificates}
                        className="min-h-[44px] px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-xl whitespace-nowrap cursor-pointer"
                      >
                        Sertifikatlarim
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Category Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-6 py-5 border-t border-b border-slate-200 dark:border-slate-800">
              {literacyTotal > 0 && (
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Kompyuter savodxonligi
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {literacyScore} / {literacyTotal} to‘g‘ri
                  </div>
                </div>
              )}
              {programmingTotal > 0 && (
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Dasturlash asoslari
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {programmingScore} / {programmingTotal} to‘g‘ri
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => startExam(activeScopeLocked)}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Qayta urinish (Cheksiz)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPhase('intro')}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Boshqa imtihon tanlash</span>
                </button>

                <button
                  type="button"
                  onClick={onBackToLessons}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>Darslarga qaytish</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowReview((prev) => !prev)}
                className="min-h-[44px] text-sm font-medium text-sky-700 dark:text-sky-400 hover:text-sky-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showReview ? 'Tahlilni yashirish' : 'Javoblarni tahlil qilish'}
              </button>
            </div>

            {showReview && (
              <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                  Barcha savollar tahlili
                </h4>
                <div className="space-y-3">
                  {activeQuestions.map((q, idx) => {
                    const record = answers[idx];
                    const isRight = record?.isCorrect;
                    return (
                      <div
                        key={q.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
                      >
                        <div className="flex items-start justify-between gap-3 mb-1.5">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {idx + 1}. {q.question}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                              isRight
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {isRight ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5" />
                            )}
                            {isRight ? 'To‘g‘ri' : 'Xato'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          To‘g‘ri javob:{' '}
                          <span className="font-medium text-slate-900 dark:text-slate-200">
                            {q.options[q.correctIndex]}
                          </span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {certBuilderOpen && lastAttemptRecord && (
        <CertificateBuilderModal
          attempt={lastAttemptRecord}
          defaultFullName={studentName || defaultStudentName}
          autoGenerateIfNamed={
            autoGenerateCert &&
            !issuedCertificates.some((c) => c.attemptId === lastAttemptRecord.id)
          }
          onCertificateReady={async (cert) => {
            if (onCreateCertificate) {
              await onCreateCertificate(cert);
            }
          }}
          onClose={() => {
            setAutoGenerateCert(false);
            setCertBuilderOpen(false);
          }}
        />
      )}
    </section>
  );
}
