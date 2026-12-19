<div align="center">

# CineMetric

**국내 영화 · OTT 시청률 AI 큐레이터 & 지식 그래프 RAG 스튜디오**

KOBIS 일별 박스오피스 · Netflix 한국 공식 TOP 10 · TMDB 메타데이터 · KMDb · NSMC 감성 데이터를 결합하고,  
**Hybrid RAG + Google Search Grounding + 3D WebGL 스튜디오**로 검증된 작품을 탐색·비교·기록하는 풀스택 미디어 인텔리전스 플랫폼

<p>
  <a href="https://cine-metric-ruby.vercel.app/" target="_blank">
    <img src="https://img.shields.io/badge/Live%20Service-cine--metric--ruby.vercel.app-E85D75?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Service" />
  </a>
  <a href="https://github.com/cosohotmas/cine-metric" target="_blank">
    <img src="https://img.shields.io/badge/GitHub-cosohotmas%2Fcine--metric-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub Repository" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Three.js-0.187-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/Gemini-GenAI-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini" />
  <img src="https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Firebase" />
</p>

</div>

---

## Live Preview

- **Production URL**: [https://cine-metric-ruby.vercel.app/](https://cine-metric-ruby.vercel.app/)
- **Source Repository**: [https://github.com/cosohotmas/cine-metric](https://github.com/cosohotmas/cine-metric)

<p align="center">
  <a href="https://cine-metric-ruby.vercel.app/" target="_blank">
    <img src="./docs/images/hero-vr-studio.png" alt="CineMetric 360° VR Studio Live Screenshot" width="100%" />
  </a>
</p>

<p align="center">
  <sub>▲ PC 360° 버추얼 LED 스튜디오 메인 히어로 화면 — KOBIS 실시간 동기화 배지, 오늘의 명장면 카드, AI 추천 · 지식 그래프 RAG · 차트 바로가기</sub>
</p>

---

## 1. 한눈에 보는 아키텍처

CineMetric은 단일 Express 백엔드(`server.ts`)가 로컬 개발(Vite 미들웨어 통합)과 **Vercel Serverless Function(`api/index.mjs` → `dist-api/index.mjs`)** 양쪽에서 동일하게 동작하도록 설계된 하이브리드 아키텍처입니다.

```text
[Client: React 19 + Vite 8 + Three.js + Tailwind v4]
  ├── PC 360° VR 스튜디오 (PanoramaStudio3D · 7면 N각형 LED 볼륨)
  ├── PC 매거진 스크롤 뷰 (Editorial Layout)
  └── 모바일 3D 홀로그램 VR (MobileShell · MobileVrSpaceCanvas · 360° 입체 포스터)
         │
         ├── Firebase Auth (Google) & Cloud Firestore (/users/{uid}/watched, ragWorks, dailySnapshots)
         │
         ▼ /api/* (Local Express :3000  |  Vercel Rewrite -> api/index.mjs -> dist-api/index.mjs)
[Server: Express API + Hybrid RAG Engine]
  ├── server/ragEngine.ts        # 한국어 바이그램 역색인 + Gemini 임베딩 하이브리드 검색
  ├── server/netflixTop10.ts     # Netflix Tudum 한국 공식 주간 TOP 10 (영화·시리즈)
  ├── server/kmdbStreamParser.ts # KMDb 스트리밍 JSON/NDJSON 대용량 인덱서
  ├── server/nsmcTagger.ts       # NSMC 리뷰 6축 감성 배치 태거
  ├── server/heroSync.ts         # KOBIS 박스오피스 TOP 5 히어로 동기화 · CRON 인증
  ├── server/vercelHandler.ts    # Vercel Serverless 요청/응답 라이프사이클 어댑터
  └── External APIs              # KOBIS · TMDB · Gemini (@google/genai) · Google Drive · TVMaze
```

---

## 2. 핵심 기능

| 영역 | 주요 기능 | 구현 모듈 |
| :--- | :--- | :--- |
| **AI 큐레이터 ‘세린’** | WebGL 2.5D 크로마키 분리·시선 추적·립싱크 아바타 + Gemini TTS 한국어 브리핑 + TOP 10 맞춤 추천 & 실시간 웹 리뷰 검색 | `AnimatedCuratorPortrait.tsx`, `useSerinVoice.ts`, `/api/agent/recommend`, `/api/reviews/search`, `/api/tts` |
| **지식 그래프 RAG** | 추천 의도·외부 데이터 출처(KOBIS, TMDB, Netflix TOP 10, KMDb, NSMC, Google Search)·작품 노드를 실시간 연결해 근거 기반 추론 경로 시각화 | `KnowledgeGraphRagMap.tsx`, `server/ragEngine.ts` |
| **실시간 차트 & 아카이브** | KOBIS 일별 박스오피스 자동 동기화 + Netflix Tudum 한국 공식 TOP 10 + TMDB 2026 신작/OTT 피드 + 20년 한국 명작 DB | `server.ts`, `server/netflixTop10.ts`, `src/data/*` |
| **인터랙티브 데이터 시각화** | 1~8주 시계열 재미 추이, 줌/팬 화제성 vs 재미 산점도(`+Δ`), 6축 성향 레이더 & AI 페르소나 진단 | `Charts.tsx`, `FuturisticChartBoard.tsx`, `/api/analytics/persona` |
| **3D 멀티 플랫폼 UI** | PC 7면 `360° VR 스튜디오`(풀스크린·스튜디오 뷰·파노라마) · 매거진 스크롤 · 모바일 VR(`MobileShell` + 360° 3D 포스터 모달) | `PanoramaStudio3D.tsx`, `MobileShell.tsx`, `MobileHologramZoomModal.tsx` |
| **클라우드 시청 기록장** | Google 로그인 기반 개인 시청 기록·별점·페르소나 Firestore 영구 저장 (비로그인 시 `localStorage` 자동 폴백) | `src/firebase.ts`, `firestore.rules`, `security_spec.md` |

---

## 3. 데이터 신뢰성 원칙 (실데이터 vs 정적·추정 분리)

CineMetric은 UI와 문서에서 실시간 외부 API 데이터와 내부 큐레이션·추정 지표를 명확히 구분합니다.

- **실시간 외부/사용자 실데이터**: KOBIS 일별 박스오피스(`관객수·순위·증감`), Netflix Tudum 한국 공식 주간 TOP 10, TMDB 공식 평점·국내 OTT 공급사(`KR watch/providers`), Gemini Google Search Grounding 출처, 사용자 직접 입력 시청 기록·별점.
- **정적·휴리스틱 지표**: `src/data/`의 2023~2025 큐레이션 항목은 `YYYY 큐레이션 DB` / `큐레이션 인용`으로 표시하며, KOBIS/TMDB 단일 지표 기반의 `funScore`·6축(`axes`)·8주 추세 곡선은 내부 파생 공식 및 결정론적 추세 모델임을 UI에 명시합니다.

---

## 4. 프로젝트 구조

각 폴더의 상세 설계와 모듈 설명은 폴더 내 `README.md`를 참고하세요.

```text
.
├── api/                         # Vercel Serverless 정적 ESM 진입점 (index.mjs, README.md)
├── docs/                        # 기획서, spec.md, 모바일 기획서, hero-cron-and-updates.md, images/
├── public/                      # 정적 에셋 (아바타·샘플 코퍼스 등)
├── scripts/                     # 크론·운영 CLI 스크립트 (sync-hero-boxoffice.ts)
├── server/                      # RAG 엔진, Netflix Tudum, KMDb 파서, NSMC 태거, Hero 크론, Vercel 핸들러
├── src/
│   ├── components/              # PC 3D 스튜디오, 모바일 VR, 차트, 지식 그래프 UI (README.md)
│   ├── data/                    # 정적 카탈로그 및 20년 한국 영화·OTT 아카이브 (README.md)
│   ├── hooks/                   # Gemini TTS 음성 재생 커스텀 훅 (README.md)
│   ├── types/                   # MediaItem, RagEvidenceRef 등 공용 타입 정의 (README.md)
│   ├── utils/                   # AI 추천 응답 정규화·카탈로그 매칭 유틸 (README.md)
│   ├── App.tsx                  # 전역 상태, 데스크톱/모바일 뷰 분기, Firestore 동기화
│   ├── firebase.ts              # Firebase Auth / Firestore 초기화 및 CRUD
│   └── index.css                # Tailwind v4 토큰, 3D 홀로그램·애니메이션 스타일
├── server.ts                    # Express API 서버 (+ 개발 시 Vite 미들웨어, Vercel 호환)
├── vercel.json                  # Vercel 빌드 및 /api/* · SPA 라우팅 설정
├── firestore.rules              # Firestore 소유권·스키마·타입 검증 보안 규칙
├── firebase-blueprint.json      # Firestore 컬렉션 스키마 정의
├── security_spec.md             # 데이터 불변식 및 보안 감사 기준
└── AGENTS.md                    # 엔지니어/에이전트 작업·보안·UI 규율
```

---

## 5. 문서 인덱스

| 문서 | 대상 독자 | 설명 |
| :--- | :--- | :--- |
| [`docs/기획서.md`](./docs/%EA%B8%B0%ED%9A%8D%EC%84%9C.md) | PM · 디자이너 · 개발자 | 서비스 전체 기획서 (비전, IA, 기능 사양, 데이터 사실 원칙, KPI, 로드맵) |
| [`docs/spec.md`](./docs/spec.md) | 백엔드 · 프론트엔드 · 인프라 | 기술 명세서 (시스템 아키텍처, API 스펙, RAG 알고리즘, DB/보안, Vercel 런타임) |
| [`docs/모바일 기획서.md`](./docs/%EB%AA%A8%EB%B0%94%EC%9D%BC%20%EA%B8%B0%ED%9A%8D%EC%84%9C.md) | UX · 모바일/3D 개발자 | 모바일 VR · 3D 홀로그램 스페이스 상세 UX/인터랙션 기획서 |
| [`docs/hero-cron-and-updates.md`](./docs/hero-cron-and-updates.md) | 백엔드 · 프론트엔드 · 운영 | KOBIS 날짜 동기화, 모바일 극장/굿즈 애니메이션, 박스오피스 히어로 크론 가이드 |
| [`security_spec.md`](./security_spec.md) | 보안 · 백엔드 | Firestore 보안 불변식 및 적대적 페이로드 차단 기준 |
| [`AGENTS.md`](./AGENTS.md) | 개발자 · AI 에이전트 | 저장소 작업 규율, 보안 감사 내역, WebGL/UI 제약 규칙 |

---

## 6. 로컬 개발 및 검증

### 사전 요구사항
- **Node.js** `20+` (프로덕션 `node server.ts` 직접 실행 시 Node `22.6+` 권장)
- **Gemini API Key** (`GEMINI_API_KEY`)
- **TMDB API Key / Read Access Token** (`TMDB_API_KEY`, 선택 — 실시간 OTT/신작 동기화용)
- **KOBIS Open API Key** (`KOBIS_API_KEY`, 선택 — 공식 일별 박스오피스 동기화용)
- **Firebase 프로젝트** (`firebase-applet-config.json`, Auth Google 로그인 & Firestore 활성화)

### 설치 및 실행
```bash
npm install
cp .env.example .env
# .env에 GEMINI_API_KEY, TMDB_API_KEY, KOBIS_API_KEY 등 설정
npm run dev
```
- 단일 포트 `http://localhost:3000`에서 Express API와 Vite 개발 서버가 함께 실행됩니다.

### 배포 전 필수 검증 게이트
```bash
npm run lint     # TypeScript 정적 타입 검사 (tsc --noEmit)
npm run build    # Vite 클라이언트(dist/) + esbuild API 서버리스 번들(dist-api/index.mjs) 생성
```

---

## 7. Vercel 배포 가이드

저장소 루트에 [`vercel.json`](./vercel.json), [`api/index.mjs`](./api/index.mjs), [`server/vercelHandler.ts`](./server/vercelHandler.ts)가 사전 구성되어 있어 GitHub 연동 후 바로 Vercel에 배포할 수 있습니다.

### 1) Vercel 프로젝트 설정
- **Live Demo**: [`https://cine-metric-ruby.vercel.app/`](https://cine-metric-ruby.vercel.app/)
- **Framework Preset**: Vite (또는 Other + 루트 `vercel.json` 자동 인식)
- **Build Command**: `npm run build` (`vite build` + `esbuild`로 `dist-api/index.mjs` 생성)
- **Output Directory**: `dist`
- **Node.js Version**: `22.x` 권장

### 2) Vercel Environment Variables (필수/선택)
| 변수명 | 필수 여부 | 설명 |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | **필수** | AI 추천, 리뷰 웹 검색, 페르소나 진단, TTS, 벡터 임베딩 |
| `TMDB_API_KEY` | **권장** | 실시간 한국/OTT 신작, Netflix TOP 10 매칭, KR watch/providers |
| `KOBIS_API_KEY` | **권장** | KOBIS 일별 박스오피스 공식 순위·관객수 동기화 |
| `CRON_SECRET` | **권장** | `/api/cron/hero-sync` Bearer 인증 토큰 (Vercel Cron 자동 전송) |
| `APP_URL` | 선택 | 배포된 Vercel 서비스 URL (예: `https://cine-metric-ruby.vercel.app`) |

> ⚠️ `GEMINI_API_KEY`, `TMDB_API_KEY`, `KOBIS_API_KEY`, `CRON_SECRET`는 절대 `VITE_` 접두사를 붙이지 마세요. 모든 키는 서버리스 함수(`api/index.mjs` → `dist-api/index.mjs`) 내부에서만 참조됩니다.

### 3) 배포 후 체크리스트
1. **Firebase Authorized Domains 등록**: Firebase Console → Authentication → Settings → Authorized domains에 배포 도메인(`cine-metric-ruby.vercel.app` 등)을 추가해야 Google 로그인이 동작합니다.
2. **Firestore Rules 배포 확인**: `firestore.rules`가 최신 상태인지 확인합니다.
3. **헬스 및 실시간 API 점검**: 배포 완료 후 `/api/health`, `/api/kobis/daily`, `/api/hero/scenes`, `/api/netflix/top10`, `/api/catalog/live`, `/api/rag/stats`가 `200 OK`를 반환하는지 확인합니다.
4. **서버리스 환경 참고**: Vercel 환경(`process.env.VERCEL=1`)에서는 `.rag-cache` 영속 파일 대신 요청 라이프사이클과 `/tmp/.rag-cache` 임시 캐시를 사용하며, 상시 `setInterval` 백그라운드 동기화 대신 `vercel.json` Cron(`0 0 * * *`, 09:00 KST) 및 요청 시점 TTL 캐시로 갱신됩니다.
