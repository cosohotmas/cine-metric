export type MediaType = "영화" | "OTT 시리즈";

export type PlatformName =
  | "극장"
  | "Netflix"
  | "TVING"
  | "Coupang Play"
  | "Disney+"
  | "Wavve";

export type MoodOption =
  | "전체"
  | "짜릿한 긴장감"
  | "가볍고 유쾌한"
  | "깊은 여운·감동"
  | "통쾌한 카타르시스"
  | "설레는 로맨스"
  | "두뇌 회전·추리";

export type GenreOption =
  | "전체"
  | "범죄·액션"
  | "스릴러·오컬트"
  | "드라마·휴먼"
  | "로맨스·코미디"
  | "판타지·SF"
  | "서바이벌·예능";

export type SituationOption =
  | "전체"
  | "혼자 야식 먹으며"
  | "주말 밤 정주행"
  | "연인·친구와 함께"
  | "가족 다 같이"
  | "퇴근 후 가볍게 1편"
  | "스트레스 해소용";

export interface TasteAxes {
  immersion: number; // 몰입도
  tension: number;   // 긴장감
  humor: number;     // 유쾌함/웃음
  emotion: number;   // 감동/여운
  rewatch: number;   // 재시청 가치
  pacing: number;    // 전개 속도
}

export interface ReviewQuote {
  source: string;
  sentiment: "호평" | "아쉬움";
  quote: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface RagEvidenceRef {
  sourceName: string;
  chunkType: "overview" | "kobis_stat" | "review_quote" | "pros_cons" | "web_grounding" | "kmdb_archive" | "tmdb_meta" | "netflix_top10";
  snippet: string;
  capturedAt: string;
  sourceUrl?: string;
}

export interface DailySnapshotPoint {
  workId: string;
  title: string;
  snapshotDate: string; // YYYY-MM-DD (KST)
  rank: number;
  audiCnt: number;
  totalAudiCnt: number;
  popularityIndex: number;
  funScore: number;
  rankDelta: number;
  sourceLabel: string;
}

export interface MediaItem {
  id: string;
  title: string;
  originalTitle: string;
  type: MediaType;
  year: number;
  platforms: PlatformName[];
  genre: Exclude<GenreOption, "전체">;
  runtimeLabel: string;
  viewershipMetric: string;
  popularityIndex: number; // 국내 시청률·화제성 통합 지수 (0-100)
  ratingPercent: number;   // 대표 시청률 또는 관객 점유율 (%)
  rankDelta: number;       // 주간 순위 변동 (+ 상승, - 하락, 0 유지)
  funScore: number;        // 종합 재미 지수 (0-100)
  axes: TasteAxes;
  moods: Exclude<MoodOption, "전체">[];
  situations: Exclude<SituationOption, "전체">[];
  criticSummary: string;
  pros: string[];
  cons: string[];
  sampleReviews: ReviewQuote[];
  groundingSources?: GroundingSource[];
  sourceSummary?: string;
  evidenceRefs?: RagEvidenceRef[];
  verifiedAt?: string;
  isUserSearched?: boolean;
  posterUrl?: string;
  posterLicenseNote?: string;
  kobisMeta?: {
    movieCd: string;
    rank: number;
    audiCnt: number;
    totalAudiCnt: number;
    scrnCnt: number;
    showCnt: number;
    openDt: string;
    director: string;
    targetDate: string;
    rawGenre: string;
  };
  tmdbMeta?: {
    tmdbId: number;
    mediaType: "movie" | "tv";
    voteAverage: number;
    voteCount: number;
    popularity: number;
    releaseDate?: string;
    tmdbUrl: string;
  };
  netflixTop10Meta?: {
    category: "영화" | "OTT 시리즈";
    rank: number;
    weeksInTop10: number;
    sourceUrl: string;
    fetchedAt: string;
  };
}

export interface WatchedEntry {
  itemId: string;
  userRating: number; // 1.0 ~ 5.0
  watchedAt: string;
  watchedMood?: string;
  title?: string;
  genre?: string;
}

export interface AiRecommendationCard {
  title: string;
  type: string;
  platform: string;
  genre: string;
  year?: number;
  viewershipMetric: string;
  funScore: number;
  matchPercent: number;
  matchReason: string;
  highlightPoint: string;
  moodTag?: string;
  situationTag?: string;
  sourceSummary?: string;
  verifiedAt?: string;
  crossCheckStatus?: "DB+웹 교차검증" | "DB 사실 기반" | "실시간 웹 검색";
  evidenceRefs?: RagEvidenceRef[];
  posterUrl?: string;
  posterLicenseNote?: string;
  tmdbUrl?: string;
  platforms?: PlatformName[];
}

export interface AiAgentMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  curationStrategy?: string;
  crossCheckSummary?: string;
  ragStats?: {
    dbMatchedCount: number;
    webSourceCount: number;
  };
  recommendations?: AiRecommendationCard[];
  groundingSources?: GroundingSource[];
  timestamp: string;
}

export interface PersonaReport {
  personaTitle: string;
  personaSummary: string;
  keyPatterns: string[];
  blindSpotAdvice: string;
}
