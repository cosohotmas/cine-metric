import type {
  AiRecommendationCard,
  GenreOption,
  MediaItem,
  MoodOption,
  PlatformName,
  SituationOption,
} from "../types/media";

const VALID_GENRES: Exclude<GenreOption, "전체">[] = [
  "범죄·액션",
  "스릴러·오컬트",
  "드라마·휴먼",
  "로맨스·코미디",
  "판타지·SF",
  "서바이벌·예능",
];

const VALID_PLATFORMS: PlatformName[] = [
  "극장",
  "Netflix",
  "TVING",
  "Coupang Play",
  "Disney+",
  "Wavve",
];

function normalizeTitleKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s·:\-!?,.()[\]'"‘’“”]/g, "");
}

function mapGenre(raw?: string): Exclude<GenreOption, "전체"> {
  const s = (raw ?? "").toLowerCase();
  for (const g of VALID_GENRES) {
    if (s === g.toLowerCase()) return g;
  }
  if (/스릴러|오컬트|공포|미스터리|호러/.test(s)) return "스릴러·오컬트";
  if (/범죄|액션|느와르|첩보/.test(s)) return "범죄·액션";
  if (/로맨스|코미디|멜로|로코|유쾌/.test(s)) return "로맨스·코미디";
  if (/판타지|sf|sci-fi|애니|사극/.test(s)) return "판타지·SF";
  if (/서바이벌|예능|다큐|리얼/.test(s)) return "서바이벌·예능";
  return "드라마·휴먼";
}

function mapPlatforms(raw?: string): PlatformName[] {
  const s = (raw ?? "").toLowerCase();
  const matched = VALID_PLATFORMS.filter((p) => {
    const lp = p.toLowerCase();
    return s.includes(lp) || (p === "극장" && /박스오피스|영화관|개봉/.test(s));
  });
  return matched.length > 0 ? matched : ["Netflix"];
}

export function resolveRecommendationMedia(
  rec: AiRecommendationCard,
  catalog: MediaItem[],
  fallbackIndex = 0
): { matched?: MediaItem; resolved: MediaItem } {
  const recKey = normalizeTitleKey(rec.title);

  const matched =
    catalog.find((c) => normalizeTitleKey(c.title) === recKey) ??
    catalog.find((c) => {
      const catKey = normalizeTitleKey(c.title);
      return (
        recKey.length >= 2 &&
        catKey.length >= 2 &&
        (catKey.includes(recKey) || recKey.includes(catKey))
      );
    });

  if (matched) {
    const mergedRefs =
      rec.evidenceRefs && rec.evidenceRefs.length > 0
        ? rec.evidenceRefs
        : matched.evidenceRefs;
    const resolved: MediaItem = {
      ...matched,
      posterUrl: matched.posterUrl || rec.posterUrl,
      posterLicenseNote: matched.posterLicenseNote || rec.posterLicenseNote,
      platforms:
        rec.platforms && rec.platforms.length > 0
          ? Array.from(new Set<PlatformName>([...matched.platforms, ...rec.platforms]))
          : matched.platforms,
      sourceSummary: rec.sourceSummary || matched.sourceSummary,
      verifiedAt: rec.verifiedAt || matched.verifiedAt,
      ...(mergedRefs ? { evidenceRefs: mergedRefs } : {}),
    };
    return { matched, resolved };
  }

  const funScore = Math.max(70, Math.min(99, Number(rec.funScore) || Number(rec.matchPercent) || 88));
  const genre = mapGenre(rec.genre);
  const platforms = rec.platforms && rec.platforms.length > 0 ? rec.platforms : mapPlatforms(rec.platform);
  const moodTag = (rec.moodTag || "짜릿한 긴장감") as Exclude<MoodOption, "전체">;
  const situationTag = (rec.situationTag || "주말 밤 정주행") as Exclude<SituationOption, "전체">;

  const synthetic: MediaItem = {
    id: `ai-rec-${recKey || fallbackIndex}-${rec.year ?? 2025}`,
    title: rec.title,
    originalTitle: rec.title,
    type: rec.type === "영화" ? "영화" : "OTT 시리즈",
    year: Number(rec.year) || 2025,
    platforms,
    genre,
    runtimeLabel: rec.type === "영화" ? "영화" : "시리즈",
    posterUrl: rec.posterUrl,
    posterLicenseNote: rec.posterLicenseNote,
    viewershipMetric: rec.viewershipMetric || `${rec.platform} 인기 추천작`,
    popularityIndex: Math.max(72, Math.min(99, Number(rec.matchPercent) || funScore)),
    ratingPercent: 18.5,
    rankDelta: 0,
    funScore,
    axes: {
      immersion: Math.min(98, funScore + 1),
      tension: genre === "스릴러·오컬트" || genre === "범죄·액션" ? Math.min(97, funScore) : 72,
      humor: genre === "로맨스·코미디" ? Math.min(97, funScore) : 64,
      emotion: genre === "드라마·휴먼" ? Math.min(96, funScore) : 76,
      rewatch: Math.max(70, funScore - 4),
      pacing: Math.max(74, funScore - 2),
    },
    moods: [moodTag],
    situations: [situationTag],
    criticSummary: rec.matchReason || rec.highlightPoint || `${rec.title}의 AI 큐레이션 요약입니다.`,
    pros: rec.highlightPoint ? [rec.highlightPoint] : [rec.matchReason || "높은 시청 몰입도"],
    cons: ["실시간 웹 리뷰 검색 버튼을 누르면 상세 호불호와 최신 관람평을 불러옵니다."],
    sampleReviews: [],
    groundingSources: rec.tmdbUrl ? [{ title: `TMDB (${rec.title})`, uri: rec.tmdbUrl }] : [],
    isUserSearched: true,
    sourceSummary: rec.sourceSummary,
    verifiedAt: rec.verifiedAt,
    evidenceRefs: rec.evidenceRefs,
  };

  return { matched: undefined, resolved: synthetic };
}
