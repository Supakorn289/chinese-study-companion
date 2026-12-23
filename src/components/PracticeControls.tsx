import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Check,
  Mic,
  Play,
  Square,
  Turtle,
  Volume2,
} from 'lucide-react';
import {
  evaluateSpokenMatch,
  isSttSupported,
  speakChinese,
  startAudioRecording,
  startChineseStt,
} from '../lib/audio';

interface PracticeControlsProps {
  targetHanzi: string;
  speechRate: number;
  voiceUri: string;
}

export function PracticeControls({
  targetHanzi,
  speechRate,
  voiceUri,
}: PracticeControlsProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [isListeningStt, setIsListeningStt] = useState(false);
  const [sttResult, setSttResult] = useState<{ text: string; score: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopRecorderRef = useRef<(() => Promise<string>) | null>(null);
  const stopSttRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const handleToggleRecord = async () => {
    setErrorMsg(null);
    if (isRecording && stopRecorderRef.current) {
      const url = await stopRecorderRef.current();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(url);
      setIsRecording(false);
      stopRecorderRef.current = null;
      return;
    }

    try {
      const session = await startAudioRecording();
      stopRecorderRef.current = session.stop;
      setIsRecording(true);
    } catch {
      setErrorMsg('กรุณาอนุญาตการใช้ไมโครโฟนบนเบราว์เซอร์');
    }
  };

  const handlePlayRecorded = () => {
    if (!recordedUrl) return;
    const audio = new Audio(recordedUrl);
    void audio.play();
  };

  const handleToggleStt = () => {
    setErrorMsg(null);
    if (isListeningStt && stopSttRef.current) {
      stopSttRef.current();
      setIsListeningStt(false);
      return;
    }

    setSttResult(null);
    setIsListeningStt(true);
    stopSttRef.current = startChineseStt({
      onResult: (spoken) => {
        const res = evaluateSpokenMatch(targetHanzi, spoken);
        setSttResult({ text: res.cleanSpoken, score: res.score });
      },
      onError: (msg) => setErrorMsg(msg),
      onEnd: () => setIsListeningStt(false),
    });
  };

  const pillBase =
    'inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition active:scale-[0.98]';

  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => speakChinese(targetHanzi, { rate: speechRate, voiceUri })}
          className={`${pillBase} border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400`}
        >
          <Volume2 strokeWidth={1.5} className="h-3.5 w-3.5" />
          <span>ฟัง</span>
        </button>

        <button
          type="button"
          onClick={() => speakChinese(targetHanzi, { rate: 0.65, voiceUri })}
          className={`${pillBase} border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-900`}
        >
          <Turtle strokeWidth={1.5} className="h-3.5 w-3.5" />
          <span>ช้า</span>
        </button>

        <button
          type="button"
          onClick={() => void handleToggleRecord()}
          className={`${pillBase} ${
            isRecording
              ? 'border-zinc-900 bg-zinc-900 text-white'
              : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-900'
          }`}
        >
          {isRecording ? (
            <>
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
              <Square strokeWidth={1.5} className="h-3 w-3" />
              <span>หยุด</span>
            </>
          ) : (
            <>
              <Mic strokeWidth={1.5} className="h-3.5 w-3.5" />
              <span>เทียบเสียง</span>
            </>
          )}
        </button>

        {recordedUrl && !isRecording && (
          <button
            type="button"
            onClick={handlePlayRecorded}
            className={`${pillBase} border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200`}
          >
            <Play strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>เสียงฉัน</span>
          </button>
        )}

        {isSttSupported() && (
          <button
            type="button"
            onClick={handleToggleStt}
            className={`${pillBase} ${
              isListeningStt
                ? 'border-zinc-900 bg-zinc-900 text-white'
                : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-900'
            }`}
          >
            <AudioLines strokeWidth={1.5} className="h-3.5 w-3.5" />
            <span>{isListeningStt ? 'กำลังฟัง...' : 'ตรวจพูด'}</span>
          </button>
        )}
      </div>

      {sttResult && (
        <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs text-zinc-700">
          {sttResult.score >= 80 ? (
            <Check strokeWidth={1.5} className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <AlertCircle strokeWidth={1.5} className="h-3.5 w-3.5 text-amber-600" />
          )}
          <span>
            ได้ยินว่า <strong className="font-semibold text-zinc-900">{sttResult.text}</strong> ·{' '}
            {sttResult.score}%
          </span>
        </div>
      )}

      {errorMsg && <p className="text-xs text-rose-600">{errorMsg}</p>}
    </div>
  );
}
