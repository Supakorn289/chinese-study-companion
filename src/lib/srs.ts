import type { LessonPayload, MainWord, WordProgress } from '../types';

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

const GOOD_INTERVAL_DAYS = [1, 3, 7, 14, 30, 60];
const EASY_INTERVAL_DAYS = [3, 7, 14, 30, 60, 120];

export function getNextIntervalLabel(
  existing: WordProgress | undefined,
  rating: SrsRating
): string {
  const level = existing?.srs_level ?? 0;
  if (rating === 'again') return 'วันนี้';
  if (rating === 'hard') return '1 วัน';
  if (rating === 'good') {
    const days = GOOD_INTERVAL_DAYS[Math.min(level, GOOD_INTERVAL_DAYS.length - 1)];
    return `${days} วัน`;
  }
  const days = EASY_INTERVAL_DAYS[Math.min(level, EASY_INTERVAL_DAYS.length - 1)];
  return `${days} วัน`;
}

export function computeNextWordProgress(
  hanzi: string,
  existing: WordProgress | undefined,
  rating: SrsRating
): WordProgress {
  const now = new Date();
  const prevLevel = existing?.srs_level ?? 0;
  const prevLapses = existing?.lapses ?? 0;
  const prevReviews = existing?.review_count ?? 0;

  let nextLevel = prevLevel;
  let nextLapses = prevLapses;
  const nextDate = new Date(now.getTime());

  if (rating === 'again') {
    nextLevel = 0;
    nextLapses += 1;
    // ให้กลับมาทบทวนซ้ำได้ทันทีภายในคาบเรียน
    nextDate.setMinutes(nextDate.getMinutes() - 1);
  } else if (rating === 'hard') {
    nextLevel = Math.max(1, prevLevel);
    nextDate.setDate(nextDate.getDate() + 1);
  } else if (rating === 'good') {
    const days = GOOD_INTERVAL_DAYS[Math.min(prevLevel, GOOD_INTERVAL_DAYS.length - 1)];
    nextLevel = prevLevel + 1;
    nextDate.setDate(nextDate.getDate() + days);
  } else {
    const days = EASY_INTERVAL_DAYS[Math.min(prevLevel, EASY_INTERVAL_DAYS.length - 1)];
    nextLevel = prevLevel + 2;
    nextDate.setDate(nextDate.getDate() + days);
  }

  return {
    hanzi,
    personal_note: existing?.personal_note ?? '',
    srs_level: nextLevel,
    next_review_at: nextDate.toISOString(),
    lapses: nextLapses,
    review_count: prevReviews + 1,
    last_reviewed_at: now.toISOString(),
    updated_at: now.toISOString(),
  };
}

export interface StudyWordEntry {
  word: MainWord;
  lessonId: string;
  progress?: WordProgress;
}

export function collectAllMainWords(
  lessons: LessonPayload[],
  progressMap: Record<string, WordProgress>
): StudyWordEntry[] {
  const seen = new Set<string>();
  const list: StudyWordEntry[] = [];

  for (const lesson of lessons) {
    for (const word of lesson.main_words ?? []) {
      if (!word?.hanzi || seen.has(word.hanzi)) continue;
      seen.add(word.hanzi);
      list.push({
        word,
        lessonId: lesson.lesson_id,
        progress: progressMap[word.hanzi],
      });
    }
  }
  return list;
}

export function getDueWords(
  allWords: StudyWordEntry[],
  nowMs = Date.now()
): StudyWordEntry[] {
  return allWords
    .filter((entry) => {
      if (!entry.progress || entry.progress.review_count === 0) return true;
      const dueTime = Date.parse(entry.progress.next_review_at);
      return Number.isNaN(dueTime) || dueTime <= nowMs;
    })
    .sort((a, b) => {
      const aLapses = a.progress?.lapses ?? 0;
      const bLapses = b.progress?.lapses ?? 0;
      if (bLapses !== aLapses) return bLapses - aLapses;
      const aDue = a.progress?.next_review_at ?? '';
      const bDue = b.progress?.next_review_at ?? '';
      return aDue.localeCompare(bDue);
    });
}

export function getWeakWords(allWords: StudyWordEntry[]): StudyWordEntry[] {
  return allWords
    .filter((entry) => {
      const p = entry.progress;
      if (!p) return false;
      return p.lapses > 0 || (p.review_count > 0 && p.srs_level <= 1);
    })
    .sort((a, b) => {
      const lapseDiff = (b.progress?.lapses ?? 0) - (a.progress?.lapses ?? 0);
      if (lapseDiff !== 0) return lapseDiff;
      return (a.progress?.srs_level ?? 0) - (b.progress?.srs_level ?? 0);
    });
}

export function formatWeakWordsForChat(weakWords: StudyWordEntry[]): string {
  if (weakWords.length === 0) {
    return '[WEAK_WORDS] สัปดาห์นี้ยังไม่มีคำที่กดลืมในระบบ SRS — ช่วยออกข้อสอบวันศุกร์ (weekly_quiz) ครอบคลุมคำศัพท์ประจำสัปดาห์นี้ให้เลยครับ';
  }

  const items = weakWords.slice(0, 15).map((item) => {
    const lapses = item.progress?.lapses ?? 0;
    const lv = item.progress?.srs_level ?? 0;
    return `${item.word.hanzi} (${item.word.meaning} - ลืม ${lapses} ครั้ง, Lv.${lv})`;
  });

  return `[WEAK_WORDS] คำที่ยังจำไม่แม่นจากระบบ SRS บนเว็บ:\n- ${items.join('\n- ')}\n\nช่วยนำคำเหล่านี้ไปเน้นในข้อสอบวันศุกร์ (JSON type: "weekly_quiz") ให้หน่อยครับ`;
}
