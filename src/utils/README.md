# `/src/utils` — 프론트엔드 도메인 유틸리티

AI 응답과 카탈로그 데이터를 UI 컴포넌트가 바로 사용할 수 있는 정규화된 도메인 객체로 변환하는 순수 유틸리티 함수 모음입니다.

## 파일 구성

| 파일 | 주요 Export 함수 | 역할 |
| :--- | :--- | :--- |
| `resolveRecommendationItem.ts` | `resolveRecommendationMedia` | Gemini `/api/agent/recommend`가 반환한 추천 카드(`AiRecommendationCard`)를 로컬·라이브 카탈로그 작품과 정규화 매칭하고, 미등록 신작일 경우 `MediaItem` 구조로 안전하게 합성(evidenceRefs·tmdbUrl·플랫폼·장르 정규화 포함) |

## 매칭 규칙

1. 공백·구두점을 제거한 정규화 제목 키(`normalizeTitleKey`)로 정확 일치 우선 검색 후 부분 일치 fallback 수행
2. 기존 카탈로그와 매칭되면 실시간 추천 응답의 `evidenceRefs`, `platforms`, `posterUrl`, `verifiedAt`을 손실 없이 병합
3. 미등록 작품은 `ai-rec-*` ID 및 `isUserSearched: true` 플래그를 부여해 상세 모달·비교함·시청 기록장 체크리스트에서 즉시 동작 가능하게 변환
