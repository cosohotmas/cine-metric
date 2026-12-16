# `/server` — 백엔드 AI · RAG · 외부 데이터 엔진

Express API 라우터(`server.ts`)가 호출하는 핵심 도메인 엔진과 외부 데이터 파서 모듈을 모아 둔 디렉터리입니다.

## 모듈 구성

| 파일 | 책임 | 주요 입력 / 출력 |
| :--- | :--- | :--- |
| `ragEngine.ts` | Hybrid RAG 코퍼스 관리·인덱싱·검색 엔진 | 한국어 2-gram 바이그램 역색인 + Gemini 임베딩 코사인 유사도 결합, 8종 `chunkType` 근거(`evidenceRefs`) 생성, 정적 작의 `YYYY 큐레이션 DB` 타임스탬프 분리 |
| `netflixTop10.ts` | Netflix Tudum 한국 공식 주간 TOP 10 수집기 | `netflix.com/tudum/top10/south-korea` 및 `/tv` HTML 파싱 → 영화/시리즈 1~10위, 연속 진입 주수, TMDB 정밀 매칭용 정제 검색어 생성 |
| `kmdbStreamParser.ts` | 한국영상자료원(KMDb) 대용량 JSON 스트리밍 파서 | 청크 단위 UTF-8 디코딩 및 한글/영문 컬럼 자동 매핑으로 메모리 급증 없이 KMDb 작품 인덱스 구축 |
| `nsmcTagger.ts` | NSMC 리뷰 6축 감성 배치 태거 | 샘플 코퍼스(`public/assets/aistudio/nsmc_sample_*.json`) 무결성 검증 및 Gemini 기반 6축(몰입도·연출·연기·스토리·영상미·사운드) 긍/부정 태깅 진행률 관리 |

## 캐시 및 런타임 규칙

- **캐시 경로**: 로컬 환경에서는 `./.rag-cache/`, Vercel 환경(`process.env.VERCEL`)에서는 쓰기 가능한 `/tmp/.rag-cache/`를 사용합니다.
- **API Key 격리**: `@google/genai` 호출은 `process.env.GEMINI_API_KEY`를 통해 서버 내부에서만 수행하며 클라이언트 번들에 절대 노출하지 않습니다.
- **데이터 사실 원칙**: 정적 카탈로그의 요약·장단점·인용 문구에는 라이브 동기화 날짜를 덮어쓰지 않고 `YYYY 큐레이션 DB`를 기록하며, 실시간 외부 차트(`KOBIS`, `Netflix TOP 10`, `TMDB`, `Google Search Grounding`)만 해당 검증 일자를 부여합니다.
