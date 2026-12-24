import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Download,
  Ear,
  Eye,
  LogOut,
  Plus,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { auth, db, googleProvider } from './lib/firebase';
import {
  normalizeLesson,
  normalizeQuiz,
  sanitizeForFirestore,
  validateImportJson,
} from './lib/importer';
import { getChineseVoices, speakChinese } from './lib/audio';
import {
  collectAllMainWords,
  computeNextWordProgress,
  getDueWords,
  getNextIntervalLabel,
  type SrsRating,
} from './lib/srs';
import { PracticeControls } from './components/PracticeControls';
import { SrsView } from './components/SrsView';
import { QuizView } from './components/QuizView';
import type {
  DeepDiveItem,
  FullBackupData,
  LessonPayload,
  TextUnit,
  UserPreferences,
  WeeklyQuizPayload,
  WordProgress,
} from './types';

type ActiveTab = 'learn' | 'srs' | 'quiz';

const DEFAULT_PREFS: UserPreferences = {
  show_thai_reading: false,
  show_pinyin: true,
  show_meaning: true,
  blind_listening: false,
  speech_rate: 1.0,
  preferred_voice_uri: '',
};

function TextDisplay({
  unit,
  prefs,
  large = false,
}: {
  unit: TextUnit;
  prefs: UserPreferences;
  large?: boolean;
}) {
  const [peek, setPeek] = useState(false);
  const hiddenByBlind = prefs.blind_listening && !peek;

  if (hiddenByBlind) {
    return (
      <button
        type="button"
        onClick={() => setPeek(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-zinc-300 px-3 py-1.5 text-xs text-zinc-500 transition hover:border-zinc-500 hover:text-zinc-800"
      >
        <Eye strokeWidth={1.5} className="h-3.5 w-3.5" />
        <span>แตะเพื่อดูข้อความ</span>
      </button>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span
          className={
            large
              ? 'text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900'
              : 'text-base sm:text-lg font-medium text-zinc-900'
          }
        >
          {unit?.hanzi ?? ''}
        </span>
        {prefs.show_pinyin && unit?.pinyin && (
          <span className={large ? 'text-base text-zinc-500' : 'text-sm text-zinc-500'}>
            {unit.pinyin}
          </span>
        )}
        {prefs.show_thai_reading && unit?.thai_reading && (
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
            {unit.thai_reading}
          </span>
        )}
        {prefs.blind_listening && peek && (
          <button
            type="button"
            onClick={() => setPeek(false)}
            className="text-xs text-zinc-400 underline hover:text-zinc-700"
          >
            ซ่อน
          </button>
        )}
      </div>
      {prefs.show_meaning && unit?.meaning && (
        <p className={large ? 'text-sm sm:text-base text-zinc-600' : 'text-sm text-zinc-600'}>
          {unit.meaning}
        </p>
      )}
    </div>
  );
}

function DeepDiveList({
  items,
  prefs,
}: {
  items: DeepDiveItem[];
  prefs: UserPreferences;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-zinc-50/80 p-4 space-y-3">
      {items.map((dd, i) => (
        <div
          key={`${dd.title}-${i}`}
          className="space-y-1.5 border-b border-zinc-200/60 pb-3 last:border-b-0 last:pb-0 text-xs leading-relaxed"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {dd.category && (
                <span className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  {dd.category}
                </span>
              )}
              <span className="font-semibold text-zinc-900">{dd.title}</span>
              {dd.hanzi && dd.hanzi !== dd.title && (
                <span className="font-medium text-zinc-800">{dd.hanzi}</span>
              )}
              {prefs.show_pinyin && dd.pinyin && (
                <span className="text-zinc-500">{dd.pinyin}</span>
              )}
              {prefs.show_thai_reading && dd.thai_reading && (
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-zinc-600">
                  {dd.thai_reading}
                </span>
              )}
            </div>

            {dd.hanzi && (
              <button
                type="button"
                onClick={() =>
                  speakChinese(dd.hanzi!, {
                    rate: prefs.speech_rate,
                    voiceUri: prefs.preferred_voice_uri,
                  })
                }
                className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] text-zinc-700 hover:border-zinc-400"
              >
                <Volume2 strokeWidth={1.5} className="h-3 w-3" />
                <span>ฟัง</span>
              </button>
            )}
          </div>

          {prefs.show_meaning && dd.meaning && (
            <p className="font-medium text-zinc-700">{dd.meaning}</p>
          )}
          {dd.explanation && <p className="text-zinc-600">{dd.explanation}</p>}
          {dd.example && (
            <p className="rounded-xl bg-white px-3 py-2 text-zinc-600 border border-zinc-100">
              ตัวอย่าง: {dd.example}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('learn');
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [lessons, setLessons] = useState<LessonPayload[]>([]);
  const [wordProgressMap, setWordProgressMap] = useState<Record<string, WordProgress>>({});
  const [quizzes, setQuizzes] = useState<WeeklyQuizPayload[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [showClearDbModal, setShowClearDbModal] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [isClearingDb, setIsClearingDb] = useState(false);

  const [openDeepDive, setOpenDeepDive] = useState<Record<string, boolean>>({});
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const [roleplayOpenAnswer, setRoleplayOpenAnswer] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const loadVoices = () => setVoices(getChineseVoices());
    loadVoices();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    setSyncError(null);

    const unsubPrefs = onSnapshot(
      doc(db, 'users', user.uid, 'settings', 'preferences'),
      (snap) => {
        if (snap.exists()) {
          setPrefs({ ...DEFAULT_PREFS, ...(snap.data() as Partial<UserPreferences>) });
        } else {
          setPrefs(DEFAULT_PREFS);
        }
      },
      (err) => setSyncError(`ซิงก์ข้อมูลไม่สำเร็จ: ${err.message}`)
    );

    const unsubLessons = onSnapshot(
      collection(db, 'users', user.uid, 'lessons'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeLesson(d.data(), d.id))
          .sort((a, b) => b.lesson_id.localeCompare(a.lesson_id));
        setLessons(list);
        setSelectedLessonId((prev) => {
          if (list.length === 0) return '';
          if (prev && list.some((l) => l.lesson_id === prev)) return prev;
          return list[0].lesson_id;
        });
      }
    );

    const unsubProgress = onSnapshot(
      collection(db, 'users', user.uid, 'word_progress'),
      (snap) => {
        const map: Record<string, WordProgress> = {};
        const drafts: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as WordProgress;
          const key = data.hanzi || d.id;
          map[key] = { ...data, hanzi: key };
          drafts[key] = data.personal_note ?? '';
        });
        setWordProgressMap(map);
        setNoteDrafts(drafts);
      }
    );

    const unsubQuizzes = onSnapshot(
      collection(db, 'users', user.uid, 'quizzes'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeQuiz(d.data(), d.id))
          .sort((a, b) => b.quiz_id.localeCompare(a.quiz_id));
        setQuizzes(list);
      }
    );

    return () => {
      unsubPrefs();
      unsubLessons();
      unsubProgress();
      unsubQuizzes();
    };
  }, [user]);

  const updatePrefs = async (patch: Partial<UserPreferences>) => {
    const next = sanitizeForFirestore({ ...prefs, ...patch });
    setPrefs(next);
    if (!user) return;
    await setDoc(doc(db, 'users', user.uid, 'settings', 'preferences'), next, { merge: true });
  };

  const handleRateWordSrs = async (hanzi: string, rating: SrsRating) => {
    if (!user) return;
    const nextRecord = sanitizeForFirestore(
      computeNextWordProgress(hanzi, wordProgressMap[hanzi], rating)
    );
    await setDoc(doc(db, 'users', user.uid, 'word_progress', hanzi), nextRecord, { merge: true });
  };

  const savePersonalNote = async (hanzi: string, cardKey: string) => {
    if (!user) return;
    const existing = wordProgressMap[hanzi];
    const now = new Date().toISOString();
    const record: WordProgress = sanitizeForFirestore({
      hanzi,
      personal_note: (noteDrafts[hanzi] ?? '').trim(),
      srs_level: existing?.srs_level ?? 0,
      next_review_at: existing?.next_review_at ?? now,
      lapses: existing?.lapses ?? 0,
      review_count: existing?.review_count ?? 0,
      ...(existing?.last_reviewed_at ? { last_reviewed_at: existing.last_reviewed_at } : {}),
      updated_at: now,
    });
    await setDoc(doc(db, 'users', user.uid, 'word_progress', hanzi), record, { merge: true });
    setOpenNotes((p) => ({ ...p, [cardKey]: false }));
    setStatusBanner(`บันทึกโน้ต "${hanzi}" แล้ว`);
  };

  const handleSmartImport = async () => {
    if (!user) return;
    setImportErrors([]);
    const result = validateImportJson(importText);
    if (!result.ok) {
      setImportErrors(result.errors);
      return;
    }

    try {
      const payload = result.data;
      if (payload.type === 'lesson') {
        const existing = lessons.find((l) => l.lesson_id === payload.lesson_id);
        if (existing) {
          const ok = window.confirm(
            `พบบทเรียนรหัส ${payload.lesson_id} อยู่แล้ว ต้องการเขียนทับหรือไม่? (โน้ตส่วนตัวและ SRS เดิมจะไม่หาย)`
          );
          if (!ok) return;
          if (existing.homework_patch && !payload.homework_patch) {
            payload.homework_patch = existing.homework_patch;
          }
        }
        const cleanLesson = sanitizeForFirestore(payload);
        await setDoc(doc(db, 'users', user.uid, 'lessons', cleanLesson.lesson_id), cleanLesson);
        setSelectedLessonId(cleanLesson.lesson_id);
        setActiveTab('learn');
        setStatusBanner(`นำเข้าบทเรียน ${cleanLesson.lesson_id} สำเร็จ`);
      } else if (payload.type === 'homework_patch') {
        const target = lessons.find((l) => l.lesson_id === payload.lesson_id);
        if (!target) {
          setImportErrors([
            `ไม่พบบทเรียนต้นทางรหัส "${payload.lesson_id}" กรุณานำเข้าบทเรียนของวันนั้นก่อน`,
          ]);
          return;
        }
        const updatedLesson = sanitizeForFirestore<LessonPayload>({
          ...target,
          homework_patch: {
            patched_at: payload.patched_at,
            ...(payload.weak_points_note ? { weak_points_note: payload.weak_points_note } : {}),
            sentences: payload.sentences,
          },
        });
        await setDoc(doc(db, 'users', user.uid, 'lessons', payload.lesson_id), updatedLesson);
        setSelectedLessonId(payload.lesson_id);
        setActiveTab('learn');
        setStatusBanner(`เพิ่มประโยคการบ้านในบทเรียน ${payload.lesson_id} แล้ว`);
      } else if (payload.type === 'weekly_quiz') {
        const cleanQuiz = sanitizeForFirestore(payload);
        await setDoc(doc(db, 'users', user.uid, 'quizzes', cleanQuiz.quiz_id), cleanQuiz);
        setActiveTab('quiz');
        setStatusBanner(`เปิดชุดข้อสอบวันศุกร์ ${cleanQuiz.quiz_id} พร้อมทำแล้ว`);
      }

      setImportText('');
      setShowImportModal(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ';
      setImportErrors([`บันทึกลงฐานข้อมูลไม่สำเร็จ: ${msg}`]);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!user) return;
    const ok = window.confirm(
      `ลบบทเรียน ${lessonId} ออกจากคลังหรือไม่? (โน้ตส่วนตัวและสถิติ SRS จะยังถูกเก็บไว้)`
    );
    if (!ok) return;
    await deleteDoc(doc(db, 'users', user.uid, 'lessons', lessonId));
    if (selectedLessonId === lessonId) {
      setSelectedLessonId(lessons.find((l) => l.lesson_id !== lessonId)?.lesson_id ?? '');
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    if (!user) return;
    const ok = window.confirm(`ลบชุดข้อสอบ ${quizId} ออกจากคลังหรือไม่?`);
    if (!ok) return;
    await deleteDoc(doc(db, 'users', user.uid, 'quizzes', quizId));
  };

  const handleExportBackup = () => {
    const backup: FullBackupData = {
      backup_version: '1.0',
      exported_at: new Date().toISOString(),
      preferences: prefs,
      lessons,
      word_progress: Object.values(wordProgressMap),
      quizzes,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chinese-study-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (file: File) => {
    if (!user) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<FullBackupData>;
      if (parsed.backup_version !== '1.0' || !Array.isArray(parsed.lessons)) {
        alert('ไฟล์สำรองข้อมูลไม่ถูกรูปแบบ');
        return;
      }
      const batch = writeBatch(db);
      if (parsed.preferences) {
        batch.set(
          doc(db, 'users', user.uid, 'settings', 'preferences'),
          sanitizeForFirestore(parsed.preferences)
        );
      }
      parsed.lessons.forEach((rawLesson) => {
        const l = normalizeLesson(rawLesson);
        batch.set(doc(db, 'users', user.uid, 'lessons', l.lesson_id), l);
      });
      (parsed.word_progress ?? []).forEach((wp) => {
        if (wp?.hanzi) {
          batch.set(
            doc(db, 'users', user.uid, 'word_progress', wp.hanzi),
            sanitizeForFirestore(wp)
          );
        }
      });
      (parsed.quizzes ?? []).forEach((rawQuiz) => {
        const q = normalizeQuiz(rawQuiz);
        batch.set(doc(db, 'users', user.uid, 'quizzes', q.quiz_id), q);
      });
      await batch.commit();
      setShowSettingsMenu(false);
      setStatusBanner('กู้คืนข้อมูลทั้งคลังเรียบร้อยแล้ว');
    } catch {
      alert('ไม่สามารถอ่านไฟล์สำรองข้อมูลได้');
    }
  };

  const handleClearAllDatabase = async () => {
    if (!user || clearConfirmText.trim() !== 'CLEAR') return;
    setIsClearingDb(true);
    try {
      const subcollections = ['lessons', 'word_progress', 'quizzes', 'settings'];
      const refsToDelete: DocumentReference[] = [];

      for (const sub of subcollections) {
        const snap = await getDocs(collection(db, 'users', user.uid, sub));
        snap.docs.forEach((d) => refsToDelete.push(d.ref));
      }

      const CHUNK_SIZE = 400;
      for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        refsToDelete.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      setSelectedLessonId('');
      setNoteDrafts({});
      setOpenDeepDive({});
      setOpenNotes({});
      setRoleplayOpenAnswer({});
      setPrefs(DEFAULT_PREFS);
      setClearConfirmText('');
      setShowClearDbModal(false);
      setStatusBanner(`ล้างฐานข้อมูลสะอาดเรียบร้อย (${refsToDelete.length} รายการ)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ';
      alert(`เกิดข้อผิดพลาดระหว่างล้างฐานข้อมูล: ${msg}`);
    } finally {
      setIsClearingDb(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-zinc-400">
        กำลังโหลด...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-3xl border border-zinc-200/80 bg-white p-8 sm:p-10 text-center space-y-6">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 text-xl font-semibold text-zinc-900">
            中
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900">
              Chinese Companion
            </h1>
            <p className="text-xs leading-relaxed text-zinc-500">
              พื้นที่ฝึกฟังและออกเสียงภาษาจีนส่วนตัว ซิงก์ข้อมูลอัตโนมัติทุกอุปกรณ์
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signInWithPopup(auth, googleProvider)}
            className="w-full rounded-full bg-zinc-900 px-5 py-3 text-xs font-medium text-white transition hover:bg-zinc-800 active:scale-[0.99]"
          >
            เข้าสู่ระบบด้วย Google
          </button>
        </div>
      </div>
    );
  }

  const activeLesson = lessons.find((l) => l.lesson_id === selectedLessonId) ?? lessons[0];
  const activeWords = activeLesson?.main_words ?? [];
  const lessonDeepDive = activeLesson?.deep_dive ?? [];
  const lessonDeepDiveKey = `lesson-${activeLesson?.lesson_id ?? ''}`;
  const isLessonDeepDiveOpen = openDeepDive[lessonDeepDiveKey] ?? false;
  const totalProgressCount = Object.keys(wordProgressMap).length;
  const dueCount = getDueWords(collectAllMainWords(lessons, wordProgressMap)).length;

  const toggleChip = (active: boolean) =>
    `shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
      active
        ? 'bg-zinc-900 text-white'
        : 'border border-zinc-200/80 bg-white text-zinc-500 hover:border-zinc-400 hover:text-zinc-900'
    }`;

  return (
    <div className="min-h-screen pb-20">
      <header className="sticky top-0 z-20 border-b border-zinc-200/70 bg-[#fafafa]/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-14 items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-white text-xs font-semibold text-zinc-900">
                中
              </span>

              <nav className="flex items-center rounded-full border border-zinc-200/80 bg-zinc-100/80 p-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('learn')}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    activeTab === 'learn'
                      ? 'bg-white text-zinc-900 shadow-2xs'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  บทเรียน
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('srs')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                    activeTab === 'srs'
                      ? 'bg-white text-zinc-900 shadow-2xs'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <span>ทบทวน</span>
                  {dueCount > 0 && (
                    <span className="rounded-full bg-zinc-900 px-1.5 py-0.2 text-[10px] text-white">
                      {dueCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('quiz')}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                    activeTab === 'quiz'
                      ? 'bg-white text-zinc-900 shadow-2xs'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <span>ห้องสอบ</span>
                  {quizzes.length > 0 && (
                    <span className="text-[10px] text-zinc-400">({quizzes.length})</span>
                  )}
                </button>
              </nav>
            </div>

            <div className="hidden lg:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void updatePrefs({ show_pinyin: !prefs.show_pinyin })}
                className={toggleChip(prefs.show_pinyin)}
              >
                พินอิน
              </button>
              <button
                type="button"
                onClick={() => void updatePrefs({ show_thai_reading: !prefs.show_thai_reading })}
                className={toggleChip(prefs.show_thai_reading)}
              >
                คำอ่านไทย
              </button>
              <button
                type="button"
                onClick={() => void updatePrefs({ show_meaning: !prefs.show_meaning })}
                className={toggleChip(prefs.show_meaning)}
              >
                ความหมาย
              </button>
              <button
                type="button"
                onClick={() => void updatePrefs({ blind_listening: !prefs.blind_listening })}
                className={toggleChip(prefs.blind_listening)}
              >
                <Ear strokeWidth={1.5} className="h-3.5 w-3.5" />
                <span>ฟังล้วน</span>
              </button>
            </div>

            <div className="relative flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex h-9 items-center gap-1 rounded-full bg-zinc-900 px-3 sm:px-3.5 text-xs font-medium text-white transition hover:bg-zinc-800 active:scale-[0.98]"
              >
                <Plus strokeWidth={1.5} className="h-4 w-4" />
                <span className="hidden sm:inline">นำเข้า</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSettingsMenu((v) => !v)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 transition hover:border-zinc-400"
                title="ตั้งค่าและจัดการข้อมูล"
              >
                <SlidersHorizontal strokeWidth={1.5} className="h-4 w-4" />
              </button>

              {showSettingsMenu && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setShowSettingsMenu(false)}
                  />
                  <div className="absolute right-0 top-11 z-30 w-72 rounded-2xl border border-zinc-200 bg-white p-4 shadow-lg space-y-4">
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                        ความเร็วเสียงอ่าน
                      </label>
                      <div className="grid grid-cols-3 gap-1 rounded-full bg-zinc-100 p-1">
                        {[0.8, 1.0, 1.15].map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => void updatePrefs({ speech_rate: rate })}
                            className={`rounded-full py-1 text-xs font-medium transition ${
                              prefs.speech_rate === rate
                                ? 'bg-white text-zinc-900 shadow-2xs'
                                : 'text-zinc-500 hover:text-zinc-900'
                            }`}
                          >
                            {rate}×
                          </button>
                        ))}
                      </div>
                    </div>

                    {voices.length > 0 && (
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          เสียงพูดภาษาจีน
                        </label>
                        <select
                          value={prefs.preferred_voice_uri}
                          onChange={(e) => void updatePrefs({ preferred_voice_uri: e.target.value })}
                          className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-800 focus:border-zinc-400 focus:outline-none"
                        >
                          <option value="">อัตโนมัติ (zh-CN)</option>
                          {voices.map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="border-t border-zinc-100 pt-3 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          handleExportBackup();
                          setShowSettingsMenu(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs text-zinc-700 hover:bg-zinc-50"
                      >
                        <Download strokeWidth={1.5} className="h-4 w-4 text-zinc-500" />
                        <span>สำรองข้อมูลทั้งคลัง (.json)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => backupInputRef.current?.click()}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs text-zinc-700 hover:bg-zinc-50"
                      >
                        <Upload strokeWidth={1.5} className="h-4 w-4 text-zinc-500" />
                        <span>กู้คืนข้อมูลจากไฟล์สำรอง</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowSettingsMenu(false);
                          setClearConfirmText('');
                          setShowClearDbModal(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs text-rose-600 hover:bg-rose-50/60"
                      >
                        <Trash2 strokeWidth={1.5} className="h-4 w-4" />
                        <span>ล้างข้อมูลในฐานข้อมูลทั้งหมด</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-400">
                      <span className="truncate pr-2">{user.email}</span>
                      <button
                        type="button"
                        onClick={() => void signOut(auth)}
                        className="inline-flex shrink-0 items-center gap-1 text-zinc-600 hover:text-zinc-900"
                      >
                        <LogOut strokeWidth={1.5} className="h-3.5 w-3.5" />
                        <span>ออก</span>
                      </button>
                    </div>
                  </div>
                </>
              )}

              <input
                ref={backupInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleRestoreBackup(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="no-scrollbar flex lg:hidden items-center gap-1.5 overflow-x-auto pb-2.5">
            <button
              type="button"
              onClick={() => void updatePrefs({ show_pinyin: !prefs.show_pinyin })}
              className={toggleChip(prefs.show_pinyin)}
            >
              พินอิน
            </button>
            <button
              type="button"
              onClick={() => void updatePrefs({ show_thai_reading: !prefs.show_thai_reading })}
              className={toggleChip(prefs.show_thai_reading)}
            >
              คำอ่านไทย
            </button>
            <button
              type="button"
              onClick={() => void updatePrefs({ show_meaning: !prefs.show_meaning })}
              className={toggleChip(prefs.show_meaning)}
            >
              ความหมาย
            </button>
            <button
              type="button"
              onClick={() => void updatePrefs({ blind_listening: !prefs.blind_listening })}
              className={toggleChip(prefs.blind_listening)}
            >
              <Ear strokeWidth={1.5} className="h-3.5 w-3.5" />
              <span>ฟังล้วน</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-6">
        {syncError && (
          <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            {syncError}
          </div>
        )}

        {statusBanner && (
          <div className="mb-5 flex items-center justify-between rounded-full border border-zinc-200 bg-white px-4 py-2 text-xs text-zinc-700 shadow-2xs">
            <span className="inline-flex items-center gap-1.5">
              <Check strokeWidth={1.5} className="h-3.5 w-3.5 text-emerald-600" />
              {statusBanner}
            </span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-zinc-400 hover:text-zinc-700"
            >
              <X strokeWidth={1.5} className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'srs' ? (
          <SrsView
            lessons={lessons}
            wordProgressMap={wordProgressMap}
            prefs={prefs}
            onRateWord={handleRateWordSrs}
            onCopySuccess={(msg) => setStatusBanner(msg)}
          />
        ) : activeTab === 'quiz' ? (
          <QuizView
            quizzes={quizzes}
            lessons={lessons}
            wordProgressMap={wordProgressMap}
            prefs={prefs}
            onOpenImport={() => setShowImportModal(true)}
            onDeleteQuiz={handleDeleteQuiz}
            onCopySuccess={(msg) => setStatusBanner(msg)}
          />
        ) : lessons.length === 0 ? (
          <div className="mx-auto my-12 max-w-md rounded-3xl border border-dashed border-zinc-300 bg-white p-10 text-center space-y-4">
            <p className="text-sm font-medium text-zinc-800">ยังไม่มีบทเรียนในคลัง</p>
            <p className="text-xs leading-relaxed text-zinc-500">
              คัดลอก JSON บทเรียนจากแชทมาวางผ่านช่องนำเข้า เพื่อเริ่มฝึกฟังและออกเสียงได้ทันที
            </p>
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus strokeWidth={1.5} className="h-4 w-4" />
              <span>นำเข้าบทเรียนแรก</span>
            </button>
          </div>
        ) : (
          <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 lg:items-start">
            <aside className="hidden lg:block sticky top-20 space-y-6">
              <div className="space-y-2">
                <div className="px-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  บทเรียนทั้งหมด ({lessons.length})
                </div>
                <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
                  {lessons.map((l) => {
                    const isSelected = l.lesson_id === activeLesson?.lesson_id;
                    return (
                      <button
                        key={l.lesson_id}
                        type="button"
                        onClick={() => setSelectedLessonId(l.lesson_id)}
                        className={`w-full rounded-xl px-3 py-2 text-left transition ${
                          isSelected
                            ? 'bg-zinc-900 text-white'
                            : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                        }`}
                      >
                        <div className="text-xs font-medium">
                          {l.lesson_id} · {l.meta?.day_label ?? 'บทเรียน'}
                        </div>
                        <div
                          className={`truncate text-[11px] ${
                            isSelected ? 'text-zinc-300' : 'text-zinc-400'
                          }`}
                        >
                          {l.meta?.theme ?? 'บทเรียนภาษาจีน'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeLesson && activeWords.length > 0 && (
                <div className="space-y-2 border-t border-zinc-200/70 pt-4">
                  <div className="px-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    คำศัพท์ในบทนี้
                  </div>
                  <div className="space-y-0.5">
                    {activeWords.map((w, idx) => (
                      <a
                        key={`${w.hanzi}-${idx}`}
                        href={`#word-${idx}`}
                        className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                      >
                        <span>
                          {String(idx + 1).padStart(2, '0')} · {w.hanzi}
                        </span>
                        {prefs.show_pinyin && (
                          <span className="text-[11px] text-zinc-400">{w.pinyin}</span>
                        )}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </aside>

            <div className="space-y-6 min-w-0">
              <div className="lg:hidden space-y-2.5">
                <div className="flex items-center gap-2">
                  <select
                    value={activeLesson?.lesson_id ?? ''}
                    onChange={(e) => setSelectedLessonId(e.target.value)}
                    className="min-w-0 flex-1 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-medium text-zinc-900 focus:border-zinc-400 focus:outline-none"
                  >
                    {lessons.map((l) => (
                      <option key={l.lesson_id} value={l.lesson_id}>
                        {l.lesson_id} · {l.meta?.day_label ?? 'บทเรียน'} —{' '}
                        {l.meta?.theme ?? 'บทเรียนภาษาจีน'}
                      </option>
                    ))}
                  </select>

                  {activeLesson && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteLesson(activeLesson.lesson_id)}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-400 hover:border-rose-200 hover:text-rose-600"
                      title="ลบบทเรียนนี้"
                    >
                      <Trash2 strokeWidth={1.5} className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {activeLesson && activeWords.length > 0 && (
                  <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                    {activeWords.map((w, idx) => (
                      <a
                        key={`${w.hanzi}-${idx}`}
                        href={`#word-${idx}`}
                        className="shrink-0 rounded-full border border-zinc-200/80 bg-white px-3 py-1 text-xs text-zinc-600 hover:border-zinc-400"
                      >
                        {idx + 1}. {w.hanzi}
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {activeLesson && (
                <>
                  <div className="space-y-4 border-b border-zinc-200/70 pb-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-xs text-zinc-400">
                          {activeLesson.lesson_id} · {activeLesson.meta?.day_label ?? 'บทเรียน'} · โหมด{' '}
                          {activeLesson.meta?.mode ?? 'normal'} · สะสม{' '}
                          {activeLesson.meta?.cumulative_words ?? activeWords.length} คำ
                        </div>
                        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900">
                          {activeLesson.meta?.theme ?? 'บทเรียนภาษาจีน'}
                        </h1>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDeleteLesson(activeLesson.lesson_id)}
                        className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-500 hover:border-rose-200 hover:text-rose-600"
                      >
                        <Trash2 strokeWidth={1.5} className="h-3.5 w-3.5" />
                        <span>ลบบทเรียน</span>
                      </button>
                    </div>

                    {lessonDeepDive.length > 0 && (
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenDeepDive((p) => ({
                              ...p,
                              [lessonDeepDiveKey]: !isLessonDeepDiveOpen,
                            }))
                          }
                          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition ${
                            isLessonDeepDiveOpen
                              ? 'border-zinc-900 bg-zinc-900 text-white'
                              : 'border-zinc-300 bg-white text-zinc-800 hover:border-zinc-500'
                          }`}
                        >
                          <Sparkles strokeWidth={1.5} className="h-3.5 w-3.5" />
                          <span>
                            ปุ่มตัวช่วย Deep-Dive ประจำบทเรียน ({lessonDeepDive.length})
                          </span>
                          <ChevronDown
                            strokeWidth={1.5}
                            className={`h-3.5 w-3.5 transition-transform ${
                              isLessonDeepDiveOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {isLessonDeepDiveOpen && (
                          <DeepDiveList items={lessonDeepDive} prefs={prefs} />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-5">
                    {activeWords.map((word, idx) => {
                      const key = `${activeLesson.lesson_id}-${word.hanzi}-${idx}`;
                      const progress = wordProgressMap[word.hanzi];
                      const savedNote = progress?.personal_note;
                      const isNoteOpen = openNotes[key] ?? false;
                      const isDeepDiveOpen = openDeepDive[key] ?? false;
                      const contrasts = word.contrasts ?? [];
                      const examples = word.examples ?? [];
                      const extraVocab = word.extra_vocab ?? [];
                      const deepDive = word.deep_dive ?? [];

                      return (
                        <article
                          id={`word-${idx}`}
                          key={key}
                          className="scroll-mt-28 rounded-3xl border border-zinc-200/80 bg-white p-5 sm:p-7 space-y-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-mono font-medium text-zinc-400">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              {(word.tags ?? []).map((t) => (
                                <span
                                  key={t}
                                  className="rounded-full border border-zinc-200 px-2.5 py-0.5 text-[11px] text-zinc-500"
                                >
                                  {t}
                                </span>
                              ))}
                              {progress && progress.review_count > 0 && (
                                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] text-zinc-600">
                                  SRS Lv.{progress.srs_level}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {deepDive.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenDeepDive((p) => ({ ...p, [key]: !isDeepDiveOpen }))
                                  }
                                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                    isDeepDiveOpen
                                      ? 'border-zinc-900 bg-zinc-900 text-white'
                                      : 'border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-zinc-500 hover:bg-white'
                                  }`}
                                >
                                  <Sparkles strokeWidth={1.5} className="h-3.5 w-3.5" />
                                  <span>ตัวช่วย ({deepDive.length})</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setOpenNotes((p) => ({ ...p, [key]: !isNoteOpen }))}
                                className={`relative inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                  isNoteOpen
                                    ? 'border-zinc-900 bg-zinc-900 text-white'
                                    : 'border-zinc-200 text-zinc-600 hover:border-zinc-400 hover:text-zinc-900'
                                }`}
                              >
                                <StickyNote strokeWidth={1.5} className="h-3.5 w-3.5" />
                                <span>โน้ต</span>
                                {savedNote && !isNoteOpen && (
                                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-900" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div>
                            <TextDisplay unit={word} prefs={prefs} large />
                            <PracticeControls
                              targetHanzi={word.hanzi}
                              speechRate={prefs.speech_rate}
                              voiceUri={prefs.preferred_voice_uri}
                            />
                          </div>

                          {savedNote && !isNoteOpen && (
                            <div
                              onClick={() => setOpenNotes((p) => ({ ...p, [key]: true }))}
                              className="cursor-pointer rounded-2xl bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600 hover:bg-zinc-100"
                            >
                              <span className="font-medium text-zinc-900">โน้ต:</span> {savedNote}
                            </div>
                          )}

                          {isNoteOpen && (
                            <div className="flex flex-col sm:flex-row gap-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3">
                              <input
                                type="text"
                                value={noteDrafts[word.hanzi] ?? ''}
                                onChange={(e) =>
                                  setNoteDrafts((p) => ({ ...p, [word.hanzi]: e.target.value }))
                                }
                                placeholder="จดเทคนิคช่วยจำของคำนี้..."
                                className="flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void savePersonalNote(word.hanzi, key)}
                                className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
                              >
                                บันทึก
                              </button>
                            </div>
                          )}

                          {isDeepDiveOpen && deepDive.length > 0 && (
                            <DeepDiveList items={deepDive} prefs={prefs} />
                          )}

                          {(contrasts.length > 0 || examples.length > 0) && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 border-t border-zinc-100 pt-5">
                              {contrasts.length > 0 && (
                                <div className="space-y-3">
                                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                                    คำใกล้เคียง / ตรงข้าม
                                  </h3>
                                  <div className="space-y-3">
                                    {contrasts.map((c, cIdx) => (
                                      <div
                                        key={`${c.hanzi}-${cIdx}`}
                                        className="rounded-2xl border border-zinc-100 bg-zinc-50/50 p-3.5 space-y-1.5"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <TextDisplay unit={c} prefs={prefs} />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              speakChinese(c.hanzi, {
                                                rate: prefs.speech_rate,
                                                voiceUri: prefs.preferred_voice_uri,
                                              })
                                            }
                                            className="rounded-full border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:border-zinc-400 hover:text-zinc-900"
                                          >
                                            <Volume2 strokeWidth={1.5} className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                        {(c.difference_note || c.note) && (
                                          <p className="text-xs leading-relaxed text-zinc-500">
                                            {c.difference_note ?? c.note}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {examples.length > 0 && (
                                <div className="space-y-3 md:col-span-1">
                                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                                    ประโยคตัวอย่าง
                                  </h3>
                                  <div className="space-y-3">
                                    {examples.map((ex, i) => (
                                      <div
                                        key={i}
                                        className="rounded-2xl border border-zinc-100 bg-zinc-50/50 p-3.5"
                                      >
                                        <TextDisplay unit={ex} prefs={prefs} />
                                        <PracticeControls
                                          targetHanzi={ex.hanzi}
                                          speechRate={prefs.speech_rate}
                                          voiceUri={prefs.preferred_voice_uri}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {word.qa_dialogue?.question && word.qa_dialogue?.answer && (
                            <div className="border-t border-zinc-100 pt-5 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                                  บทสนทนาถาม-ตอบ
                                </h3>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRoleplayOpenAnswer((p) => ({ ...p, [key]: false }));
                                    speakChinese(word.qa_dialogue.question.hanzi, {
                                      rate: prefs.speech_rate,
                                      voiceUri: prefs.preferred_voice_uri,
                                    });
                                  }}
                                  className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:border-zinc-400 hover:bg-white"
                                >
                                  ฝึก Roleplay
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div className="rounded-2xl border border-zinc-100 bg-zinc-50/60 p-4">
                                  <span className="mb-1 block text-[11px] font-medium text-zinc-400">
                                    ถาม (Q)
                                  </span>
                                  <TextDisplay unit={word.qa_dialogue.question} prefs={prefs} />
                                  <PracticeControls
                                    targetHanzi={word.qa_dialogue.question.hanzi}
                                    speechRate={prefs.speech_rate}
                                    voiceUri={prefs.preferred_voice_uri}
                                  />
                                </div>

                                {roleplayOpenAnswer[key] === false ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRoleplayOpenAnswer((p) => ({ ...p, [key]: true }))
                                    }
                                    className="flex min-h-[110px] items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/40 p-4 text-xs font-medium text-zinc-500 transition hover:border-zinc-500 hover:text-zinc-900"
                                  >
                                    ลองพูดตอบแล้ว แตะเพื่อดูเฉลย (A)
                                  </button>
                                ) : (
                                  <div className="rounded-2xl border border-zinc-100 bg-zinc-50/60 p-4">
                                    <span className="mb-1 block text-[11px] font-medium text-zinc-400">
                                      ตอบ (A)
                                    </span>
                                    <TextDisplay unit={word.qa_dialogue.answer} prefs={prefs} />
                                    <PracticeControls
                                      targetHanzi={word.qa_dialogue.answer.hanzi}
                                      speechRate={prefs.speech_rate}
                                      voiceUri={prefs.preferred_voice_uri}
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {extraVocab.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-4">
                              <span className="mr-1 text-[11px] text-zinc-400">ศัพท์เสริม:</span>
                              {extraVocab.map((ev, evIdx) => (
                                <button
                                  key={`${ev.hanzi}-${evIdx}`}
                                  type="button"
                                  onClick={() =>
                                    speakChinese(ev.hanzi, {
                                      rate: prefs.speech_rate,
                                      voiceUri: prefs.preferred_voice_uri,
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white px-2.5 py-1 text-xs text-zinc-600 transition hover:border-zinc-400 hover:text-zinc-900"
                                >
                                  <Volume2 strokeWidth={1.5} className="h-3 w-3 text-zinc-400" />
                                  <span className="font-medium text-zinc-900">{ev.hanzi}</span>
                                  {prefs.show_pinyin && (
                                    <span className="text-zinc-400">{ev.pinyin}</span>
                                  )}
                                  {prefs.show_meaning && (
                                    <span className="text-zinc-500">· {ev.meaning}</span>
                                  )}
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-4">
                            <span className="text-xs text-zinc-400">ประเมินความจำเข้าคิว SRS:</span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(
                                [
                                  { key: 'again', label: 'ลืม' },
                                  { key: 'hard', label: 'ไม่แม่น' },
                                  { key: 'good', label: 'จำได้' },
                                  { key: 'easy', label: 'แม่นมาก' },
                                ] as const
                              ).map((btn) => (
                                <button
                                  key={btn.key}
                                  type="button"
                                  onClick={() => {
                                    void handleRateWordSrs(word.hanzi, btn.key);
                                    setStatusBanner(
                                      `บันทึกความจำ "${word.hanzi}" (${btn.label} · ทวนอีก ${getNextIntervalLabel(progress, btn.key)})`
                                    );
                                  }}
                                  className="rounded-full border border-zinc-200 bg-zinc-50/70 px-3 py-1 text-xs text-zinc-700 transition hover:border-zinc-900 hover:bg-white active:scale-[0.98]"
                                >
                                  {btn.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {activeLesson.homework_patch && (
                    <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 sm:p-7 space-y-4">
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          Homework Patch
                        </div>
                        <h2 className="text-base font-semibold text-zinc-900">
                          ประโยคการบ้านที่ตรวจแก้แล้ว
                        </h2>
                        {activeLesson.homework_patch.weak_points_note && (
                          <p className="text-xs text-zinc-500">
                            ข้อสังเกต: {activeLesson.homework_patch.weak_points_note}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {(activeLesson.homework_patch.sentences ?? []).map((s, sIdx) => (
                          <div
                            key={s.sentence_id || sIdx}
                            className="rounded-2xl border border-zinc-100 bg-zinc-50/50 p-4 space-y-2"
                          >
                            <div className="text-xs text-zinc-400">
                              คำหลัก <span className="text-zinc-700">{s.target_word}</span> · เดิม:{' '}
                              {s.user_original}
                            </div>
                            <TextDisplay unit={s} prefs={prefs} />
                            <p className="text-xs text-zinc-500">{s.feedback}</p>
                            <PracticeControls
                              targetHanzi={s.hanzi}
                              speechRate={prefs.speech_rate}
                              voiceUri={prefs.preferred_voice_uri}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </main>

      {showImportModal && (
        <div className="fixed inset-0 z-30 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px] p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900">นำเข้าข้อมูล JSON</h2>
              <button
                type="button"
                onClick={() => {
                  setShowImportModal(false);
                  setImportErrors([]);
                }}
                className="rounded-full p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X strokeWidth={1.5} className="h-4 w-4" />
              </button>
            </div>

            <textarea
              rows={7}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="วางโค้ด JSON บทเรียน การบ้าน หรือข้อสอบจากแชทที่นี่..."
              className="w-full rounded-2xl border border-zinc-200 bg-zinc-50/60 p-3.5 font-mono text-xs text-zinc-800 focus:border-zinc-400 focus:bg-white focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2">
              <label className="cursor-pointer rounded-full border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-600 hover:border-zinc-400 hover:text-zinc-900">
                เลือกไฟล์ .json
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) setImportText(await file.text());
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => void handleSmartImport()}
                className="rounded-full bg-zinc-900 px-5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
              >
                ตรวจสอบและนำเข้า
              </button>
            </div>

            {importErrors.length > 0 && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-700 space-y-1">
                <div className="font-semibold">ข้อมูลไม่ถูกต้อง:</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {importErrors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {showClearDbModal && (
        <div className="fixed inset-0 z-30 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px] p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-600">
                <AlertTriangle strokeWidth={1.5} className="h-4 w-4" />
                <h2 className="text-sm font-semibold">ล้างฐานข้อมูลทั้งหมด</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowClearDbModal(false)}
                disabled={isClearingDb}
                className="rounded-full p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X strokeWidth={1.5} className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs text-zinc-600 space-y-1">
              <div className="font-medium text-zinc-900">รายการที่จะถูกลบอย่างถาวร:</div>
              <p>
                บทเรียน {lessons.length} ชุด · ประวัติและโน้ตคำศัพท์ {totalProgressCount} คำ · ข้อสอบ{' '}
                {quizzes.length} ชุด
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportBackup}
              className="flex w-full items-center justify-center gap-1.5 rounded-full border border-zinc-200 py-2 text-xs font-medium text-zinc-700 hover:border-zinc-400"
            >
              <Download strokeWidth={1.5} className="h-3.5 w-3.5" />
              <span>สำรองข้อมูลเก็บลงเครื่องก่อนลบ</span>
            </button>

            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-500">
                พิมพ์ <strong className="text-zinc-900">CLEAR</strong> เพื่อยืนยันการลบสะอาดทั้งหมด
              </label>
              <input
                type="text"
                value={clearConfirmText}
                onChange={(e) => setClearConfirmText(e.target.value)}
                placeholder="CLEAR"
                disabled={isClearingDb}
                className="w-full rounded-2xl border border-zinc-200 px-3.5 py-2 text-sm font-medium tracking-widest focus:border-zinc-900 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowClearDbModal(false)}
                disabled={isClearingDb}
                className="rounded-full border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-600 hover:border-zinc-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={clearConfirmText.trim() !== 'CLEAR' || isClearingDb}
                onClick={() => void handleClearAllDatabase()}
                className="rounded-full bg-rose-600 px-5 py-2 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-35"
              >
                {isClearingDb ? 'กำลังล้าง...' : 'ยืนยันล้างทั้งหมด'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
