import { useEffect, useRef, useState } from "react";

export function useSerinVoice(options: {
  enabled: boolean;
  turnId: string;
  textToSpeak: string;
}) {
  const { enabled, turnId, textToSpeak } = options;
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState(false);
  const [isVoiceLoading, setIsVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playTokenRef = useRef(0);
  const lastSpokenIdRef = useRef<string | null>(null);
  const pendingGesturePlayRef = useRef<(() => void) | null>(null);

  const clearPendingGestureListener = () => {
    if (pendingGesturePlayRef.current) {
      window.removeEventListener("pointerdown", pendingGesturePlayRef.current, true);
      window.removeEventListener("keydown", pendingGesturePlayRef.current, true);
      pendingGesturePlayRef.current = null;
    }
  };

  const stopActiveVoice = () => {
    playTokenRef.current += 1;
    clearPendingGestureListener();
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      const oldAudio = audioRef.current;
      audioRef.current = null;
      oldAudio.onplay = null;
      oldAudio.onended = null;
      oldAudio.onerror = null;
      try {
        oldAudio.pause();
        oldAudio.removeAttribute("src");
        oldAudio.load();
      } catch {
        // Ignore teardown errors
      }
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsVoiceSpeaking(false);
    setIsVoiceLoading(false);
  };

  useEffect(() => {
    if (!enabled) {
      lastSpokenIdRef.current = null;
      stopActiveVoice();
      setVoiceError(null);
      return;
    }
    if (turnId === lastSpokenIdRef.current) return;
    const clean = textToSpeak.trim();
    if (!clean) return;

    lastSpokenIdRef.current = turnId;
    stopActiveVoice();
    const myToken = playTokenRef.current;
    setVoiceError(null);
    setIsVoiceLoading(true);

    const controller = new AbortController();
    ttsAbortRef.current = controller;

    (async () => {
      try {
        type TtsPayload = { audioBase64?: string; mimeType?: string; error?: string };
        let data: TtsPayload | null = null;
        let res: Response | null = null;

        for (let attempt = 0; attempt < 2; attempt++) {
          if (attempt > 0) {
            await new Promise((r) => setTimeout(r, 1100));
          }
          if (controller.signal.aborted || playTokenRef.current !== myToken) return;
          res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: clean }),
            signal: controller.signal,
          });
          const rawBody = await res.text();
          try {
            data = rawBody ? (JSON.parse(rawBody) as TtsPayload) : null;
          } catch {
            data = null;
          }
          if (res.ok && data?.audioBase64) break;
          if (res.status !== 429 && res.status !== 502 && res.status !== 503 && res.status !== 504 && res.status !== 500) break;
        }

        if (controller.signal.aborted || playTokenRef.current !== myToken) return;
        if (!res?.ok || !data?.audioBase64) {
          throw new Error(data?.error || "음성 생성에 잠시 문제가 있습니다.");
        }

        const binStr = atob(data.audioBase64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: data.mimeType || "audio/wav" });
        const blobUrl = URL.createObjectURL(blob);

        if (controller.signal.aborted || playTokenRef.current !== myToken) {
          URL.revokeObjectURL(blobUrl);
          return;
        }

        audioUrlRef.current = blobUrl;
        const audio = new Audio(blobUrl);
        audioRef.current = audio;

        audio.onplay = () => {
          if (playTokenRef.current !== myToken) return;
          setVoiceError(null);
          setIsVoiceLoading(false);
          setIsVoiceSpeaking(true);
        };
        audio.onended = () => {
          if (playTokenRef.current !== myToken) return;
          setIsVoiceSpeaking(false);
          if (audioUrlRef.current === blobUrl) {
            URL.revokeObjectURL(blobUrl);
            audioUrlRef.current = null;
          }
        };
        audio.onerror = () => {
          if (playTokenRef.current !== myToken) return;
          setIsVoiceLoading(false);
          setIsVoiceSpeaking(false);
        };

        try {
          await audio.play();
        } catch (playErr) {
          if (playTokenRef.current !== myToken) return;
          const errName = (playErr as Error)?.name;
          if (errName === "AbortError") return;
          if (errName === "NotAllowedError") {
            setIsVoiceLoading(false);
            setIsVoiceSpeaking(false);
            setVoiceError("화면을 터치하면 세린의 음성이 바로 들려요.");
            const resumeOnGesture = () => {
              clearPendingGestureListener();
              if (playTokenRef.current !== myToken || audioRef.current !== audio) return;
              setVoiceError(null);
              void audio.play().catch(() => {});
            };
            pendingGesturePlayRef.current = resumeOnGesture;
            window.addEventListener("pointerdown", resumeOnGesture, true);
            window.addEventListener("keydown", resumeOnGesture, true);
            return;
          }
          throw playErr;
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || playTokenRef.current !== myToken) return;
        lastSpokenIdRef.current = null;
        setIsVoiceLoading(false);
        setIsVoiceSpeaking(false);
        setVoiceError(err instanceof Error ? err.message : "음성 재생에 실패했습니다.");
      }
    })();
  }, [enabled, turnId, textToSpeak]);

  useEffect(() => {
    return () => {
      stopActiveVoice();
    };
  }, []);

  return { isVoiceSpeaking, isVoiceLoading, voiceError };
}
