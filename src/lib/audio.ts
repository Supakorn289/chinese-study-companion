interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  length: number;
}

interface SpeechRecognitionEventLike {
  results: {
    0: SpeechRecognitionResultLike;
    length: number;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function getChineseVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  return voices.filter(
    (v) => v.lang.toLowerCase().startsWith('zh') || v.lang.toLowerCase().startsWith('cmn')
  );
}

export function speakChinese(
  text: string,
  options?: { rate?: number; voiceUri?: string }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-CN';
  utterance.rate = options?.rate ?? 1.0;

  const voices = getChineseVoices();
  if (options?.voiceUri) {
    const matched = voices.find((v) => v.voiceURI === options.voiceUri);
    if (matched) utterance.voice = matched;
  } else if (voices.length > 0) {
    const zhCn = voices.find((v) => v.lang === 'zh-CN') ?? voices[0];
    utterance.voice = zhCn;
  }

  window.speechSynthesis.speak(utterance);
}

export function isSttSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return getSpeechRecognitionCtor() !== null;
}

export function startChineseStt(callbacks: {
  onResult: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): () => void {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    callbacks.onError('เบราว์เซอร์นี้ไม่รองรับการตรวจคำพูดอัตโนมัติ แนะนำให้ใช้โหมดอัดเสียงเทียบ');
    callbacks.onEnd();
    return () => {};
  }

  const recognition = new Ctor();
  recognition.lang = 'zh-CN';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const spoken = event.results[0]?.[0]?.transcript ?? '';
    callbacks.onResult(spoken);
  };
  recognition.onerror = (event) => {
    callbacks.onError(`ฟังไม่สำเร็จ (${event.error})`);
  };
  recognition.onend = () => {
    callbacks.onEnd();
  };

  recognition.start();
  return () => recognition.stop();
}

export function evaluateSpokenMatch(target: string, spoken: string): {
  score: number;
  cleanSpoken: string;
} {
  const clean = (s: string) => s.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '').toLowerCase();
  const t = clean(target);
  const sp = clean(spoken);
  if (!t || !sp) return { score: 0, cleanSpoken: spoken };
  if (t === sp) return { score: 100, cleanSpoken: spoken };

  let matched = 0;
  for (const ch of t) {
    if (sp.includes(ch)) matched += 1;
  }
  const score = Math.round((matched / t.length) * 100);
  return { score, cleanSpoken: spoken };
}

export async function startAudioRecording(): Promise<{
  stop: () => Promise<string>;
}> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = MediaRecorder.isTypeSupported('audio/webm')
    ? 'audio/webm'
    : MediaRecorder.isTypeSupported('audio/mp4')
      ? 'audio/mp4'
      : '';

  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  recorder.start();

  return {
    stop: () =>
      new Promise<string>((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const url = URL.createObjectURL(blob);
          stream.getTracks().forEach((track) => track.stop());
          resolve(url);
        };
        recorder.stop();
      }),
  };
}
