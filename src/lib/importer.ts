import type {
  ContrastWord,
  DeepDiveItem,
  HomeworkPatchPayload,
  HomeworkSentence,
  ImportPayload,
  LessonPayload,
  MainWord,
  TextUnit,
  WeeklyQuizPayload,
} from '../types';

/**
 * ลบทุกฟิลด์ที่มีค่าเป็น undefined ออกจาก Object/Array แบบเจาะลึกทุกระดับชั้น
 * ป้องกันไม่ให้ Firestore setDoc() โยน Error เรื่อง Unsupported field value: undefined
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        cleaned[key] = sanitizeForFirestore(val);
      }
    }
    return cleaned as T;
  }
  return value;
}

export function cleanJsonInput(raw: string): string {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

function asCleanString(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

function normalizeTextUnit(raw: unknown): TextUnit {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    hanzi:
      asCleanString(r.hanzi) ??
      asCleanString(r.chinese) ??
      asCleanString(r.word) ??
      '',
    pinyin: asCleanString(r.pinyin) ?? '',
    thai_reading:
      asCleanString(r.thai_reading) ??
      asCleanString(r.reading) ??
      asCleanString(r.thai_phonetic) ??
      '',
    meaning:
      asCleanString(r.meaning) ??
      asCleanString(r.thai_meaning) ??
      asCleanString(r.translation) ??
      '',
  };
}

function normalizeContrastWord(raw: unknown): ContrastWord {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const base = normalizeTextUnit(r);
  const diffNote = asCleanString(r.difference_note);
  const note = asCleanString(r.note);

  return sanitizeForFirestore({
    ...base,
    relation: asCleanString(r.relation) ?? 'related',
    ...(diffNote ? { difference_note: diffNote } : {}),
    ...(note ? { note } : {}),
  });
}

export function normalizeDeepDiveList(raw: unknown): DeepDiveItem[] {
  if (!raw) return [];
  const rawList = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' || typeof raw === 'string'
      ? [raw]
      : [];

  const result: DeepDiveItem[] = [];

  for (const item of rawList) {
    if (typeof item === 'string' && item.trim()) {
      result.push({
        title: 'เกร็ดเสริม',
        explanation: item.trim(),
      });
      continue;
    }

    if (item && typeof item === 'object') {
      const r = item as Record<string, unknown>;
      const hanzi =
        asCleanString(r.hanzi) ??
        asCleanString(r.chinese) ??
        asCleanString(r.word) ??
        asCleanString(r.term);
      const pinyin = asCleanString(r.pinyin);
      const thaiReading =
        asCleanString(r.thai_reading) ??
        asCleanString(r.reading) ??
        asCleanString(r.thai_phonetic);
      const rawMeaning =
        asCleanString(r.meaning) ??
        asCleanString(r.thai_meaning) ??
        asCleanString(r.translation);
      const category =
        asCleanString(r.category) ?? asCleanString(r.type) ?? asCleanString(r.tag);

      const title =
        asCleanString(r.title) ??
        asCleanString(r.pattern) ??
        asCleanString(r.grammar) ??
        asCleanString(r.structure) ??
        asCleanString(r.point) ??
        asCleanString(r.topic) ??
        hanzi ??
        'คำอธิบายเพิ่มเติม';

      const explanation =
        asCleanString(r.explanation) ??
        asCleanString(r.note) ??
        asCleanString(r.notes) ??
        asCleanString(r.usage) ??
        asCleanString(r.detail) ??
        asCleanString(r.details) ??
        asCleanString(r.description) ??
        asCleanString(r.content) ??
        rawMeaning ??
        '';

      let example: string | undefined = asCleanString(r.example);
      if (!example && r.example && typeof r.example === 'object') {
        const exObj = r.example as Record<string, unknown>;
        const exHanzi = asCleanString(exObj.hanzi) ?? '';
        const exMeaning = asCleanString(exObj.meaning) ?? '';
        const combined = [exHanzi, exMeaning].filter(Boolean).join(' — ');
        if (combined) example = combined;
      }

      const meaning = rawMeaning && rawMeaning !== explanation ? rawMeaning : undefined;

      result.push(
        sanitizeForFirestore({
          ...(category ? { category } : {}),
          title,
          ...(hanzi ? { hanzi } : {}),
          ...(pinyin ? { pinyin } : {}),
          ...(thaiReading ? { thai_reading: thaiReading } : {}),
          ...(meaning ? { meaning } : {}),
          explanation,
          ...(example ? { example } : {}),
        })
      );
    }
  }

  return result;
}

export function normalizeHomeworkPatch(
  raw: unknown,
  fallbackLessonId = ''
): HomeworkPatchPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const today = new Date().toISOString().slice(0, 10);
  const lessonId = asCleanString(obj.lesson_id) ?? (fallbackLessonId || today);
  const patchedAt = asCleanString(obj.patched_at) ?? lessonId;
  const weakPointsNote = asCleanString(obj.weak_points_note) ?? asCleanString(obj.note);

  const rawSentences = Array.isArray(obj.sentences) ? obj.sentences : [];
  const sentences: HomeworkSentence[] = rawSentences.map((item, idx) => {
    const s = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const base = normalizeTextUnit(s);
    const status: 'correct' | 'revised' = s.status === 'correct' ? 'correct' : 'revised';

    return {
      ...base,
      sentence_id:
        asCleanString(s.sentence_id) ?? `hw-${lessonId}-${String(idx + 1).padStart(2, '0')}`,
      target_word: asCleanString(s.target_word) ?? asCleanString(s.word) ?? base.hanzi,
      status,
      user_original:
        asCleanString(s.user_original) ?? asCleanString(s.original) ?? base.hanzi,
      feedback:
        asCleanString(s.feedback) ??
        asCleanString(s.explanation) ??
        asCleanString(s.comment) ??
        '',
    };
  });

  return sanitizeForFirestore({
    schema_version: asCleanString(obj.schema_version) ?? '1.0',
    type: 'homework_patch',
    lesson_id: lessonId,
    patched_at: patchedAt,
    ...(weakPointsNote ? { weak_points_note: weakPointsNote } : {}),
    sentences,
  });
}

export function normalizeLesson(raw: unknown, fallbackId = ''): LessonPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawMeta = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<
    string,
    unknown
  >;

  const rawWords = Array.isArray(obj.main_words) ? obj.main_words : [];
  const mainWords: MainWord[] = rawWords.map((w) => {
    const wObj = (w && typeof w === 'object' ? w : {}) as Record<string, unknown>;
    const base = normalizeTextUnit(wObj);
    const wordId = asCleanString(wObj.word_id) ?? base.hanzi;
    const tags = Array.isArray(wObj.tags)
      ? wObj.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];
    const contrasts = Array.isArray(wObj.contrasts)
      ? wObj.contrasts.map((c) => normalizeContrastWord(c))
      : [];
    const examples = Array.isArray(wObj.examples)
      ? wObj.examples.map((ex) => normalizeTextUnit(ex))
      : [];
    const extraVocab = Array.isArray(wObj.extra_vocab)
      ? wObj.extra_vocab.map((ev) => normalizeTextUnit(ev))
      : [];

    const rawQa = (
      wObj.qa_dialogue && typeof wObj.qa_dialogue === 'object' ? wObj.qa_dialogue : {}
    ) as Record<string, unknown>;

    return sanitizeForFirestore({
      ...(wordId ? { word_id: wordId } : {}),
      ...base,
      tags,
      contrasts,
      examples,
      qa_dialogue: {
        question: normalizeTextUnit(rawQa.question),
        answer: normalizeTextUnit(rawQa.answer),
      },
      extra_vocab: extraVocab,
      deep_dive: normalizeDeepDiveList(
        wObj.deep_dive ?? wObj.contextual_deep_dive ?? wObj.deep_dives
      ),
    });
  });

  const lessonDeepDive = normalizeDeepDiveList(
    obj.deep_dive ?? obj.contextual_deep_dive ?? obj.deep_dives
  );

  const lessonId =
    asCleanString(obj.lesson_id) ?? (fallbackId || new Date().toISOString().slice(0, 10));

  const dayLabel =
    asCleanString(rawMeta.day_label) ??
    asCleanString(obj.day_label) ??
    asCleanString(obj.day) ??
    'บทเรียนประจำวัน';

  const mode: 'normal' | 'compact' =
    rawMeta.mode === 'compact' || obj.mode === 'compact' ? 'compact' : 'normal';

  const theme =
    asCleanString(rawMeta.theme) ?? asCleanString(obj.theme) ?? 'บทเรียนภาษาจีน';

  const cumulativeWords =
    typeof rawMeta.cumulative_words === 'number'
      ? rawMeta.cumulative_words
      : typeof obj.cumulative_words === 'number'
        ? obj.cumulative_words
        : mainWords.length;

  const rawPrompt = (
    obj.homework_prompt && typeof obj.homework_prompt === 'object'
      ? obj.homework_prompt
      : {}
  ) as Record<string, unknown>;
  const promptInstruction = asCleanString(rawPrompt.instruction);

  let normalizedPatch: LessonPayload['homework_patch'] | undefined;
  if (obj.homework_patch && typeof obj.homework_patch === 'object') {
    const patchFull = normalizeHomeworkPatch(obj.homework_patch, lessonId);
    normalizedPatch = {
      patched_at: patchFull.patched_at,
      ...(patchFull.weak_points_note ? { weak_points_note: patchFull.weak_points_note } : {}),
      sentences: patchFull.sentences,
    };
  }

  return sanitizeForFirestore({
    schema_version: asCleanString(obj.schema_version) ?? '1.0',
    type: 'lesson',
    lesson_id: lessonId,
    meta: {
      day_label: dayLabel,
      mode,
      theme,
      cumulative_words: cumulativeWords,
    },
    main_words: mainWords,
    ...(lessonDeepDive.length > 0 ? { deep_dive: lessonDeepDive } : {}),
    homework_prompt: {
      sentences_per_word:
        typeof rawPrompt.sentences_per_word === 'number' ? rawPrompt.sentences_per_word : 2,
      total_sentences:
        typeof rawPrompt.total_sentences === 'number'
          ? rawPrompt.total_sentences
          : mainWords.length * 2,
      ...(promptInstruction ? { instruction: promptInstruction } : {}),
    },
    ...(normalizedPatch ? { homework_patch: normalizedPatch } : {}),
  });
}

export function normalizeQuiz(raw: unknown, fallbackId = ''): WeeklyQuizPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const partsObj = (obj.parts && typeof obj.parts === 'object' ? obj.parts : {}) as Record<
    string,
    unknown
  >;

  const rawPart1 = Array.isArray(partsObj.part1_translation)
    ? partsObj.part1_translation
    : Array.isArray(partsObj.translation_th_zh)
      ? partsObj.translation_th_zh
      : [];

  const rawPart2 = Array.isArray(partsObj.part2_fill_blank)
    ? partsObj.part2_fill_blank
    : Array.isArray(partsObj.fill_in_blank)
      ? partsObj.fill_in_blank
      : [];

  const rawPart3 = Array.isArray(partsObj.part3_contrast)
    ? partsObj.part3_contrast
    : Array.isArray(partsObj.contrast_match)
      ? partsObj.contrast_match
      : [];

  const rawPart4 = Array.isArray(partsObj.part4_roleplay_qa)
    ? partsObj.part4_roleplay_qa
    : Array.isArray(partsObj.roleplay_qa)
      ? partsObj.roleplay_qa
      : [];

  const part1 = rawPart1.map((item, idx) => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const hintWords = Array.isArray(q.hint_words)
      ? q.hint_words.filter((hw): hw is string => typeof hw === 'string' && hw.trim().length > 0)
      : undefined;

    return sanitizeForFirestore({
      q_id: asCleanString(q.q_id) ?? `p1-${idx + 1}`,
      thai_prompt:
        asCleanString(q.thai_prompt) ??
        asCleanString(q.prompt) ??
        asCleanString(q.question) ??
        '',
      ...(hintWords && hintWords.length > 0 ? { hint_words: hintWords } : {}),
    });
  });

  const part2 = rawPart2.map((item, idx) => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const options = Array.isArray(q.options) ? q.options.map(String) : [];
    let answerIndex = typeof q.answer_index === 'number' ? q.answer_index : 0;
    if (typeof q.answer_index !== 'number' && typeof q.answer === 'string') {
      const found = options.indexOf(q.answer);
      if (found !== -1) answerIndex = found;
    }
    const pinyinHint = asCleanString(q.pinyin_hint) ?? asCleanString(q.pinyin);
    const meaningHint = asCleanString(q.meaning_hint) ?? asCleanString(q.meaning);

    return sanitizeForFirestore({
      q_id: asCleanString(q.q_id) ?? `p2-${idx + 1}`,
      sentence_with_blank:
        asCleanString(q.sentence_with_blank) ??
        asCleanString(q.sentence) ??
        asCleanString(q.question) ??
        '',
      ...(pinyinHint ? { pinyin_hint: pinyinHint } : {}),
      ...(meaningHint ? { meaning_hint: meaningHint } : {}),
      options,
      answer_index: answerIndex,
      explanation: asCleanString(q.explanation) ?? '',
    });
  });

  const part3 = rawPart3.map((item, idx) => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const options = Array.isArray(q.options) ? q.options.map(String) : [];
    let answerIndex = typeof q.answer_index === 'number' ? q.answer_index : 0;
    if (typeof q.answer_index !== 'number' && typeof q.answer === 'string') {
      const found = options.indexOf(q.answer);
      if (found !== -1) answerIndex = found;
    }
    return {
      q_id: asCleanString(q.q_id) ?? `p3-${idx + 1}`,
      question: asCleanString(q.question) ?? asCleanString(q.prompt) ?? '',
      options,
      answer_index: answerIndex,
      explanation: asCleanString(q.explanation) ?? '',
    };
  });

  const part4 = rawPart4.map((item, idx) => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const rawQuestion = q.question;
    const questionUnit: TextUnit =
      rawQuestion && typeof rawQuestion === 'object'
        ? normalizeTextUnit(rawQuestion)
        : {
            hanzi: asCleanString(rawQuestion) ?? '',
            pinyin: asCleanString(q.pinyin) ?? '',
            thai_reading: asCleanString(q.thai_reading) ?? '',
            meaning: asCleanString(q.meaning) ?? '',
          };

    return {
      q_id: asCleanString(q.q_id) ?? `p4-${idx + 1}`,
      scenario: asCleanString(q.scenario) ?? 'ตอบคำถามจากสถานการณ์จริง',
      question: questionUnit,
    };
  });

  const quizId =
    asCleanString(obj.quiz_id) ??
    (fallbackId || `quiz-${new Date().toISOString().slice(0, 10)}`);

  return sanitizeForFirestore({
    schema_version: asCleanString(obj.schema_version) ?? '1.0',
    type: 'weekly_quiz',
    quiz_id: quizId,
    week_range: asCleanString(obj.week_range) ?? 'แบบทดสอบประจำสัปดาห์',
    source_lesson_ids: Array.isArray(obj.source_lesson_ids)
      ? obj.source_lesson_ids.map(String)
      : [],
    targeted_weak_words: Array.isArray(obj.targeted_weak_words)
      ? obj.targeted_weak_words.map(String)
      : [],
    parts: {
      part1_translation: part1,
      part2_fill_blank: part2,
      part3_contrast: part3,
      part4_roleplay_qa: part4,
    },
  });
}

function checkTextUnit(obj: unknown, label: string, errors: string[]) {
  if (!obj || typeof obj !== 'object') {
    errors.push(`${label} ต้องเป็นออบเจกต์ข้อมูลข้อความ`);
    return;
  }
  const unit = normalizeTextUnit(obj);
  if (!unit.hanzi) errors.push(`${label}.hanzi (อักษรจีน) หายไป`);
  if (!unit.pinyin) errors.push(`${label}.pinyin (พินอิน) หายไป`);
  if (!unit.thai_reading) errors.push(`${label}.thai_reading (คำอ่านไทย) หายไป`);
  if (!unit.meaning) errors.push(`${label}.meaning (ความหมาย) หายไป`);
}

export function validateImportJson(
  rawText: string
): { ok: true; data: ImportPayload } | { ok: false; errors: string[] } {
  const cleaned = cleanJsonInput(rawText);
  if (!cleaned) {
    return { ok: false, errors: ['ยังไม่มีข้อมูล JSON ในช่องนำเข้า'] };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'รูปแบบไม่ถูกต้อง';
    return { ok: false, errors: [`รูปแบบ JSON พังไม่สามารถอ่านได้ (${msg})`] };
  }

  const errors: string[] = [];

  if (parsed.type === 'lesson') {
    if (!asCleanString(parsed.lesson_id)) {
      errors.push('ไม่พบ lesson_id (เช่น "2026-12-24")');
    }
    if (!Array.isArray(parsed.main_words) || parsed.main_words.length === 0) {
      errors.push('main_words ต้องมีคำศัพท์อย่างน้อย 1 คำ');
    } else {
      parsed.main_words.forEach((w: unknown, idx: number) => {
        checkTextUnit(w, `คำศัพท์หลักลำดับที่ ${idx + 1}`, errors);
      });
    }
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, data: normalizeLesson(parsed) };
  }

  if (parsed.type === 'homework_patch') {
    if (!asCleanString(parsed.lesson_id)) {
      errors.push('ไม่พบ lesson_id ต้นทางสำหรับผูกการบ้าน');
    }
    if (!Array.isArray(parsed.sentences) || parsed.sentences.length === 0) {
      errors.push('ไม่พบรายการประโยคการบ้าน (sentences)');
    } else {
      parsed.sentences.forEach((s: unknown, idx: number) => {
        checkTextUnit(s, `ประโยคการบ้านข้อที่ ${idx + 1}`, errors);
      });
    }
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, data: normalizeHomeworkPatch(parsed) };
  }

  if (parsed.type === 'weekly_quiz') {
    if (!asCleanString(parsed.quiz_id)) {
      errors.push('ไม่พบ quiz_id ของชุดข้อสอบ');
    }
    if (!parsed.parts || typeof parsed.parts !== 'object') {
      errors.push('ไม่พบโครงสร้างข้อสอบ (parts)');
    }
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, data: normalizeQuiz(parsed) };
  }

  return {
    ok: false,
    errors: ['ฟิลด์ type ต้องเป็น "lesson", "homework_patch" หรือ "weekly_quiz" เท่านั้น'],
  };
}
