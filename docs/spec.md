# CineMetric 시스템·API·데이터 기술 명세서 (`spec.md`)

> 본 문서는 CineMetric의 실제 코드베이스(`server.ts`, `api/index.ts`, `server/`, `src/`, `firestore.rules`)를 기준으로 작성된 **기술 사양서(Technical Specification)** 입니다.

---

## 1. 시스템 런타임 및 배포 토폴로지

### 1.1 듀얼 런타임 모드 (`server.ts` & `api/index.ts`)
| 실행 환경 | 진입점 | 동작 방식 | 캐시/영속 경로 |
| :--- | :--- | :--- | :--- |
| **로컬 개발** | `npm run dev` (`tsx server.ts`) | Express `:3000` + Vite Middleware(SPA HMR 비활성) + 부팅 즉시 KOBIS/TMDB 동기화 + 30분 주기 백그라운드 체크 | `./.rag-cache/` |
| **Node 단독 실행** | `npm run start` (`node server.ts`) | Express `:3000` + `dist/` 정적 파일 서빙 + 백그라운드 동기화 (`Node 22.6+` 권장) | `./.rag-cache/` |
| **Vercel Serverless** | `api/index.ts` → `createApp()` | `process.env.VERCEL` 감지 시 포트 바인딩 및 `setInterval` 생략. 정적 파일(`dist/`)은 Vercel CDN이 서빙하고 `/api/*`만 Express 핸들러로 위임 | `/tmp/.rag-cache/` (에페메랄) |

### 1.2 `vercel.json` 라우팅 규칙
- **Build Command**: `npm run build` (`vite build` → `dist/`)
- **Rewrites**:
  - `/api/(.*)` → `/api/index`
  - `/((?!api/).*)` → `/index.html` (SPA 클라이언트 라우팅 폴백)

---

## 2. 백엔드 API 엔드포인트 명세 (`/api/*`)

모든 `/api/*` 오류 응답은 `JSON`(`{ error: string }`)을 반환하며, 존재하지 않는 `/api/*` 경로는 `404 JSON`을 반환합니다.

### 2.1 카탈로그 · 실시간 차트 · 헬스체크
| 메서드 | 경로 | 쿼리 / 바디 | 응답 요약 | 비고 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | 없음 | `{ ok: true }` | 서버 상태 확인 |
| `GET` | `/api/kobis/daily` | `?force=1` (선택) | `{ items, targetDate, kstDate, lastFetchedAt }` | KOBIS 일별 박스오피스 (6시간 TTL, KST 기준) |
| `GET` | `/api/catalog/live` | `?force=1` (선택) | `{ items, syncedAt, kstDate, count }` | KOBIS + Netflix TOP 10 + TMDB 병합 라이브 카탈로그 |
| `GET` | `/api/netflix/top10` | `?force=1` (선택) | `{ movies, series, kstDate, syncedAt }` | Netflix Tudum 한국 공식 영화/시리즈 TOP 10 |
| `GET` | `/api/charts/snapshots` | 없음 | `{ snapshots, kstDate }` | 차트 스냅샷 조회 |
| `GET` | `/api/poster-proxy` | `?url=https://...` | 바이너리 이미지 스트림 | 허용 호스트(`www.kobis.or.kr`, `image.tmdb.org`, `dnm.nflximg.net`, `static.tvmaze.com`, `upload.wikimedia.org` 등) 화이트리스트 + `image/*` 검증으로 SSRF 차단 |

### 2.2 AI 큐레이션 · 웹 리뷰 검색 · 페르소나 · TTS
| 메서드 | 경로 | 주요 입력(Body) | 응답 요약 | 사용 모델 |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/agent/recommend` | `prompt`, `mood`, `genre`, `platform`, `situation`, `watchedTitles[]`, `excludeIds[]` | `{ assistantReply, recommendations[10], retrievedEvidenceCount }` | `gemini-4-hydrogen` (폴백 `gemini-3.5-flash-lite`) + `ragEngine` |
| `POST` | `/api/reviews/search` | `query`, `platform?` | `{ item, assistantReply, groundingSources[] }` | Gemini + Google Search Grounding + TMDB 메타 보강 |
| `POST` | `/api/analytics/persona` | `watchedSummary[]`, `userAxes`, `topGenres[]` | `{ personaTitle, personaSummary, coreTraits[], nextPickReason }` | `gemini-4-hydrogen` / 폴백 |
| `POST` | `/api/tts` | `{ text }` | `{ audioBase64, mimeType: "audio/wav", cached }` | `gemini-3.8-flash-lite-tts` (v1beta, LRU 120건 캐시) |

### 2.3 지식 그래프 RAG · TMDB · KMDb · NSMC 파이프라인
| 메서드 | 경로 | 입력 | 설명 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/rag/stats` | 없음 | RAG 코퍼스 총 작품 수, 총 청크 수, 임베딩 완료 청크 수, 청크 타입 분포, 코퍼스 목록 반환 |
| `GET` | `/api/tmdb/search` | `?q=제목` | TMDB 검색(`en-US` 정확 일치 우선 + `ko-KR` 상세 + KR OTT 프로바이더) |
| `GET` | `/api/kmdb/search` | `?q=제목` | 인덱싱된 KMDb 한국영화 데이터베이스 검색 |
| `GET` | `/api/drive/kmdb-files` | `Authorization: Bearer <Google OAuth Token>` | 사용자 Google Drive 내 KMDb JSON 파일 목록 조회 |
| `POST` | `/api/drive/kmdb-sync` | Bearer 토큰 + `{ fileId, fileName }` | Drive 파일을 스트리밍 파싱(`kmdbStreamParser.ts`)해 RAG 코퍼스/KMDb 인덱스 보강 |
| `GET` | `/api/nsmc/stats` | 없음 | NSMC 코퍼스 검증 결과 및 6축 태깅 진행률 조회 |
| `POST` | `/api/nsmc/tag-batch` | `{ batchSize?, maxBatches? }` | NSMC 미태깅 리뷰 배치 6축 감성 태깅 실행 |
| `GET` | `/api/nsmc/download` | 없음 | 태깅 완료된 NSMC JSON 다운로드 |

---

## 3. Hybrid RAG 엔진 아키텍처 (`server/ragEngine.ts`)

### 3.1 청크 타입 (`RagEvidenceRef["chunkType"]`)
총 8가지 근거 청크 타입을 정의하며, 작품당 최대 6개 근거를 `evidenceRefs`에 요약 저장합니다.

| `chunkType` | UI 라벨 | 생성 원천 | `capturedAt` 기준 |
| :--- | :--- | :--- | :--- |
| `kobis_stat` | KOBIS 흥행 통계 | KOBIS 공식 일별 순위·관객수·상영횟수 | `kobisMeta.targetDate` |
| `netflix_top10` | Netflix 공식 TOP 10 | Netflix Tudum 한국 공식 영화/시리즈 순위·주수 | `netflixTop10Meta.fetchedAt` |
| `tmdb_meta` | TMDB 공식 메타·OTT | TMDB 공식 평점·투표수·한국 OTT 공급사 | KST 동기화일 |
| `kmdb_archive` | 한국영상자료원 KMDb | KMDb 스트리밍 인덱스(소장번호·감독·제작사) | 인덱싱 일자 |
| `web_grounding` | 실시간 웹 근거 | Google Search Grounding URL 및 웹 요약 | 검색 실행일 |
| `overview` | 작품 사실 DB | 작품 개요·장르·플랫폼 | 라이브작은 KST일, 정적작은 `${year} 큐레이션 DB` |
| `pros_cons` | 장단점 요약 | 호평/주의 포인트 | 라이브작은 KST일, 정적작은 `${year} 큐레이션 DB` |
| `review_quote` | 큐레이션 인용 / 실관람 웹 리뷰 | 정적 대표 평론 또는 실시간 웹 리뷰 인용 | 라이브작은 KST일, 정적작은 `${year} 큐레이션 DB` |

### 3.2 검색 스코어링 파이프라인
1. **한국어 바이그램(2-gram) 역색인**: 공백·특수문자 제거 후 2음절 토큰 단위로 BM25/TF 기반 어휘 점수 계산
2. **시맨틱 벡터 유사도**: `GEMINI_API_KEY` 가용 시 임베딩 모델(`gemini-embedding-001` 등)로 청크 벡터를 생성해 코사인 유사도 합산 (`embeddedChunks === 0`일 경우 지식 그래프 노드에 `"한국어 바이그램 역색인 · 벡터 임베딩 0건"`으로 정직하게 표시)
3. **제외 필터 & 다양성**: 이미 시청한 작품(`watchedTitles`, `excludeIds`)을 후보 단계에서 배제

---

## 4. 핵심 데이터 모델 (`src/types/media.ts`)

### 4.1 `MediaItem` 주요 필드
- **식별·메타**: `id`, `title`, `originalTitle`, `type` (`"영화" | "OTT 시리즈"`), `year`, `platforms[]`, `genre`, `runtimeLabel`, `posterUrl`
- **지표**: `viewershipMetric`, `popularityIndex` (`0..100`), `ratingPercent`, `rankDelta`, `funScore` (`0..100`), `axes` (`TasteAxes`: `immersion`, `tension`, `humor`, `emotion`, `rewatch`, `pacing`)
- **근거·출처**: `sourceSummary?`, `verifiedAt?`, `isUserSearched?`, `evidenceRefs?: RagEvidenceRef[]`, `groundingSources?`
- **외부 연동 메타**: `kobisMeta?`, `tmdbMeta?`, `netflixTop10Meta?`

### 4.2 데이터 신선도·랭킹 보정 규칙
- **TMDB 검색 후보 정밀 매칭 (`lookupTmdbMetadata`)**: 영문 쿼리(`Netflix Tudum` 제목 등)는 `language=en-US`로 검색해 원제/영문 제목 **정확 일치(`+75`) + 한국 작품(`+16`) + 최신성**을 우선 채점한 뒤, 선택된 ID의 상세 정보는 `language=ko-KR`로 조회합니다.
- **최신작 우선순위 보장 (`deriveFactMetricsFromTmdb`)**: `2026+` 신작은 화제성을 부스트(`88~96+`)하고, `4년 이상 경과`한 비최신 아카이브/장수 예능은 `80~84`로 상한을 두어 현재 인기작과 Netflix TOP 10이 상단에 노출됩니다.

---

## 5. 데이터베이스 및 보안 명세 (`Firebase`)

- **컬렉션 구조 (`firebase-blueprint.json`)**:
  - `/users/{userId}`: `uid`, `displayName`, `photoURL`, `personaTitle`, `personaSummary`, `createdAt`, `updatedAt` (**PII 보호를 위해 `email` 필드 저장 금지**)
  - `/users/{userId}/watched/{itemId}`: `ownerId`, `itemId`, `title`, `genre`, `userRating (1..5)`, `watchedAt`, `createdAt`, `updatedAt`
  - `/users/{userId}/ragWorks/{workId}`: 근거 문서 기반 사용자별 RAG 스냅샷
  - `/users/{userId}/dailySnapshots/{snapshotId}`: 일별 흥행/점수 스냅샷
- **규칙 불변식 (`firestore.rules` & `security_spec.md`)**:
  - 최상위 기본 거부 (`allow read, write: if false;`)
  - `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`
  - 생성/수정 시 허용 키 화이트리스트(`hasAll`/`hasOnly`/`affectedKeys().hasOnly`), ID 정규식(`^[a-zA-Z0-9_\-]+$`), 불변 필드 보호, `request.time` 서버 타임스탬프 검증 강제

---

## 6. 프론트엔드 그래픽·레이아웃 제약

1. **WebGL 위 블러 금지**: `PanoramaStudio3D.tsx`, `MobileVrSpaceCanvas.tsx` 등 WebGL 캔버스 상단 UI에는 `backdrop-filter: blur()` / `backdrop-blur`를 사용하지 않고 불투명/반투명 그라데이션을 사용합니다.
2. **PC 7면 3D 스튜디오 기하 정합성 (`PanoramaStudio3D.tsx`)**:
   - 벽 개수 `N`에 맞춰 반지름 `panelDist = round(SCREEN_W / (2 * tan(π / N))) + 4`를 계산해 인접 패널 간 물리적 겹침을 `0px`로 유지합니다.
   - 정면 `focus` 모드 정지 시에는 측면 CSS3D 패널을 숨겨 어떤 화면 비율에서도 정면 콘텐츠가 가려지지 않게 100% 풀스크린을 보장합니다.
3. **XSS·SSRF 방어**: 외부 링크는 `^https?://` 스킴만 허용하고 `rel="noopener noreferrer"`를 부여하며, 포스터 프록시는 허용 호스트 + 이미지 MIME 타입만 통과시킵니다.
