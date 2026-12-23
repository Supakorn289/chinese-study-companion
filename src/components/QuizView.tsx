import { useState } from 'react';
import { Check, Copy, Plus, Trash2, Turtle, Volume2 } from 'lucide-react';
import { speakChinese } from '../lib/audio';
import { collectAllMainWords, formatWeakWordsForChat, getWeakWords } from '../lib/srs';
import type { LessonPayload, UserPreferences, WeeklyQuizPayload, WordProgress } from '../types';

interface QuizViewProps {
  quizzes: WeeklyQuizPayload[];
  lessons: LessonPayload[];
  wordProgressMap: Record<string, WordProgress>;
  prefs: UserPreferences;
  onOpenImport: () => void;
  onDeleteQuiz: (quizId: string) => Promise<void>;
  onCopySuccess: (message: string) => void;
}

export function QuizView({
  quizzes,
  lessons,
  wordProgressMap,
  prefs,
  onOpenImport,
  onDeleteQuiz,
  onCopySuccess,
}: QuizViewProps) {
  const [selectedQuizId, setSelectedQuizId] = useState<string>(quizzes[0]?.quiz_id ?? '');
  const [part1Answers, setPart1Answers] = useState<Record<string, string>>({});
  const [part2Choices, setPart2Choices] = useState<Record<string, number>>({});
  const [part3Choices, setPart3Choices] = useState<Record<string, number>>({});
  const [part4Answers, setPart4Answers] = useState<Record<string, string>>({});
  const [graded, setGraded] = useState(false);

  const activeQuiz = quizzes.find((q) => q.quiz_id === selectedQuizId) ?? quizzes[0];

  const handleCopyWeakWords = async () => {
    const weak = getWeakWords(collectAllMainWords(lessons, wordProgressMap));
    await navigator.clipboard.writeText(formatWeakWordsForChat(weak));
    onCopySuccess('คัดลอกคำที่ลืมบ่อยแล้ว นำไปวางในแชทเพื่อขอข้อสอบวันศุกร์ได้เลย');
  };

  if (!activeQuiz) {
    return (
      <div className="mx-auto my-12 max-w-lg rounded-3xl border border-dashed border-zinc-300 bg-white p-10 text-center space-y-4">
        <p className="text-sm font-medium text-zinc-900">ยังไม่มีชุดข้อสอบวันศุกร์ในคลัง</p>
        <p className="text-xs leading-relaxed text-zinc-500">
          1. กดคัดลอกคำที่ลืมบ่อยไปวางในแชทเพื่อให้ครูออกข้อสอบจุดอ่อนจริง
          <br />
          2. นำโค้ด JSON ชุดข้อสอบ (weekly_quiz) กลับมานำเข้าที่หน้านี้
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleCopyWeakWords()}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 hover:border-zinc-900"
          >
            <Copy strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>คัดลอกคำที่ลืมบ่อย</span>
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <Plus strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>นำเข้า JSON ข้อสอบ</span>
          </button>
        </div>
      </div>
    );
  }

  const p1List = activeQuiz.parts?.part1_translation ?? [];
  const p2List = activeQuiz.parts?.part2_fill_blank ?? [];
  const p3List = activeQuiz.parts?.part3_contrast ?? [];
  const p4List = activeQuiz.parts?.part4_roleplay_qa ?? [];

  const part2Correct = p2List.filter((q) => part2Choices[q.q_id] === q.answer_index).length;
  const part3Correct = p3List.filter((q) => part3Choices[q.q_id] === q.answer_index).length;
  const totalAutoQuestions = p2List.length + p3List.length;
  const totalAutoCorrect = part2Correct + part3Correct;

  const handleCopySubmissionForChat = async () => {
    setGraded(true);

    const p1Lines = p1List.map(
      (q, i) =>
        `${i + 1}. โจทย์: ${q.thai_prompt}\n   คำตอบของฉัน: ${
          (part1Answers[q.q_id] ?? '').trim() || '(ไม่ได้ตอบ)'
        }`
    );

    const p4Lines = p4List.map(
      (q, i) =>
        `${i + 1}. สถานการณ์ (${q.scenario}) คำถาม: ${q.question.hanzi}\n   คำตอบของฉัน: ${
          (part4Answers[q.q_id] ?? '').trim() || '(ไม่ได้ตอบ)'
        }`
    );

    const submission = [
      `[WEEKLY_QUIZ_SUBMISSION]`,
      `รหัสชุดสอบ: ${activeQuiz.quiz_id} (${activeQuiz.week_range})`,
      `คะแนนพาร์ตปรนัยที่เว็บตรวจแล้ว: พาร์ต 2 ได้ ${part2Correct}/${p2List.length} | พาร์ต 3 ได้ ${part3Correct}/${p3List.length} (รวม ${totalAutoCorrect}/${totalAutoQuestions})`,
      ``,
      `--- คำตอบพาร์ต 1: แปลไทยเป็นจีน (${p1List.length} ข้อ) ---`,
      ...p1Lines,
      ``,
      `--- คำตอบพาร์ต 4: ถาม-ตอบสถานการณ์จริง (${p4List.length} ข้อ) ---`,
      ...p4Lines,
      ``,
      `ช่วยตรวจให้คะแนนพาร์ต 1 และพาร์ต 4 แบบละเอียด รวมคะแนนสุทธิทั้งฉบับ และอัปเดตลง study-log.md ให้ด้วยครับ`,
    ].join('\n');

    await navigator.clipboard.writeText(submission);
    onCopySuccess('คัดลอกกระดาษคำตอบแล้ว นำไปวางส่งในแชทเพื่อให้ครูตรวจได้เลย!');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* แถบเลือกชุดข้อสอบ */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200/80 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <select
            value={activeQuiz.quiz_id}
            onChange={(e) => {
              setSelectedQuizId(e.target.value);
              setGraded(false);
            }}
            className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs sm:text-sm font-medium text-zinc-900 focus:border-zinc-400 focus:outline-none"
          >
            {quizzes.map((q) => (
              <option key={q.quiz_id} value={q.quiz_id}>
                {q.quiz_id} · {q.week_range}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleCopyWeakWords()}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-2 text-xs text-zinc-600 hover:border-zinc-400 hover:text-zinc-900"
          >
            <Copy strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>คัดลอกคำลืมบ่อย</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void onDeleteQuiz(activeQuiz.quiz_id)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 text-zinc-400 hover:border-rose-200 hover:text-rose-600"
          title="ลบชุดข้อสอบนี้"
        >
          <Trash2 strokeWidth={1.5} className="h-4 w-4" />
        </button>
      </div>

      {/* พาร์ต 1: แปลไทยเป็นจีน */}
      {p1List.length > 0 && (
        <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 sm:p-7 space-y-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Part 1 · แชทตรวจละเอียด
            </div>
            <h2 className="text-base font-semibold text-zinc-900">แปลประโยคภาษาไทยเป็นภาษาจีน</h2>
          </div>

          <div className="space-y-4">
            {p1List.map((q, idx) => (
              <div key={q.q_id} className="space-y-2 border-t border-zinc-100 pt-4 first:border-t-0 first:pt-0">
                <div className="text-sm font-medium text-zinc-900">
                  {idx + 1}. {q.thai_prompt}
                </div>
                {q.hint_words && q.hint_words.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-xs text-zinc-500">
                    <span>คำใบ้:</span>
                    {q.hint_words.map((hw) => (
                      <span key={hw} className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-700">
                        {hw}
                      </span>
                    ))}
                  </div>
                )}
                <input
                  type="text"
                  value={part1Answers[q.q_id] ?? ''}
                  onChange={(e) =>
                    setPart1Answers((prev) => ({ ...prev, [q.q_id]: e.target.value }))
                  }
                  placeholder="พิมพ์ประโยคภาษาจีน (หรือพินอิน) ที่นี่..."
                  className="w-full rounded-2xl border border-zinc-200 bg-zinc-50/50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* พาร์ต 2: เติมคำในช่องว่าง (เว็บตรวจทันที) */}
      {p2List.length > 0 && (
        <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 sm:p-7 space-y-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Part 2 · เว็บตรวจอัตโนมัติ
            </div>
            <h2 className="text-base font-semibold text-zinc-900">เลือกคำเติมในช่องว่างให้ถูกต้อง</h2>
          </div>

          <div className="space-y-5">
            {p2List.map((q, idx) => {
              const chosen = part2Choices[q.q_id];
              return (
                <div
                  key={q.q_id}
                  className="space-y-2.5 border-t border-zinc-100 pt-4 first:border-t-0 first:pt-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-sm sm:text-base font-medium text-zinc-900">
                        {idx + 1}. {q.sentence_with_blank}
                      </div>
                      {prefs.show_pinyin && q.pinyin_hint && (
                        <div className="text-xs text-zinc-400">{q.pinyin_hint}</div>
                      )}
                      {prefs.show_meaning && q.meaning_hint && (
                        <div className="text-xs text-zinc-500">{q.meaning_hint}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        speakChinese(q.sentence_with_blank.replace(/_+/g, ' '), {
                          rate: prefs.speech_rate,
                          voiceUri: prefs.preferred_voice_uri,
                        })
                      }
                      className="rounded-full border border-zinc-200 p-1.5 text-zinc-600 hover:border-zinc-400"
                    >
                      <Volume2 strokeWidth={1.5} className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {q.options.map((opt, optIdx) => {
                      const isSelected = chosen === optIdx;
                      const isRight = q.answer_index === optIdx;
                      let style = 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400';
                      if (graded) {
                        if (isRight) style = 'border-emerald-600 bg-emerald-50 text-emerald-900 font-semibold';
                        else if (isSelected) style = 'border-rose-500 bg-rose-50 text-rose-800';
                      } else if (isSelected) {
                        style = 'border-zinc-900 bg-zinc-900 text-white';
                      }

                      return (
                        <button
                          key={`${q.q_id}-${optIdx}`}
                          type="button"
                          onClick={() =>
                            setPart2Choices((prev) => ({ ...prev, [q.q_id]: optIdx }))
                          }
                          className={`rounded-2xl border px-3 py-2 text-xs sm:text-sm transition ${style}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {graded && q.explanation && (
                    <p className="text-xs text-zinc-600 bg-zinc-50 rounded-xl px-3 py-2">
                      เฉลย: <strong className="text-zinc-900">{q.options[q.answer_index]}</strong> —{' '}
                      {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* พาร์ต 3: เปรียบเทียบคำใกล้เคียง/ตรงข้าม (เว็บตรวจทันที) */}
      {p3List.length > 0 && (
        <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 sm:p-7 space-y-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Part 3 · เว็บตรวจอัตโนมัติ
            </div>
            <h2 className="text-base font-semibold text-zinc-900">เปรียบเทียบคำใกล้เคียงและคำตรงข้าม</h2>
          </div>

          <div className="space-y-5">
            {p3List.map((q, idx) => {
              const chosen = part3Choices[q.q_id];
              return (
                <div
                  key={q.q_id}
                  className="space-y-2.5 border-t border-zinc-100 pt-4 first:border-t-0 first:pt-0"
                >
                  <div className="text-sm font-medium text-zinc-900">
                    {idx + 1}. {q.question}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {q.options.map((opt, optIdx) => {
                      const isSelected = chosen === optIdx;
                      const isRight = q.answer_index === optIdx;
                      let style = 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400';
                      if (graded) {
                        if (isRight) style = 'border-emerald-600 bg-emerald-50 text-emerald-900 font-semibold';
                        else if (isSelected) style = 'border-rose-500 bg-rose-50 text-rose-800';
                      } else if (isSelected) {
                        style = 'border-zinc-900 bg-zinc-900 text-white';
                      }

                      return (
                        <button
                          key={`${q.q_id}-${optIdx}`}
                          type="button"
                          onClick={() =>
                            setPart3Choices((prev) => ({ ...prev, [q.q_id]: optIdx }))
                          }
                          className={`rounded-2xl border px-3 py-2 text-xs sm:text-sm transition ${style}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {graded && q.explanation && (
                    <p className="text-xs text-zinc-600 bg-zinc-50 rounded-xl px-3 py-2">
                      เฉลย: <strong className="text-zinc-900">{q.options[q.answer_index]}</strong> —{' '}
                      {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* พาร์ต 4: ถาม-ตอบสถานการณ์จริง */}
      {p4List.length > 0 && (
        <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 sm:p-7 space-y-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Part 4 · ฟังคำถามแล้วพิมพ์ตอบส่งแชทตรวจ
            </div>
            <h2 className="text-base font-semibold text-zinc-900">ถาม-ตอบสถานการณ์จริง (Roleplay Q&amp;A)</h2>
          </div>

          <div className="space-y-5">
            {p4List.map((q, idx) => (
              <div
                key={q.q_id}
                className="space-y-2.5 border-t border-zinc-100 pt-4 first:border-t-0 first:pt-0"
              >
                <div className="text-xs text-zinc-500">
                  ข้อ {idx + 1} · สถานการณ์: {q.scenario}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-50 p-3.5">
                  <div className="space-y-0.5">
                    {!prefs.blind_listening ? (
                      <>
                        <div className="text-base font-medium text-zinc-900">{q.question.hanzi}</div>
                        {prefs.show_pinyin && q.question.pinyin && (
                          <div className="text-xs text-zinc-500">{q.question.pinyin}</div>
                        )}
                        {prefs.show_meaning && q.question.meaning && (
                          <div className="text-xs text-zinc-500">{q.question.meaning}</div>
                        )}
                      </>
                    ) : (
                      <div className="text-xs text-zinc-500">โหมดฟังล้วน · กดฟังเสียงคำถามด้านขวา</div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        speakChinese(q.question.hanzi, {
                          rate: prefs.speech_rate,
                          voiceUri: prefs.preferred_voice_uri,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:border-zinc-400"
                    >
                      <Volume2 strokeWidth={1.5} className="h-3.5 w-3.5" />
                      <span>ฟังคำถาม</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        speakChinese(q.question.hanzi, {
                          rate: 0.65,
                          voiceUri: prefs.preferred_voice_uri,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 hover:border-zinc-400"
                    >
                      <Turtle strokeWidth={1.5} className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={part4Answers[q.q_id] ?? ''}
                  onChange={(e) =>
                    setPart4Answers((prev) => ({ ...prev, [q.q_id]: e.target.value }))
                  }
                  placeholder="พิมพ์คำตอบภาษาจีนของคุณที่นี่..."
                  className="w-full rounded-2xl border border-zinc-200 bg-zinc-50/50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* แถบสรุปผลและส่งตรวจท้ายหน้า */}
      <div className="rounded-3xl border border-zinc-200 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-zinc-900">
            {graded
              ? `คะแนนพาร์ต 2–3 ของคุณ: ${totalAutoCorrect} / ${totalAutoQuestions} คะแนน`
              : 'ทำข้อสอบครบแล้ว กดตรวจพาร์ต 2–3 และคัดลอกส่งแชทตรวจพาร์ตเขียนได้เลย'}
          </div>
          <div className="text-xs text-zinc-500">
            ระบบจะแนบคะแนนพาร์ต 2–3 พร้อมคำตอบพาร์ต 1 และ 4 เข้าคลิปบอร์ดให้อัตโนมัติ
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGraded(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 py-2.5 text-xs font-medium text-zinc-800 hover:border-zinc-900"
          >
            <Check strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>ตรวจพาร์ต 2–3</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopySubmissionForChat()}
            className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <Copy strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>คัดลอกคำตอบทั้งหมดส่งแชทตรวจ</span>
          </button>
        </div>
      </div>
    </div>
  );
}
