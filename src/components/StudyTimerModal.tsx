import { useState, type FormEvent } from 'react';
import {
  Bell,
  BellOff,
  Flag,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Watch,
  X,
} from 'lucide-react';

export type StudyTimerMode = 'timer' | 'stopwatch';

export interface StudyTimerModalProps {
  open: boolean;
  onClose: () => void;
  mode: StudyTimerMode;
  onChangeMode: (mode: StudyTimerMode) => void;
  running: boolean;
  finished: boolean;
  displaySeconds: number;
  durationSeconds: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  laps: number[];
  onToggleRun: () => void;
  onReset: () => void;
  onSetMinutes: (minutes: number) => void;
  onAddMinutes: (minutes: number) => void;
  onAddLap: () => void;
  isProg?: boolean;
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

const PRESET_MINUTES = [5, 10, 15, 25, 45, 60];

export function StudyTimerModal({
  open,
  onClose,
  mode,
  onChangeMode,
  running,
  finished,
  displaySeconds,
  durationSeconds,
  soundEnabled,
  onToggleSound,
  laps,
  onToggleRun,
  onReset,
  onSetMinutes,
  onAddMinutes,
  onAddLap,
  isProg = false,
}: StudyTimerModalProps) {
  const [customInput, setCustomInput] = useState('15');

  if (!open) return null;

  const progressPct =
    mode === 'timer' && durationSeconds > 0
      ? Math.max(0, Math.min(100, Math.round((displaySeconds / durationSeconds) * 100)))
      : 0;

  const parsedCustom = Math.max(1, Math.min(600, Math.round(Number(customInput) || 0)));
  const isCustomValid = Number.isFinite(Number(customInput)) && Number(customInput) >= 1 && Number(customInput) <= 600;

  const handleSetCustom = (e: FormEvent) => {
    e.preventDefault();
    if (!isCustomValid) return;
    onSetMinutes(parsedCustom);
  };

  const handleAddCustom = () => {
    if (!isCustomValid) return;
    onAddMinutes(parsedCustom);
  };

  const accentBtn = isProg
    ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
    : 'bg-sky-500 hover:bg-sky-400 text-slate-950';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sekundomer va taymer"
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Timer
              className={`w-4 h-4 shrink-0 ${
                isProg ? 'text-indigo-600 dark:text-indigo-400' : 'text-sky-600 dark:text-sky-400'
              }`}
            />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Sekundomer va Taymer
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Ovozni o‘chirish' : 'Ovozni yoqish'}
              title={soundEnabled ? 'Tugash ovozi yoqilgan' : 'Tugash ovozi o‘chirilgan'}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {soundEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Oynani yopish"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {/* Segmented Mode Selector */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => onChangeMode('timer')}
              className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'timer'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Timer className="w-3.5 h-3.5 shrink-0" />
              <span>Taymer (Minut)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('stopwatch')}
              className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'stopwatch'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Watch className="w-3.5 h-3.5 shrink-0" />
              <span>Sekundomer</span>
            </button>
          </div>

          {/* Clock Display */}
          <div className="py-4 px-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-center space-y-2.5">
            <div
              className={`font-mono tabular-nums text-5xl sm:text-6xl font-bold tracking-tight ${
                finished
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatTimerClock(displaySeconds)}
            </div>

            {mode === 'timer' && (
              <>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden max-w-xs mx-auto">
                  <div
                    className={`h-full transition-all duration-300 ${
                      finished
                        ? 'bg-emerald-500'
                        : isProg
                          ? 'bg-indigo-500'
                          : 'bg-sky-500'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {finished
                    ? 'Belgilangan vaqt tugadi!'
                    : `Jami qo‘yilgan vaqt: ${Math.round(durationSeconds / 60)} daqiqa`}
                </div>
              </>
            )}

            {mode === 'stopwatch' && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {running
                  ? 'Vaqt ketmoqda...'
                  : displaySeconds > 0
                    ? 'To‘xtatilgan · Davom ettirishingiz mumkin'
                    : '00:00 dan boshlab hisoblaydi'}
              </div>
            )}
          </div>

          {/* Primary Play / Pause / Reset / Lap Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleRun}
              className={`flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl transition-colors cursor-pointer ${accentBtn}`}
            >
              {running ? (
                <>
                  <Pause className="w-4 h-4 shrink-0" />
                  <span>To‘xtatish</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 shrink-0" />
                  <span>{displaySeconds > 0 && mode === 'stopwatch' ? 'Davom etish' : 'Boshlash'}</span>
                </>
              )}
            </button>

            {mode === 'stopwatch' && (
              <button
                type="button"
                onClick={onAddLap}
                disabled={displaySeconds === 0}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-xl transition-colors cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5 shrink-0" />
                <span>Belgi</span>
              </button>
            )}

            <button
              type="button"
              onClick={onReset}
              aria-label="Nolga tushirish"
              className="min-h-[46px] min-w-[46px] inline-flex items-center justify-center px-3 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Custom Minutes Controls (Taymer mode) */}
          {mode === 'timer' && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Tez vaqt tanlash
                </span>
                <div className="flex items-center gap-1">
                  {[1, 5, 10].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      onClick={() => onAddMinutes(inc)}
                      className="min-h-[30px] px-2 py-1 text-[11px] font-mono font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/70 rounded-md transition-colors cursor-pointer"
                    >
                      +{inc}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {PRESET_MINUTES.map((m) => {
                  const active = Math.round(durationSeconds / 60) === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setCustomInput(String(m));
                        onSetMinutes(m);
                      }}
                      className={`min-h-[36px] px-2 py-1 text-xs font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? isProg
                            ? 'bg-indigo-50 dark:bg-indigo-950/70 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                            : 'bg-sky-50 dark:bg-sky-950/70 border-sky-400 text-sky-700 dark:text-sky-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      {m} min
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSetCustom} className="flex items-center gap-1.5 pt-1">
                <div className="relative flex-1 min-w-0">
                  <input
                    type="number"
                    min={1}
                    max={600}
                    inputMode="numeric"
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Istalgan minut"
                    aria-label="Istalgan minut soni"
                    className="w-full min-h-[42px] pl-3 pr-11 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">
                    min
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={!isCustomValid}
                  className="min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-40 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  O‘rnatish
                </button>

                <button
                  type="button"
                  disabled={!isCustomValid}
                  onClick={handleAddCustom}
                  title="Joriy vaqtga qo‘shish"
                  className="min-h-[42px] inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Qo‘shish</span>
                </button>
              </form>
            </div>
          )}

          {/* Stopwatch Laps */}
          {mode === 'stopwatch' && laps.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 max-h-36 overflow-y-auto space-y-1">
              <div className="text-[11px] font-medium text-slate-400 mb-1">
                Belgilangan vaqtlar
              </div>
              {laps.map((lapSec, idx) => {
                const num = laps.length - idx;
                const prev = laps[idx + 1] ?? 0;
                const delta = Math.max(0, lapSec - prev);
                return (
                  <div
                    key={`${num}-${lapSec}`}
                    className="flex items-center justify-between text-xs font-mono tabular-nums py-1 px-2 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    <span className="text-slate-400">#{String(num).padStart(2, '0')}</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      +{formatTimerClock(delta)}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatTimerClock(lapSec)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
