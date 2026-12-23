import { useState } from 'react';
import { Check, Copy, Eye, RotateCcw, Turtle, Volume2 } from 'lucide-react';
import { speakChinese } from '../lib/audio';
import {
  collectAllMainWords,
  formatWeakWordsForChat,
  getDueWords,
  getNextIntervalLabel,
  getWeakWords,
  type SrsRating,
} from '../lib/srs';
import { PracticeControls } from './PracticeControls';
import type { LessonPayload, UserPreferences, WordProgress } from '../types';

interface SrsViewProps {
  lessons: LessonPayload[];
  wordProgressMap: Record<string, WordProgress>;
  prefs: UserPreferences;
  onRateWord: (hanzi: string, rating: SrsRating) => Promise<void>;
  onCopySuccess: (message: string) => void;
}

export function SrsView({
  lessons,
  wordProgressMap,
  prefs,
  onRateWord,
  onCopySuccess,
}: SrsViewProps) {
  const [practiceAllMode, setPracticeAllMode] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [cursorIndex, setCursorIndex] = useState(0);

  const allWords = collectAllMainWords(lessons, wordProgressMap);
  const dueWords = getDueWords(allWords);
  const weakWords = getWeakWords(allWords);
  const masteredCount = allWords.filter((w) => (w.progress?.srs_level ?? 0) >= 3).length;

  const activeQueue = practiceAllMode ? allWords : dueWords;
  const safeIndex = activeQueue.length > 0 ? cursorIndex % activeQueue.length : 0;
  const currentItem = activeQueue[safeIndex];

  const handleCopyWeakWords = async () => {
    const text = formatWeakWordsForChat(weakWords);
    await navigator.clipboard.writeText(text);
    onCopySuccess('คัดลอกรายการคำที่ลืมบ่อยแล้ว นำไปวางในแชทเพื่อออกข้อสอบได้เลย');
  };

  const handleSelectRating = async (rating: SrsRating) => {
    if (!currentItem) return;
    setRevealed(false);
    await onRateWord(currentItem.word.hanzi, rating);
    if (practiceAllMode) {
      setCursorIndex((prev) => prev + 1);
    }
  };

  if (allWords.length === 0) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-3xl border border-dashed border-zinc-300 bg-white p-10 text-center space-y-2">
        <p className="text-sm font-medium text-zinc-800">ยังไม่มีคำศัพท์สำหรับทบทวน</p>
        <p className="text-xs text-zinc-500">นำเข้าบทเรียนแรกก่อน ระบบจะสร้างคิวแฟลชการ์ดให้อัตโนมัติ</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* แถบสถิติภาพรวม SRS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
          <div className="text-[11px] text-zinc-400">ถึงกำหนดทวนวันนี้</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-900">{dueWords.length}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
          <div className="text-[11px] text-zinc-400">คำศัพท์สะสม</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-900">{allWords.length}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
          <div className="text-[11px] text-zinc-400">จำแม่นแล้ว (Lv.3+)</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-900">{masteredCount}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
          <div className="text-[11px] text-zinc-400">คำที่ต้องเน้นย้ำ</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-900">{weakWords.length}</div>
        </div>
      </div>

      {/* ปุ่มส่งออกคำที่ลืมบ่อยสำหรับวันศุกร์ */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200/80 bg-white px-4 py-3">
        <div className="text-xs text-zinc-600">
          เตรียมสอบวันศุกร์: ส่งรายการคำที่จำไม่แม่นจาก SRS ไปให้แชทออกข้อสอบ
        </div>
        <button
          type="button"
          onClick={() => void handleCopyWeakWords()}
          className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 transition hover:border-zinc-900"
        >
          <Copy strokeWidth={1.5} className="h-3.5 w-3.5" />
          <span>คัดลอกคำที่ลืมบ่อย ({weakWords.length})</span>
        </button>
      </div>

      {/* การ์ดทบทวนคำศัพท์ */}
      {!currentItem ? (
        <div className="rounded-3xl border border-zinc-200/80 bg-white p-10 text-center space-y-4">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-900">
            <Check strokeWidth={1.5} className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-zinc-900">ทบทวนคิวของวันนี้ครบหมดแล้ว</h2>
            <p className="text-xs text-zinc-500">
              ระบบจัดตารางทบทวนรอบถัดไปตามความแม่นยำของแต่ละคำเรียบร้อยแล้ว
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPracticeAllMode(true);
              setCursorIndex(0);
              setRevealed(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:border-zinc-900 hover:text-zinc-900"
          >
            <RotateCcw strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>ฝึกทบทวนล่วงหน้าทั้งหมด ({allWords.length} คำ)</span>
          </button>
        </div>
      ) : (
        <div className="rounded-3xl border border-zinc-200/80 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              {practiceAllMode ? 'โหมดทบทวนล่วงหน้า' : 'คิวทบทวนวันนี้'} · เหลือ {activeQueue.length}{' '}
              คำ
            </span>
            <div className="flex items-center gap-2">
              <span>
                Lv.{currentItem.progress?.srs_level ?? 0} · ลืม {currentItem.progress?.lapses ?? 0}{' '}
                ครั้ง
              </span>
              {practiceAllMode && (
                <button
                  type="button"
                  onClick={() => {
                    setPracticeAllMode(false);
                    setRevealed(false);
                  }}
                  className="underline hover:text-zinc-700"
                >
                  กลับคิวปกติ
                </button>
              )}
            </div>
          </div>

          {/* ด้านหน้าแฟลชการ์ด */}
          <div className="py-4 text-center space-y-4">
            {prefs.blind_listening && !revealed ? (
              <div className="py-4 text-sm text-zinc-500">โหมดฟังล้วน · กดฟังเสียงแล้วนึกความหมาย</div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-4xl sm:text-5xl font-semibold tracking-tight text-zinc-900">
                  {currentItem.word.hanzi}
                </div>
                {revealed && (
                  <div className="flex items-center justify-center gap-2 text-sm text-zinc-500">
                    <span>{currentItem.word.pinyin}</span>
                    {prefs.show_thai_reading && (
                      <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-600">
                        {currentItem.word.thai_reading}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  speakChinese(currentItem.word.hanzi, {
                    rate: prefs.speech_rate,
                    voiceUri: prefs.preferred_voice_uri,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-800 hover:border-zinc-400"
              >
                <Volume2 strokeWidth={1.5} className="h-3.5 w-3.5" />
                <span>ฟังเสียง</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  speakChinese(currentItem.word.hanzi, {
                    rate: 0.65,
                    voiceUri: prefs.preferred_voice_uri,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-600 hover:border-zinc-400"
              >
                <Turtle strokeWidth={1.5} className="h-3.5 w-3.5" />
                <span>ฟังช้า</span>
              </button>
            </div>
          </div>

          {/* ปุ่มเปิดเฉลย หรือ ส่วนเฉลยพร้อมกดให้คะแนน SRS */}
          {!revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-zinc-900 py-3.5 text-xs font-medium text-white transition hover:bg-zinc-800"
            >
              <Eye strokeWidth={1.5} className="h-4 w-4" />
              <span>เปิดดูความหมายและตัวอย่าง</span>
            </button>
          ) : (
            <div className="space-y-5 border-t border-zinc-100 pt-5">
              <div className="text-center space-y-1">
                <div className="text-lg font-medium text-zinc-900">{currentItem.word.meaning}</div>
                {!prefs.show_thai_reading && (
                  <div className="text-xs text-zinc-400">
                    คำอ่านไทย: {currentItem.word.thai_reading}
                  </div>
                )}
              </div>

              {currentItem.progress?.personal_note && (
                <div className="rounded-2xl bg-zinc-50 px-4 py-2.5 text-xs text-zinc-600">
                  <strong className="text-zinc-900">โน้ตของคุณ:</strong>{' '}
                  {currentItem.progress.personal_note}
                </div>
              )}

              {currentItem.word.examples?.[0] && (
                <div className="rounded-2xl border border-zinc-100 bg-zinc-50/60 p-4 space-y-1.5">
                  <div className="text-sm font-medium text-zinc-900">
                    {currentItem.word.examples[0].hanzi}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {currentItem.word.examples[0].pinyin} · {currentItem.word.examples[0].meaning}
                  </div>
                  <PracticeControls
                    targetHanzi={currentItem.word.examples[0].hanzi}
                    speechRate={prefs.speech_rate}
                    voiceUri={prefs.preferred_voice_uri}
                  />
                </div>
              )}

              {/* ปุ่มประเมินความจำ 4 ระดับ */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {(
                  [
                    { key: 'again', label: 'ลืม', tone: 'border-rose-200 text-rose-700 hover:bg-rose-50' },
                    { key: 'hard', label: 'ไม่แม่น', tone: 'border-zinc-200 text-zinc-700 hover:bg-zinc-50' },
                    { key: 'good', label: 'จำได้', tone: 'border-zinc-300 text-zinc-900 hover:bg-zinc-100' },
                    { key: 'easy', label: 'แม่นมาก', tone: 'border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => void handleSelectRating(btn.key)}
                    className={`flex flex-col items-center justify-center rounded-2xl border py-2.5 px-3 transition active:scale-[0.98] ${btn.tone}`}
                  >
                    <span className="text-xs font-semibold">{btn.label}</span>
                    <span className="text-[11px] opacity-75">
                      อีก {getNextIntervalLabel(currentItem.progress, btn.key)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* รายการคำที่ลืมบ่อย */}
      {weakWords.length > 0 && (
        <div className="rounded-3xl border border-zinc-200/80 bg-white p-5 space-y-3">
          <div className="text-xs font-semibold text-zinc-900">รายการคำที่ยังจำไม่แม่น</div>
          <div className="flex flex-wrap gap-2">
            {weakWords.map((item) => (
              <button
                key={item.word.hanzi}
                type="button"
                onClick={() =>
                  speakChinese(item.word.hanzi, {
                    rate: prefs.speech_rate,
                    voiceUri: prefs.preferred_voice_uri,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs text-zinc-700 hover:border-zinc-400"
              >
                <Volume2 strokeWidth={1.5} className="h-3 w-3 text-zinc-400" />
                <span className="font-medium text-zinc-900">{item.word.hanzi}</span>
                <span className="text-zinc-500">{item.word.meaning}</span>
                <span className="text-[11px] text-rose-600">
                  · ลืม {item.progress?.lapses ?? 0}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
