import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Film,
  Loader2,
  MessageSquareText,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  AiAgentMessage,
  GenreOption,
  MediaItem,
  MoodOption,
  PlatformName,
  SituationOption,
} from "../types/media";
import { GENRE_OPTIONS, PLATFORM_OPTIONS, SITUATION_OPTIONS } from "../data/koreanCatalog";
import { PosterImage } from "./PosterImage";
import { AnimatedCuratorPortrait } from "./AnimatedCuratorPortrait";
import { resolveRecommendationMedia } from "../utils/resolveRecommendationItem";
import curatorNaturalYouthfulSrc from "../assets/images/curator_natural_youthful_1796988913004.jpg";
import bgVeteranImg from "../assets/images/mood_high_stakes_drama_1796883706512.jpg";
import bgRoundupImg from "../assets/images/korean_cinema_screening_hero_1796883707024.jpg";
import bgMickeyImg from "../assets/images/mood_thriller_rainy_seoul_1796883706027.jpg";
import bgConcreteImg from "../assets/images/poster_seoul_spring_1979_1796883847724.jpg";

export interface QaTurn {
  id: string;
  role: "user" | "assistant";
  mode: "recommend" | "review";
  text: string;
  message?: AiAgentMessage;
  reviewItem?: MediaItem;
  timestamp: string;
}

interface VirtualCuratorStageProps {
  agentMode: "recommend" | "review";
  onModeChange: (mode: "recommend" | "review") => void;
  mood: MoodOption;
  onMoodChange: (mood: MoodOption) => void;
  genre: GenreOption;
  onGenreChange: (genre: GenreOption) => void;
  situation: SituationOption;
  onSituationChange: (situation: SituationOption) => void;
  platform: "전체" | PlatformName;
  onPlatformChange: (platform: "전체" | PlatformName) => void;
  promptInput: string;
  onPromptInputChange: (val: string) => void;
  loading: boolean;
  error: string | null;
  qaTurns: QaTurn[];
  onAskRecommend: (customPrompt?: string, overrideMood?: MoodOption) => void;
  onAskReview: (title: string) => void;
  onResetQa: () => void;
  catalog: MediaItem[];
  comparedIds: string[];
  onToggleCompare: (id: string) => void;
  onSelectItem: (item: MediaItem) => void;
  moodSwatches: Array<{
    mood: MoodOption;
    swatchClass: string;
    studioActiveClass: string;
  }>;
}

const GUIDED_MOOD_QUESTIONS: Array<{
  mood: MoodOption;
  question: string;
  hint: string;
}> = [
  {
    mood: "짜릿한 긴장감",
    question: "긴장감 넘치고 반전 있는 스릴러 추천해줘",
    hint: "추리 · 서스펜스 · 오컬트",
  },
  {
    mood: "가볍고 유쾌한",
    question: "퇴근 후 부담 없이 웃으며 볼 작품 찾아줘",
    hint: "코미디 · 로코 · 예능",
  },
  {
    mood: "깊은 여운·감동",
    question: "인생 여운이 오래 남는 명작 알려줘",
    hint: "휴먼 드라마 · 웰메이드",
  },
  {
    mood: "통쾌한 카타르시스",
    question: "시원하게 몰입되는 액션·서바이벌 추천해줘",
    hint: "범죄 액션 · 경쟁 예능",
  },
];

const QUICK_REVIEW_TITLES = ["폭싹 속았수다", "중증외상센터", "파묘", "오징어 게임 시즌 2"];

// Best Korean & global licensed official YouTube trailers distinct from Hero scenes
const CURATOR_BG_TRAILERS = [
  {
    workTitle: "베테랑 2",
    channelLabel: "CJ ENM Movie 공식",
    youtubeId: "AzgVWj5VqzM",
    startSec: 12,
    fallbackImg: bgVeteranImg,
  },
  {
    workTitle: "범죄도시 4",
    channelLabel: "에이비오 공식",
    youtubeId: "jrQ-pInzXHE",
    startSec: 10,
    fallbackImg: bgRoundupImg,
  },
  {
    workTitle: "미키 17",
    channelLabel: "워너브라더스 코리아 공식",
    youtubeId: "MFXWhpcuIg4",
    startSec: 14,
    fallbackImg: bgMickeyImg,
  },
  {
    workTitle: "콘크리트 유토피아",
    channelLabel: "롯데엔터테인먼트 공식",
    youtubeId: "hEqcL5MjQOY",
    startSec: 15,
    fallbackImg: bgConcreteImg,
  },
];

export const VirtualCuratorStage: React.FC<VirtualCuratorStageProps> = ({
  agentMode,
  onModeChange,
  mood,
  onMoodChange,
  genre,
  onGenreChange,
  situation,
  onSituationChange,
  platform,
  onPlatformChange,
  promptInput,
  onPromptInputChange,
  loading,
  error,
  qaTurns,
  onAskRecommend,
  onAskReview,
  onResetQa,
  catalog,
  comparedIds,
  onToggleCompare,
  onSelectItem,
  moodSwatches,
}) => {
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [bgIndex, setBgIndex] = useState(0);
  const [bgLoadedId, setBgLoadedId] = useState<string | null>(null);
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState(false);
  const [isSilentAnswering, setIsSilentAnswering] = useState(false);
  const [syllablePulse] = useState(0);
  const [revealedChars, setRevealedChars] = useState(999);
  const [glidePhase, setGlidePhase] = useState({ x: 0, y: 0 });
  const feedEndRef = useRef<HTMLDivElement>(null);
  const lastSpokenIdRef = useRef<string | null>(null);
  const lastAnimatedTurnRef = useRef<string | null>(null);

  const activeTrailer = CURATOR_BG_TRAILERS[bgIndex % CURATOR_BG_TRAILERS.length];
  const trailerEmbedSrc = useMemo(() => {
    const id = activeTrailer.youtubeId;
    return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&controls=0&loop=1&playlist=${id}&start=${activeTrailer.startSec}&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3`;
  }, [activeTrailer]);

  // Rotate curated movie highlight background subtly every 32 seconds
  useEffect(() => {
    const timer = window.setInterval(() => {
      setBgIndex((i) => (i + 1) % CURATOR_BG_TRAILERS.length);
    }, 32000);
    return () => window.clearInterval(timer);
  }, []);

  const lastAssistantTurn = [...qaTurns].reverse().find((t) => t.role === "assistant");
  const avatarState: "thinking" | "speaking" | "idle" = loading
    ? "thinking"
    : isVoiceSpeaking || isSilentAnswering
    ? "speaking"
    : "idle";

  const presenterCaptionFull = useMemo(() => {
    if (loading) {
      return agentMode === "review"
        ? "관람객 리뷰와 핵심 포인트를 바로 정리하고 있어요!"
        : "지금 딱 맞는 작품을 고르고 있어요!";
    }
    if (lastAssistantTurn) {
      const raw =
        lastAssistantTurn.message?.text ||
        lastAssistantTurn.reviewItem?.criticSummary ||
        lastAssistantTurn.text;
      // Show a crisp, punchy 1-sentence subtitle instead of repeating a 4-line paragraph
      const firstSentence = raw.split(/(?<=[.!?])\s+/)[0] || raw;
      return firstSentence.length > 76 ? `${firstSentence.slice(0, 74)}…` : firstSentence;
    }
    return "안녕하세요, 세린이에요! 옆 메뉴를 누르시면 바로 추천해 드릴게요.";
  }, [loading, agentMode, lastAssistantTurn]);

  useEffect(() => {
    setRevealedChars(0);
    const total = presenterCaptionFull.length;
    if (total === 0) return;
    const timer = window.setInterval(() => {
      setRevealedChars((prev) => {
        if (prev >= total) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 2;
      });
    }, 28);
    return () => window.clearInterval(timer);
  }, [presenterCaptionFull]);

  const presenterCaptionVisible = presenterCaptionFull.slice(0, Math.max(8, revealedChars));

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [qaTurns.length, loading]);

  // Dynamic presenter motion across the screen so she feels alive & carries menus with her
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      setGlidePhase({
        x: Math.sin(t * 0.55) * 32 + Math.sin(t * 0.24) * 14,
        y: Math.sin(t * 0.85) * 7,
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!lastAssistantTurn || lastAssistantTurn.id === lastAnimatedTurnRef.current) return;
    lastAnimatedTurnRef.current = lastAssistantTurn.id;
    setIsSilentAnswering(true);
    const timer = window.setTimeout(() => setIsSilentAnswering(false), 5400);
    return () => window.clearTimeout(timer);
  }, [lastAssistantTurn]);

  const [isVoiceLoading, setIsVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playTokenRef = useRef(0);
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
        // Ignore media teardown errors
      }
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsVoiceSpeaking(false);
    setIsVoiceLoading(false);
  };

  const speakWithGeminiVoice = async (textToSpeak: string) => {
    const clean = textToSpeak.trim();
    if (!clean) return;
    stopActiveVoice();
    const myToken = playTokenRef.current;
    setVoiceError(null);
    setIsVoiceLoading(true);

    const controller = new AbortController();
    ttsAbortRef.current = controller;

    try {
      let data: { audioBase64?: string; mimeType?: string; error?: string } | null = null;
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
        data = await res.json();
        if (res.ok) break;
        if (res.status !== 429 && res.status !== 503 && res.status !== 500) break;
      }

      if (controller.signal.aborted || playTokenRef.current !== myToken) return;
      if (!res?.ok || !data?.audioBase64) {
        throw new Error(data?.error || "자연스러운 음성 생성에 잠시 문제가 있습니다.");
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
          setVoiceError("화면을 한 번 클릭하면 세린의 음성이 바로 들려요.");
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
  };

  useEffect(() => {
    if (!voiceEnabled) {
      lastSpokenIdRef.current = null;
      stopActiveVoice();
      setVoiceError(null);
      return;
    }
    const targetId = lastAssistantTurn?.id ?? "welcome-greeting";
    if (targetId === lastSpokenIdRef.current) return;

    const textToSpeak = lastAssistantTurn
      ? lastAssistantTurn.message?.text ||
        lastAssistantTurn.reviewItem?.criticSummary ||
        lastAssistantTurn.text
      : "안녕하세요, 세린이에요. 지금 끌리는 분위기나 궁금한 작품을 옆 메뉴에서 눌러보시면 바로 설명해 드릴게요.";
    if (!textToSpeak) return;

    lastSpokenIdRef.current = targetId;
    void speakWithGeminiVoice(textToSpeak);
  }, [lastAssistantTurn?.id, voiceEnabled]);

  useEffect(() => {
    return () => {
      stopActiveVoice();
    };
  }, []);

  // Larger scale & stronger dynamic X sweep across screen
  const modelBaseX = qaTurns.length > 0 ? -24 : loading ? 10 : 22;
  const modelScale = loading ? 1.1 : qaTurns.length > 0 ? 1.06 : 1.08;
  const modelTx = modelBaseX + glidePhase.x;
  const modelTy = glidePhase.y;

  const menuFollowX = modelBaseX * 0.3 + glidePhase.x * 0.35;
  const menuFollowY = glidePhase.y * 0.55;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#120D11]">
      {/* 1. Licensed Official Best-Movie YouTube Highlights Background (Distinct from Hero trailers) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={activeTrailer.fallbackImg}
          alt={activeTrailer.workTitle}
          className="absolute inset-0 h-full w-full object-cover object-center scale-105 opacity-70"
        />
        <iframe
          key={activeTrailer.youtubeId}
          src={trailerEmbedSrc}
          title={`${activeTrailer.workTitle} 공식 예고편 배경`}
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setBgLoadedId(activeTrailer.youtubeId)}
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[134%] h-[134%] border-0 transition-opacity duration-1000 ${
            bgLoadedId === activeTrailer.youtubeId ? "opacity-90" : "opacity-0"
          }`}
        />
      </div>

      {/* Cinema Atmospheric Scrim so Model & High-Contrast Glass UI Pop Cleanly */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(90deg, rgba(16, 12, 16, 0.32) 0%, rgba(16, 12, 16, 0.44) 40%, rgba(14, 10, 14, 0.78) 100%), linear-gradient(to top, rgba(14, 10, 14, 0.84) 0%, rgba(14, 10, 14, 0.16) 30%, rgba(14, 10, 14, 0.38) 100%)",
        }}
      />

      {/* 2. Large Natural Youthful Presenter Moving Across the Left/Center Stage */}
      <div
        className="pointer-events-none absolute bottom-0 left-[-2%] z-10 h-[98%] w-[54%] transition-transform duration-700 ease-out"
        style={{
          transform: `translate3d(${modelTx.toFixed(1)}px, ${modelTy.toFixed(1)}px, 0) scale(${modelScale})`,
          transformOrigin: "bottom center",
        }}
      >
        <AnimatedCuratorPortrait
          src={curatorNaturalYouthfulSrc}
          alt="세린 버추얼 시네마 큐레이터"
          avatarState={avatarState}
          isVoiceSpeaking={isVoiceSpeaking}
          syllablePulse={syllablePulse}
          mode="editorial"
        />
      </div>

      {/* 3. High-Readability Presenter Caption Bubble Moving Smoothly With Her */}
      <div
        className="pointer-events-none absolute bottom-10 left-6 z-20 max-w-[38%] rounded-2xl border border-white/25 bg-[#140F14]/92 px-4 py-3 shadow-[0_18px_42px_rgba(0,0,0,0.45)] transition-transform duration-500 ease-out"
        style={{
          transform: `translate3d(${(glidePhase.x * 0.48).toFixed(1)}px, ${(glidePhase.y * 0.35).toFixed(1)}px, 0)`,
        }}
      >
        <div className="flex items-center justify-between gap-3 text-xs mb-1">
          <span className="font-semibold text-[#F5A88C]">
            세린 · {avatarState === "thinking" ? "분석 중" : avatarState === "speaking" ? "설명 중" : "AI 큐레이터"}
          </span>
          <div className="flex items-end gap-0.5 h-3" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((barIdx) => (
              <span
                key={barIdx}
                className={`w-0.5 rounded-full ${
                  avatarState === "thinking"
                    ? "h-3 bg-[#F09472] animate-eq-bar"
                    : avatarState === "speaking"
                    ? "h-2.5 bg-[#E0647B] animate-eq-bar"
                    : "h-1 bg-white/40"
                }`}
                style={{ animationDelay: `${barIdx * 90}ms` }}
              />
            ))}
          </div>
        </div>
        <p className="font-display text-[15px] font-medium leading-snug text-[#FAF3EE] line-clamp-2">
          “{presenterCaptionVisible}”
        </p>
        {voiceError && (
          <p className="mt-1 text-xs text-[#F5A88C]">{voiceError}</p>
        )}
      </div>

      {/* 4. Top Floating Bar: Trailer Source Badge + Mode Switcher */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-2 px-6 pt-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#140F14]/88 px-3.5 py-1.5 text-xs shadow-lg">
          <Film className="h-3.5 w-3.5 text-[#F09472]" />
          <span className="font-semibold text-[#FAF3EE]">{activeTrailer.workTitle}</span>
          <span className="text-white/30" aria-hidden="true">·</span>
          <span className="text-[#C9B8B0]">{activeTrailer.channelLabel}</span>
          <button
            type="button"
            onClick={() => setBgIndex((i) => (i + 1) % CURATOR_BG_TRAILERS.length)}
            title="다른 영화 배경 영상 보기"
            className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-[#FAF3EE] hover:bg-white/20 transition-colors"
          >
            <RefreshCw className="h-2.5 w-2.5" />
            배경 전환
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors ${
              voiceEnabled
                ? "border-[#F09472]/75 bg-[#24161D]/92 text-[#FAF3EE]"
                : "border-white/25 bg-[#140F14]/88 text-[#DFD2CC] hover:text-white"
            }`}
          >
            {isVoiceLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F09472]" />
            ) : voiceEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#F09472]" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>
              {isVoiceLoading ? "목소리 준비 중" : voiceEnabled ? "세린 음성 켜짐" : "세린 음성 듣기"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="rounded-full border border-white/25 bg-[#140F14]/88 px-3 py-1.5 text-[11px] font-medium text-[#FAF3EE] hover:border-[#F09472]/75 transition-colors"
          >
            {showFilters ? "세부 조건 닫기" : `조건 · ${genre} / ${platform}`}
          </button>

          {qaTurns.length > 0 && (
            <button
              type="button"
              onClick={onResetQa}
              className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-[#140F14]/88 px-3 py-1.5 text-[11px] text-[#DFD2CC] hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              새 대화
            </button>
          )}

          <div className="flex items-center gap-1 rounded-full border border-white/25 bg-[#140F14]/88 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onModeChange("recommend")}
              className={`rounded-full px-3 py-1 font-medium transition-colors ${
                agentMode === "recommend"
                  ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                  : "text-[#DFD2CC] hover:text-white"
              }`}
            >
              1:1 취향 문답
            </button>
            <button
              type="button"
              onClick={() => onModeChange("review")}
              className={`rounded-full px-3 py-1 font-medium transition-colors ${
                agentMode === "review"
                  ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                  : "text-[#DFD2CC] hover:text-white"
              }`}
            >
              작품 리뷰 문답
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Filter Tray */}
      {showFilters && (
        <div className="relative z-30 mx-6 mt-2 flex justify-end">
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/25 bg-[#140F14]/94 p-2.5 text-xs shadow-2xl">
            <select
              value={genre}
              onChange={(e) => onGenreChange(e.target.value as GenreOption)}
              aria-label="장르 선택"
              className="rounded-lg border border-white/20 bg-[#1C141A] px-2.5 py-1.5 text-[#FAF3EE] focus:border-[#F09472] focus:outline-none"
            >
              {GENRE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <select
              value={situation}
              onChange={(e) => onSituationChange(e.target.value as SituationOption)}
              aria-label="상황 선택"
              className="rounded-lg border border-white/20 bg-[#1C141A] px-2.5 py-1.5 text-[#FAF3EE] focus:border-[#F09472] focus:outline-none"
            >
              {SITUATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <select
              value={platform}
              onChange={(e) => onPlatformChange(e.target.value as "전체" | PlatformName)}
              aria-label="플랫폼 선택"
              className="rounded-lg border border-white/20 bg-[#1C141A] px-2.5 py-1.5 text-[#FAF3EE] focus:border-[#F09472] focus:outline-none"
            >
              {PLATFORM_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* 5. High-Contrast Smoked Glass Menus & Q&A Chatbot Following Her Movement */}
      <div
        className="absolute right-5 top-14 bottom-10 left-[42%] z-20 flex flex-col justify-between gap-2.5 transition-transform duration-700 ease-out"
        style={{
          transform: `translate3d(${menuFollowX.toFixed(1)}px, ${menuFollowY.toFixed(1)}px, 0)`,
        }}
      >
        {/* Top Glass Bar: Single-Row Mood Selector + Quick Review Chips */}
        <div className="rounded-2xl border border-white/25 bg-[#140F14]/90 p-3 shadow-[0_18px_42px_rgba(0,0,0,0.42)] space-y-2 shrink-0">
          <div className="grid grid-cols-4 gap-2">
            {GUIDED_MOOD_QUESTIONS.map((item) => {
              const swatch = moodSwatches.find((m) => m.mood === item.mood);
              const active = mood === item.mood;
              return (
                <button
                  key={item.mood}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    onModeChange("recommend");
                    onMoodChange(item.mood);
                    onAskRecommend(item.question, item.mood);
                  }}
                  title={item.question}
                  className={`group flex items-center justify-between gap-1.5 rounded-full border px-3 py-2 text-left text-[13px] transition-all ${
                    active
                      ? swatch?.studioActiveClass ??
                        "border-[#F09472]/75 bg-[#F09472]/20 text-white font-semibold"
                      : "border-white/20 bg-white/[0.07] text-[#FAF3EE] hover:border-[#F09472]/65 hover:bg-white/[0.14]"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate font-medium">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${swatch?.swatchClass ?? "bg-[#F09472]"}`}
                    />
                    <span className="truncate">{item.mood}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[#C9B8B0] font-medium mr-1">리뷰 바로 묻기:</span>
            {QUICK_REVIEW_TITLES.map((title) => (
              <button
                key={title}
                type="button"
                disabled={loading}
                onClick={() => onAskReview(title)}
                className="rounded-full border border-white/20 bg-white/[0.07] px-3 py-1 text-[#FAF3EE] hover:border-[#F09472]/75 hover:bg-white/[0.15] transition-colors"
              >
                {title}
              </button>
            ))}
          </div>
        </div>

        {/* High-Readability Glass Q&A Stream */}
        <div
          data-wall-scroll="true"
          data-no-pan="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 space-y-3"
        >
          {qaTurns.length === 0 && !loading && (
            <div className="rounded-2xl border border-white/25 bg-[#140F14]/90 p-5 shadow-[0_18px_42px_rgba(0,0,0,0.42)] space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#F5A88C] text-sm">
                  <MessageSquareText className="h-4 w-4" />
                  지금 끌리는 질문을 눌러보세요
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {GUIDED_MOOD_QUESTIONS.slice(0, 2).map((item) => (
                  <button
                    key={item.mood}
                    type="button"
                    onClick={() => {
                      onModeChange("recommend");
                      onMoodChange(item.mood);
                      onAskRecommend(item.question, item.mood);
                    }}
                    className="group rounded-xl border border-white/15 bg-white/[0.06] p-3.5 text-left hover:border-[#F09472]/65 hover:bg-white/[0.12] transition-all"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[#F5A88C]">
                      <span>{item.mood}</span>
                      <ArrowRight className="h-3.5 w-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div className="mt-1.5 text-[15px] font-bold text-[#FAF3EE] leading-snug">
                      “{item.question}”
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {qaTurns.map((turn) =>
            turn.role === "user" ? (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-[78%] rounded-2xl rounded-tr-sm border border-[#F09472]/60 bg-[#3B1B26]/94 px-4 py-2.5 text-[15px] font-medium text-[#FAF3EE] shadow-lg">
                  <p className="leading-snug">{turn.text}</p>
                </div>
              </div>
            ) : (
              <div key={turn.id} className="flex justify-start">
                <div className="w-full rounded-2xl rounded-tl-sm border border-white/25 bg-[#140F14]/94 p-4 space-y-3 shadow-[0_18px_42px_rgba(0,0,0,0.45)]">
                  {turn.message && (
                    <>
                      <p className="font-display text-[15px] font-medium leading-snug text-[#FAF3EE] line-clamp-2">
                        “{turn.message.text}”
                      </p>
                      {turn.message.crossCheckSummary && (
                        <div className="text-[11px] font-mono-tabular text-[#7DD3FC] truncate">
                          {turn.message.crossCheckSummary}
                        </div>
                      )}

                      {turn.message.recommendations && turn.message.recommendations.length > 0 && (
                        <div className="grid grid-cols-2 gap-2.5">
                          {turn.message.recommendations.slice(0, 10).map((rec, idx) => {
                            const { matched, resolved } = resolveRecommendationMedia(
                              rec,
                              catalog,
                              idx
                            );
                            const isCompared = matched ? comparedIds.includes(matched.id) : false;
                            return (
                              <div
                                key={idx}
                                className="flex flex-col justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.06] p-3 hover:border-[#F09472]/60 transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => onSelectItem(resolved)}
                                  className="flex w-full gap-3 text-left cursor-pointer group"
                                >
                                  <div className="w-[70px] shrink-0">
                                    <PosterImage
                                      theme="studio"
                                      title={rec.title}
                                      type={rec.type === "영화" ? "영화" : "OTT 시리즈"}
                                      genre={rec.genre}
                                      year={rec.year ?? 2025}
                                      posterUrl={resolved.posterUrl}
                                      cleanOverlay
                                      size="sm"
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="text-[#C9B8B0] font-medium truncate">
                                        <span className="font-mono-tabular font-bold text-[#F5A88C] mr-1">
                                          TOP {idx + 1}
                                        </span>
                                        {rec.platform}
                                      </span>
                                      <span className="font-mono-tabular font-bold text-[#F5A88C]">
                                        {rec.matchPercent}%
                                      </span>
                                    </div>
                                    <div className="mt-0.5 font-display text-base font-bold text-[#FAF3EE] truncate group-hover:text-[#F5A88C] transition-colors">
                                      {rec.title}
                                    </div>
                                    <p className="mt-1 text-xs text-[#E2D6D0] line-clamp-2">
                                      {rec.highlightPoint || rec.matchReason}
                                    </p>
                                    {(rec.sourceSummary || rec.crossCheckStatus || resolved.sourceSummary) && (
                                      <div className="mt-1 text-[10px] font-mono-tabular text-[#7DD3FC] truncate">
                                        {rec.crossCheckStatus ? `${rec.crossCheckStatus} · ` : ""}
                                        {rec.sourceSummary || resolved.sourceSummary}
                                      </div>
                                    )}
                                  </div>
                                </button>
                                <div className="flex items-center gap-3 border-t border-white/10 pt-2 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => onAskReview(rec.title)}
                                    className="text-[#93B4E2] font-semibold hover:underline"
                                  >
                                    리뷰
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onSelectItem(resolved)}
                                    className="text-[#DFD2CC] hover:text-white"
                                  >
                                    상세
                                  </button>
                                  {matched && (
                                    <button
                                      type="button"
                                      onClick={() => onToggleCompare(matched.id)}
                                      className="inline-flex items-center gap-0.5 text-[#F5A88C] font-medium hover:text-white"
                                    >
                                      {isCompared ? (
                                        <Check className="h-3.5 w-3.5" />
                                      ) : (
                                        <Plus className="h-3.5 w-3.5" />
                                      )}
                                      {isCompared ? "비교중" : "비교"}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}

                  {turn.reviewItem && (
                    <div className="space-y-3">
                      <div className="flex gap-4">
                        <div className="w-20 shrink-0">
                          <PosterImage
                            theme="studio"
                            title={turn.reviewItem.title}
                            type={turn.reviewItem.type}
                            genre={turn.reviewItem.genre}
                            year={turn.reviewItem.year}
                            posterUrl={turn.reviewItem.posterUrl}
                            cleanOverlay
                            size="sm"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display text-lg font-bold text-[#FAF3EE] truncate">
                              {turn.reviewItem.title}
                            </h3>
                            <span className="font-mono-tabular text-base font-bold text-[#F5A88C] shrink-0">
                              재미 {turn.reviewItem.funScore}점
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs font-mono-tabular text-[#C9B8B0] truncate">
                            {turn.reviewItem.viewershipMetric}
                          </div>
                          <p className="mt-1.5 text-[13px] text-[#E8DDD6] leading-snug line-clamp-2">
                            {turn.reviewItem.criticSummary}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            {turn.reviewItem.pros[0] && (
                              <span className="text-[#88D49E] font-medium line-clamp-1">
                                + {turn.reviewItem.pros[0]}
                              </span>
                            )}
                          </div>
                          {(turn.reviewItem.sourceSummary || turn.reviewItem.verifiedAt) && (
                            <div className="mt-1 text-[11px] font-mono-tabular text-[#7DD3FC] truncate">
                              출처: {turn.reviewItem.sourceSummary || "CineMetric 사실 DB"}
                              {turn.reviewItem.verifiedAt ? ` · ${turn.reviewItem.verifiedAt}` : ""}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            onAskRecommend(
                              `${turn.reviewItem?.title}처럼 몰입감 높고 비슷한 결의 작품 추천해줘`
                            )
                          }
                          className="font-medium text-[#F5A88C] hover:underline"
                        >
                          비슷한 작품 추천 →
                        </button>
                        <button
                          type="button"
                          onClick={() => turn.reviewItem && onSelectItem(turn.reviewItem)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/45 bg-[#38BDF8]/12 px-3 py-1 text-[11px] font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/22 hover:text-white transition-all"
                        >
                          <Radar className="h-3.5 w-3.5" />
                          전체 리뷰·레이더 열기
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-tl-sm border border-[#F09472]/50 bg-[#140F14]/92 px-4 py-2.5 text-xs text-[#FAF3EE] shadow-lg">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F09472]" />
                <span>세린이 작품 데이터와 관람평을 정리해 설명을 준비하고 있습니다...</span>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#E0647B]/60 bg-[#2A121A]/92 px-4 py-2.5 text-xs text-[#FCD8DF]">
              {error}
            </div>
          )}

          <div ref={feedEndRef} />
        </div>

        {/* Bottom High-Contrast Glass Input Capsule */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (agentMode === "recommend") onAskRecommend();
            else onAskReview(promptInput);
          }}
          className="flex items-center gap-2.5 rounded-full border border-white/25 bg-[#140F14]/90 px-4 py-2 shadow-[0_14px_34px_rgba(0,0,0,0.42)] shrink-0"
        >
          {agentMode === "review" ? (
            <Search className="h-4 w-4 text-[#C9B8B0] shrink-0" />
          ) : (
            <Sparkles className="h-4 w-4 text-[#F09472] shrink-0" />
          )}
          <input
            type="text"
            value={promptInput}
            onChange={(e) => onPromptInputChange(e.target.value)}
            placeholder={
              agentMode === "recommend"
                ? "세린에게 편하게 질문하세요 (예: 비 오는 밤 몰입되는 스릴러 뭐가 좋아?)"
                : "평점·호불호가 궁금한 작품 제목을 물어보세요 (예: 폭싹 속았수다, 미키 17)"
            }
            className="flex-1 bg-transparent py-1 text-sm text-[#FAF3EE] placeholder:text-[#9A8880] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] hover:brightness-110 px-4 py-1.5 text-xs font-semibold text-white transition-all shrink-0 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : agentMode === "recommend" ? (
              <Send className="h-3.5 w-3.5" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            {loading ? "설명 중" : agentMode === "recommend" ? "질문하기" : "리뷰 묻기"}
          </button>
        </form>
      </div>
    </div>
  );
};
