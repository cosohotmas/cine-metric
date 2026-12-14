# AGENTS.md — CineMetric 작업 가이드 및 보안·데이터 사실 감사 기준

이 문서는 **CineMetric** 저장소에서 작업하는 엔지니어 및 AI 코딩 에이전트를 위한 최상위 작업 지침서입니다.  
모든 항목은 실제 코드베이스(`server.ts`, `src/`, `firestore.rules`, `package.json` 등) 직접 검증 결과를 기반으로 작성되었으며, 코드만으로 운영 상태를 확정할 수 없거나 의사결정·보완이 필요한 항목은 **`[확인필요]`** 로 명시했습니다.

---

## 1. 프로젝트 개요 및 실행 명령

- **서비스명**: CineMetric — 국내 영화·OTT 시청률 AI 큐레이터
- **런타임**: Node.js + Express (`server.ts`, Port `3000`) + React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Three.js + Firebase (Auth / Cloud Firestore) + Google Gemini (`@google/genai`)

### 표준 CLI 명령 (`package.json` 검증 완료)
```bash
npm install        # 의존성 설치
npm run dev        # Express + Vite 미들웨어 통합 개발 서버 실행 (tsx server.ts, :3000)
npm run lint       # TypeScript 정적 타입 검사 (tsc --noEmit)
npm run build      # Vite 프로덕션 클라이언트 번들 빌드 (dist/)
npm run start      # 프로덕션 서버 실행 (node server.ts)
bun audit          # 의존성 취약점 점검 (451개 패키지 기준 취약점 0건 확인, 2026-12-12)
```
- **`[확인필요]`** `package.json`의 `"start": "node server.ts"`는 Node.js 런타임의 네이티브 TypeScript 실행(`--experimental-strip-types` 등) 지원 버전에 의존합니다. 배포 대상 Node.js 버전(22.6+ 미만 여부)에 따라 `"tsx server.ts"` 또는 사전 트랜스파일 빌드 추가 여부를 확인하세요.

---

## 2. 디렉터리 및 책임 경계

| 경로 | 실제 역할 |
| :--- | :--- |
| `server.ts` | Express API 서버 (`/api/kobis/daily`, `/api/poster-proxy`, `/api/agent/recommend`, `/api/reviews/search`, `/api/analytics/persona`, `/api/tts`, `/api/health`) + 개발 시 Vite 미들웨어 마운트 |
| `src/App.tsx` | 전역 상태 관리, 데스크톱(3D 스튜디오 / 매거진 스크롤 뷰) vs 모바일(`MobileShell`) 분기, `localStorage` 및 Firestore 동기화 |
| `src/components/MobileShell.tsx` | 모바일 VR 4탭 셸 (`curator`, `charts`, `analytics`, `journal`), 세린 전체 모델 스테이지, `.holo-panel` 3D 홀로그램 메뉴 |
| `src/components/MobileVrSpaceCanvas.tsx` | 모바일 전용 Three.js VR 배경 엔진 (다크 그리드 바닥, 자이로/터치 패럴랙스, Software WebGL `fenceSync` 페이싱) |
| `src/components/MobileSpatialCarousel.tsx` | 모바일 3D 원근 포스터 캐러셀 + 미니 6축 레이더 |
| `src/components/MobileHologramZoomModal.tsx` | 모바일 작품 선택 시 3D 줌인 모달 (360° 터치 회전 입체 포스터 + 기울일 수 있는 6축 홀로그램 레이더) |
| `src/components/AnimatedCuratorPortrait.tsx` | WebGL 2.5D 크로마키 분리·시선 추적·립싱크 아바타 (`framing="waist" \| "full"`) |
| `src/components/Charts.tsx` | `TasteRadarChart`, `FunVsPopularityScatter`(휠 줌/드래그 팬/4방향 이동), `FunRankingBars` |
| `src/firebase.ts` | Firebase App / Auth (Google Popup) / Firestore(`firebase-applet-config.json` 기반) CRUD 및 에러 핸들러 |
| `src/data/koreanCatalog.ts`, `koreanArchive20Y.ts` | 정적 카탈로그(18편) 및 20년 명작 아카이브(36편) |
| `firestore.rules`, `firebase-blueprint.json`, `security_spec.md` | Firestore 보안 규칙, 데이터 스키마, 보안 불변식 명세 |
| `docs/모바일 기획서.md`, `README.md` | 모바일 VR 기획서 및 저장소 안내 문서 |

---

## 3. 보안 규정 및 개인정보(PII) · API Key 감사 결과

> 에이전트는 모든 코드 수정 시 **비밀키 서버 격리**, **입력 검증**, **XSS/SSRF 방지**, **소유권 기반 접근 제어**를 기본 원칙으로 준수합니다.

### 3.1 API Key 및 시크릿 노출 점검
| 항목 | 실제 코드 상태 | 판정 / 조치 |
| :--- | :--- | :--- |
| **Gemini API Key (`GEMINI_API_KEY`)** | `server.ts` 19, 34행에서만 `process.env.GEMINI_API_KEY`로 로드. 클라이언트 번들(`VITE_*`)이나 소스 코드 하드코딩 없음. | **안전** (유지 필수: 절대 클라이언트 `VITE_` 변수로 노출 금지) |
| **`.env*` Git 제외** | `.gitignore`에 `.env*` 포함 및 `!.env.example` 예외 처리. `.env.example`에는 플레이스홀더(`MY_GEMINI_API_KEY`)만 존재. | **안전** |
| **Firebase Web Config (`firebase-applet-config.json`)** | `apiKey`, `projectId`, `appId`, `authDomain`, `firestoreDatabaseId`, `oAuthClientId`가 클라이언트에 포함됨. Firebase Web `apiKey`는 공개 식별자이나 보안은 Rules 및 콘솔 도메인 제한에 의존함. | **`[확인필요]`** Firebase Console의 Authorized Domains 제한 및 GCP API Key HTTP Referrer 제한 적용 여부 확인 |
| **백엔드 AI 라우트 인증** | `/api/agent/recommend`, `/api/reviews/search`, `/api/analytics/persona`, `/api/tts`에 Firebase ID 토큰(`Authorization: Bearer`) 검증이나 IP Rate Limit가 구현되어 있지 않음. | **`[확인필요]`** 공개 배포 시 비인증 남용(Gemini 과금/쿼터 소진) 방지를 위한 Rate Limiter 또는 ID 토큰 검증 추가 여부 결정 |

### 3.2 개인정보(PII) 저장 및 로깅 점검
- **Firestore DB 저장 필드 (`firebase-blueprint.json` & `src/firebase.ts`)**:
  - `/users/{userId}`: `uid`, `displayName`, `photoURL`, `personaTitle`, `personaSummary`, `createdAt`, `updatedAt`만 저장하며 **`email` 필드는 DB에 저장하지 않음**.
  - `/users/{userId}/watched/{itemId}`: `ownerId`, `itemId`, `title`, `genre`, `userRating`, `watchedAt`, `createdAt`, `updatedAt`.
- **클라이언트 에러 로그 내 이메일 포함 여부**:
  - `src/firebase.ts`의 `handleFirestoreError()`(63~87행)가 플랫폼 진단 규격(`FirestoreErrorInfo`)에 따라 `authInfo.email` 및 `providerInfo[].email`을 `JSON.stringify`로 `console.error` 출력 및 `Error` throw에 포함합니다.
  - **`[확인필요]`** 프로덕션 빌드에서 Firestore 권한 에러 발생 시 브라우저 콘솔에 사용자 이메일(PII)이 남지 않도록 `email` 필드를 마스킹하거나 제거할지 플랫폼 진단 요구사항과 함께 검토 필요.
- **비로그인 로컬 저장소**:
  - 로그인하지 않은 상태의 시청 기록 및 비교함 ID는 브라우저 `localStorage`(`cinemetric_watch_log_v2`, `cinemetric_compared_ids_v1`, `cinemetric_searched_items_v1`)에만 저장됩니다.

### 3.3 SSRF · XSS · Firestore 보안 규칙 점검
- **SSRF 방어 (`/api/poster-proxy`)**: `server.ts` 488~547행에서 `https:` 프로토콜과 `ALLOWED_POSTER_HOSTS`(`static.tvmaze.com`, `upload.wikimedia.org`, `www.kobis.or.kr`) 화이트리스트 및 `image/*` 응답 MIME 타입을 검증합니다.
- **XSS / 외부 링크 방어**:
  - `dangerouslySetInnerHTML`, `innerHTML`, `eval` 사용 없음.
  - 웹 검색 출처 링크(`MobileHologramZoomModal.tsx`, `DetailModal.tsx`, `App.tsx`)는 `https?://` 스킴 필터링 및 `rel="noopener noreferrer"` 적용 완료.
- **Firestore 규칙 (`firestore.rules`)**:
  - 최상위 기본 거부(`allow read, write: if false;`), `request.auth.token.email_verified == true` 및 `request.auth.uid == userId` 검증, `hasAll`/`hasOnly`/`affectedKeys().hasOnly(...)` 키 화이트리스트, `request.time` 서버 타임스탬프 강제, ID 정규식(`^[a-zA-Z0-9_\-]+$`), 별점 `1~5` 범위 검증이 적용되어 있음.
  - `src/firebase.ts` 부팅 시 `getDocFromServer(doc(db, "test", "connection"))` 호출은 기본 거부 규칙에 의해 정상 온라인 환경에서도 `permission-denied`를 받으며 `"the client is offline"` 메시지만 감지하는 연결 확인용입니다.
  - **`[확인필요]`** 최신 `firestore.rules`가 실제 Firebase 프로젝트(`fiery-axle-t6t0w` / `ai-studio-cinemetricottai-...`)에 최종 배포(`DeployRules`)된 상태인지 콘솔 또는 배포 이력 재확인 필요.

---

## 4. 하드코딩 · 목업 · 추정 데이터 실태 (사실 기반 분리)

> 본 프로젝트에는 **실시간 외부/AI 데이터**와 **정적 큐레이션·추정 데이터**가 함께 존재합니다. 문서나 UI 설명에서 정적/추정 데이터를 실시간 공인 통계인 것처럼 과장하지 않도록 아래 구분을 엄격히 지킵니다.

### 4.1 실제 라이브 / 사용자 실데이터 (Real Data)
1. **KOBIS 일별 박스오피스 (`/api/kobis/daily`, `server.ts` 284~485행)**:
   - KOBIS 공식 일별 박스오피스 엔드포인트에서 실제 순위, 일일/누적 관객수, 스크린수, 상영횟수, 순위 증감, 포스터를 가져옵니다. (KST 날짜 기준 자동 동기화 + 6시간 TTL + 30분 주기 백그라운드 체크)
2. **실시간 웹 리뷰 검색 (`/api/reviews/search`)**:
   - Gemini + Google Search Grounding을 통해 실시간 웹 검색 기반 관람평 및 출처 URL을 수집합니다.
3. **사용자 시청 기록장 (`watchedLog`)**:
   - `src/App.tsx` 초기값은 빈 배열 `[]`이며, 더미/목업 시청 이력을 기본 시드하지 않습니다. 사용자가 20년 DB 검색 또는 실시간 웹 검색으로 직접 추가·체크한 기록만 저장됩니다.

### 4.2 정적 하드코딩 · 휴리스틱 · 추정 데이터 (Static / Heuristic — 거짓 표기 금지)
1. **정적 카탈로그 (`src/data/koreanCatalog.ts` 18편, `src/data/koreanArchive20Y.ts` 36편)**:
   - 작품 기본 정보와 함께 `popularityIndex`, `funScore`, 6축 점수(`axes`), `sampleReviews`, `pros`/`cons`가 코드에 정적 데이터로 내장되어 있습니다.
   - 이 중 `funScore`, `axes`, `NATIONAL_AVG_AXES`는 외부 공인 API에서 실시간 수집되는 수치가 아닌 **앱 내부 에디토리얼·큐레이션 기준 점수**입니다. → **`[확인필요]`** 향후 왓챠피디아/키노라이츠/TMDB 등 공식 외부 평점 API 연동으로 대체할지 여부.
2. **KOBIS 작품 6축 점수 파생 (`deriveAxesFromKobis` in `server.ts` 236~261행)**:
   - KOBIS API는 6축 성향 점수를 제공하지 않으므로, 서버에서 원장르(`rawGenre`)와 박스오피스 순위(`rank`)를 조합한 휴리스틱 공식으로 `axes`와 `funScore`를 산출합니다.
3. **1~8주차 시계열 재미 추이 (`FunRankingBars` in `src/components/Charts.tsx` 1491행)**:
   - 실제 8주간의 일별/주별 히스토리 DB를 조회하는 것이 아니라, 각 작품의 현재 점수·`rankDelta`·`rewatch`를 앵커로 삼아 계산하는 **결정론적 추세 추정 곡선(Deterministic curve)** 입니다. → **`[확인필요]`** UI에 "점수·등락 기반 추정 추이" 안내 라벨 명시 또는 실제 주간 스냅샷 DB 적재 구현 여부.
4. **히어로 명장면 및 초기 비교함 ID (`src/App.tsx` 75~82, 128~179행)**:
   - `HERO_SCENES`(5건의 YouTube 예고편 ID·명대사·스틸컷)와 `DEFAULT_COMPARE_IDS`(6편)가 코드에 정적 상수로 하드코딩되어 있습니다. → **`[확인필요]`** `HERO_SCENES`의 외부 `youtubeId` 영상 삭제/비공개 여부 주기적 검증 필요.
5. **AI 추천 API 장애 시 로컬 폴백 (`src/App.tsx`)**:
   - `/api/agent/recommend` 실패 또는 미응답 시 로컬 카탈로그 점수 정렬을 통한 폴백 추천 결과를 반환합니다.

---

## 5. 개발 및 UI/3D 수정 시 필수 규칙

1. **WebGL 3D 캔버스 위 블러 금지**: `MobileVrSpaceCanvas.tsx`, `PanoramaStudio3D.tsx` 위에 올라가는 패널(`.holo-panel`, 헤더, 내비게이션)에는 `backdrop-blur` / `backdrop-filter`를 절대 사용하지 않습니다. (불투명/반투명 그라데이션 사용)
2. **모바일 VR 레이아웃 규율 (`MobileShell.tsx`)**:
   - AI 큐레이터 세린은 `framing="full"`로 전체 실루엣을 오픈 3D 스테이지에 렌더링하며, 작은 썸네일 박스로 재단하지 않습니다.
   - 가로 스크롤 칩 영역에는 반드시 `.no-scrollbar`를 적용합니다.
   - 모든 터치 버튼은 최소 `44px` 터치 영역을 확보하고 `prefers-reduced-motion`을 존중합니다.
3. **KOBIS & Firebase 스키마 일관성**:
   - `firebase-blueprint.json` 변경 시 `firestore.rules`의 키 화이트리스트/정규식/`maxLength` 및 `src/firebase.ts` 정제 로직을 반드시 함께 동기화합니다.
4. **응답 전 검증 게이트**:
   - 코드 변경 후 반드시 `npm run lint`(`tsc --noEmit`)와 `npm run build`(`vite build`)를 통과해야 하며, 서버 변경 시 `/api/health`, `/api/kobis/daily` 정상 응답(`200`)을 확인합니다.
