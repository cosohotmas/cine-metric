# `/src/types` — 도메인 TypeScript 타입 계약

프론트엔드(`src/`), 백엔드(`server.ts`, `server/`), Firestore 직렬화 계층이 공통으로 참조하는 단일 타입 원천(Single Source of Truth)입니다.

## 파일 구성

| 파일 | 주요 Export 타입 |
| :--- | :--- |
| `media.ts` | `MediaItem`, `TasteAxes`, `RagEvidenceRef`, `WatchedEntry`, `AiRecommendationCard`, `ReviewSearchResult`, `UserPersonaInsight`, `PlatformName`, `GenreOption`, `MoodOption`, `SituationOption` |

## 주요 계약 주의사항

- `RagEvidenceRef["chunkType"]`에 새로운 근거 출처(예: `netflix_top10`)를 추가하면 `DetailModal.tsx`와 `MobileHologramZoomModal.tsx`의 `CHUNK_TYPE_LABELS` 레코드와 `server/ragEngine.ts` 청크 빌더를 반드시 함께 동기화해야 합니다.
- `MediaItem`의 선택적 메타 필드(`kobisMeta`, `tmdbMeta`, `netflixTop10Meta`)는 각각 KOBIS API, TMDB API, Netflix Tudum 파서에서 유래한 실데이터 근거 여부를 판별하는 기준(지식 그래프 RAG 연결 조건 포함)으로 사용됩니다.
