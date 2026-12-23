export interface TextUnit {
  hanzi: string;
  pinyin: string;
  thai_reading: string;
  meaning: string;
}

export interface ContrastWord extends TextUnit {
  relation: 'synonym' | 'antonym' | 'related' | string;
  difference_note?: string;
  note?: string;
}

export interface ExtraVocabItem extends TextUnit {}

export interface DeepDiveItem {
  category?: string;
  title: string;
  hanzi?: string;
  pinyin?: string;
  thai_reading?: string;
  meaning?: string;
  explanation: string;
  example?: string;
}

export interface MainWord extends TextUnit {
  word_id?: string;
  tags: string[];
  contrasts: ContrastWord[];
  examples: TextUnit[];
  qa_dialogue: {
    question: TextUnit;
    answer: TextUnit;
  };
  extra_vocab: ExtraVocabItem[];
  deep_dive: DeepDiveItem[];
}

export interface HomeworkSentence extends TextUnit {
  sentence_id: string;
  target_word: string;
  status: 'correct' | 'revised';
  user_original: string;
  feedback: string;
}

export interface LessonPayload {
  schema_version: string;
  type: 'lesson';
  lesson_id: string;
  meta: {
    day_label: string;
    mode: 'normal' | 'compact';
    theme: string;
    cumulative_words: number;
  };
  main_words: MainWord[];
  deep_dive?: DeepDiveItem[];
  homework_prompt: {
    sentences_per_word: number;
    total_sentences: number;
    instruction?: string;
  };
  homework_patch?: {
    patched_at: string;
    weak_points_note?: string;
    sentences: HomeworkSentence[];
  };
}

export interface HomeworkPatchPayload {
  schema_version: string;
  type: 'homework_patch';
  lesson_id: string;
  patched_at: string;
  weak_points_note?: string;
  sentences: HomeworkSentence[];
}

export interface WeeklyQuizPayload {
  schema_version: string;
  type: 'weekly_quiz';
  quiz_id: string;
  week_range: string;
  source_lesson_ids: string[];
  targeted_weak_words: string[];
  parts: {
    part1_translation: {
      q_id: string;
      thai_prompt: string;
      hint_words?: string[];
    }[];
    part2_fill_blank: {
      q_id: string;
      sentence_with_blank: string;
      pinyin_hint?: string;
      meaning_hint?: string;
      options: string[];
      answer_index: number;
      explanation: string;
    }[];
    part3_contrast: {
      q_id: string;
      question: string;
      options: string[];
      answer_index: number;
      explanation: string;
    }[];
    part4_roleplay_qa: {
      q_id: string;
      scenario: string;
      question: TextUnit;
    }[];
  };
}

export type ImportPayload = LessonPayload | HomeworkPatchPayload | WeeklyQuizPayload;

export interface WordProgress {
  hanzi: string;
  personal_note: string;
  srs_level: number;
  next_review_at: string;
  lapses: number;
  review_count: number;
  last_reviewed_at?: string;
  updated_at: string;
}

export interface UserPreferences {
  show_thai_reading: boolean;
  show_pinyin: boolean;
  show_meaning: boolean;
  blind_listening: boolean;
  speech_rate: number;
  preferred_voice_uri: string;
}

export interface FullBackupData {
  backup_version: '1.0';
  exported_at: string;
  preferences: UserPreferences;
  lessons: LessonPayload[];
  word_progress: WordProgress[];
  quizzes: WeeklyQuizPayload[];
}
