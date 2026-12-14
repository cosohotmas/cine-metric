import React, { useState } from "react";
import { Film, Tv } from "lucide-react";

interface PosterImageProps {
  title: string;
  originalTitle?: string;
  type: "영화" | "OTT 시리즈";
  genre: string;
  year: number;
  posterUrl?: string;
  posterLicenseNote?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
  theme?: "paper" | "studio";
  cleanOverlay?: boolean;
}

const GENRE_ACCENTS: Record<string, { bg: string; darkBg: string; glow: string }> = {
  "스릴러·오컬트": {
    bg: "from-[#F9ECE3] via-[#F5ECE6] to-[#EDE5EB]",
    darkBg: "from-[#2A1C24] via-[#1E151B] to-[#171116]",
    glow: "rgba(224, 100, 123, 0.22)",
  },
  "범죄·액션": {
    bg: "from-[#FEF4EF] via-[#F9ECE3] to-[#F4DFD5]",
    darkBg: "from-[#2D1C1A] via-[#201416] to-[#171116]",
    glow: "rgba(240, 148, 114, 0.24)",
  },
  "로맨스·코미디": {
    bg: "from-[#FDF3F5] via-[#FCEEEF] to-[#F9ECE3]",
    darkBg: "from-[#301B24] via-[#22141B] to-[#171116]",
    glow: "rgba(224, 100, 123, 0.25)",
  },
  "드라마·휴먼": {
    bg: "from-[#FBF7F2] via-[#F4ECE4] to-[#EFE5DE]",
    darkBg: "from-[#291F1B] via-[#1E1615] to-[#171116]",
    glow: "rgba(240, 168, 114, 0.2)",
  },
  "판타지·SF": {
    bg: "from-[#F2F5FA] via-[#F5ECE6] to-[#F9ECE3]",
    darkBg: "from-[#1D2230] via-[#191620] to-[#141016]",
    glow: "rgba(148, 168, 224, 0.22)",
  },
  "서바이벌·예능": {
    bg: "from-[#FEF9EE] via-[#FBF6F0] to-[#F4DFD5]",
    darkBg: "from-[#2C2119] via-[#1F1614] to-[#171116]",
    glow: "rgba(240, 148, 114, 0.24)",
  },
};

export const PosterImage: React.FC<PosterImageProps> = ({
  title,
  originalTitle,
  type,
  genre,
  year,
  posterUrl,
  posterLicenseNote,
  className = "",
  size = "md",
  theme = "paper",
  cleanOverlay = false,
}) => {
  const [hasError, setHasError] = useState(false);
  const isStudio = theme === "studio";
  const accent = GENRE_ACCENTS[genre] ?? {
    bg: "from-[#FBF7F2] via-[#F9ECE3] to-[#F4DFD5]",
    darkBg: "from-[#281B21] via-[#1D1418] to-[#171116]",
    glow: "rgba(240, 148, 114, 0.18)",
  };

  const showImg = Boolean(posterUrl) && !hasError;

  return (
    <div
      className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl select-none ${
        isStudio
          ? "bg-[#1A1318] border border-white/[0.14]"
          : "bg-[#FBF6F0] border border-[#E8DCD4]"
      } ${className}`}
    >
      {showImg ? (
        <>
          <img
            src={posterUrl}
            alt={`${title} 공식 포스터`}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setHasError(true)}
            className="h-full w-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10 rounded-xl" />
          {!cleanOverlay && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#140E12]/80 via-[#140E12]/25 to-transparent" />
          )}
          {!cleanOverlay && posterLicenseNote && size !== "sm" && (
            <span className="pointer-events-none absolute bottom-2 right-2 text-[10px] text-[#FFFDF9]/95 font-mono-tabular tracking-tight drop-shadow">
              {posterLicenseNote}
            </span>
          )}
        </>
      ) : (
        <div
          className={`relative flex h-full w-full flex-col justify-between bg-gradient-to-br ${
            isStudio ? accent.darkBg : accent.bg
          } p-4`}
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 35%, ${accent.glow}, transparent 68%)`,
            }}
          />
          <div
            className={`relative flex items-center justify-between text-[11px] ${
              isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"
            }`}
          >
            <span className="font-mono-tabular">{year}</span>
            <span className="flex items-center gap-1">
              {type === "영화" ? <Film className="h-3 w-3" /> : <Tv className="h-3 w-3" />}
              {type}
            </span>
          </div>

          <div className="relative my-auto flex flex-col items-center text-center px-1">
            <div className={`mb-3 h-px w-10 ${isStudio ? "bg-white/20" : "bg-[#D7C4BA]"}`} />
            <p
              className={`font-display font-bold tracking-tight leading-snug ${
                isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"
              } ${size === "sm" ? "text-xs" : size === "lg" ? "text-xl" : "text-base"}`}
            >
              {title}
            </p>
            {originalTitle && size !== "sm" && (
              <p
                className={`mt-1 text-[11px] line-clamp-1 ${
                  isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"
                }`}
              >
                {originalTitle}
              </p>
            )}
            <div className={`mt-3 h-px w-10 ${isStudio ? "bg-white/20" : "bg-[#D7C4BA]"}`} />
          </div>

          <div
            className={`relative flex items-center justify-between text-[10px] ${
              isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"
            }`}
          >
            <span className="truncate">{genre}</span>
            {posterLicenseNote && (
              <span className={`shrink-0 ${isStudio ? "text-[#A8968E]" : "text-[#9C8B85]"}`}>
                {posterLicenseNote}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
