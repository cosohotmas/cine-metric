# CineMetric — 국내 영화·OTT 시청률 AI 큐레이터

영화진흥위원회(KOBIS) 일별 박스오피스 실시간 동기화 데이터, OTT 화제성·시청률 지표, 그리고 지난 20년간의 한국 영화·시리즈 명작 아카이브를 결합해 **TOP 10 AI 맞춤 추천**, **실시간 웹 검색 기반 리뷰 분석**, **시계열·분포 차트**, **개인 시청 기록장 및 6축 취향 레이더**를 제공하는 풀스택 미디어 인텔리전스 웹 애플리케이션입니다.

데스크톱(3D 1:1 큐레이터 스튜디오 · 매거진 뷰)과 모바일(Three.js 기반 3D 홀로그램 VR 공간 인터페이스) 환경을 모두 지원합니다.

---

## 주요 기능

### 1. AI 큐레이터 ‘세린’ (TOP 10 맞춤 추천 & 실시간 리뷰 검색)
- **WebGL 2.5D 라이브 아바타 (`AnimatedCuratorPortrait`)**: 블루스크린 크로마키 분리 및 시선·눈 깜빡임·입 모양·제스처 실시간 모션을 지원하는 AI 큐레이터 세린이 추천과 리뷰를 안내합니다.
- **실시간 한국어 음성 브리핑 (`useSerinVoice` / `/api/tts`)**: Gemini TTS(`gemini-3.8-flash-lite-tts`) 기반의 자연스러운 음성 해설을 제공합니다.
- **TOP 10 맞춤 추천 (`/api/agent/recommend`)**: 현재 기분, 장르, 시청 상황, 플랫폼과 사용자의 **최근 20년 아카이브 + KOBIS 실시간 상영작 + 이미 본 작품 제외 필터**를 반영해 TOP 10 작품을 추천합니다.
- **실시간 웹 리뷰 검색 (`/api/reviews/search`)**: Google Search Grounding을 활용해 최신 영화·OTT 작품의 실관람평, 장점/주의 포인트, 6축 점수(몰입·긴장·템포·유쾌·감동·재시청)와 출처 링크를 구조화해 제공합니다.

### 2. 실시간 KOBIS 박스오피스 동기화 & 20년 한국 영화·OTT 아카이브
- **KOBIS 일별 박스오피스 자동 동기화 (`/api/kobis/daily`)**: KST 날짜 기준 1일 1회 자동 동기화 및 6시간 캐시, 수동 즉시 갱신(`?force=1`), KOBIS 공식 포스터 프록시(`/api/poster-proxy`)를 제공합니다.
- **20년 아카이브 DB (`src/data/koreanArchive20Y.ts`)**: 2003년~2024년 이후까지 한국 대표 영화·시리즈 명작 데이터를 포함해 최신 흥행작과 명작을 함께 탐색·추천할 수 있습니다.

### 3. 인터랙티브 데이터 시각화 (`Charts.tsx`)
- **시계열 재미 순위 (`FunRankingBars`)**: 비교함에 담은 최대 작품들의 1~8주차 재미·화제성·몰입·재시청 추이를 비교합니다.
- **화제성 vs 재미 분포 (`FunVsPopularityScatter`)**: 휠 확대/축소, 포인터 드래그 상하좌우 이동, 4방향 팬 버튼, 기대 대비 초과 만족(`+Δ`) 회귀선 및 과밀 라벨 자동 숨김을 지원합니다.
- **6축 시청 성향 레이더 (`TasteRadarChart`)**: 한국 평균 대비 내 취향 밸런스를 시각화하고, Gemini 기반 **AI 시청 페르소나 진단(`/api/analytics/persona`)**을 제공합니다.

### 4. 검색형 시청 기록장 & Firebase 클라우드 동기화
- **검색 기반 추가**: 로컬 목업 리스트 나열 대신 20년 DB 즉시 검색 + 미등록 작품 실시간 웹 검색 추가로 실제 시청 이력을 기록합니다.
- **Google 로그인 & Firestore 영구 저장**: `users/{userId}` 및 `users/{userId}/watched/{itemId}` 컬렉션에 개인 시청 기록, 별점, AI 페르소나 진단을 안전하게 저장합니다.

### 5. 모바일 VR 3D 홀로그램 모드 (`MobileShell`)
- 화면 폭 `768px` 미만에서 자동 진입하며, 상단 `PC` / `모바일 VR` 버튼으로 언제든 전환할 수 있습니다.
- **Three.js 3D 스테이지 (`MobileVrSpaceCanvas`)**: 자이로·터치 패럴랙스 카메라와 홀로그램 바닥 그리드를 배경으로 세린 모델 전체가 입체 공간에 배치됩니다.
- **3D 홀로그램 메뉴 & 포스터 캐러셀 (`MobileSpatialCarousel`)**: 3D 원근 회전 카드, 미니 6축 레이더, 스와이프 관성 탐색을 제공합니다.
- **3D 줌인 입체 포스터 & 홀로그램 레이더 모달 (`MobileHologramZoomModal`)**: 작품 선택 시 3D 홀로그램 공간으로 줌인 전환되며, 손가락으로 360° 회전 가능한 입체 포스터(뒷면 스펙 플레이트 포함)와 기울일 수 있는 6축 홀로그램 레이더를 조작할 수 있습니다.
- 상세 설계는 [`docs/모바일 기획서.md`](./docs/모바일%20기획서.md)를 참고하세요.

---

## 기술 스택

| 영역 | 기술 |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React |
| **3D / Graphics** | Three.js (`RoomEnvironment`, WebGL), 커스텀 GLSL 2.5D 셰이더, CSS 3D Transform |
| **Backend** | Node.js, Express (`server.ts`), `tsx` |
| **AI & Grounding** | `@google/genai` (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`, `gemini-3.8-flash-lite-tts`) + Google Search Grounding |
| **Database & Auth** | Firebase Authentication (Google Sign-In), Cloud Firestore |
| **External Data** | KOBIS 일별 박스오피스 API, TVMaze 포스터 보조 조회, 허용 호스트 이미지 프록시 |

---

## 프로젝트 구조

```text
.
├── docs/
│   └── 모바일 기획서.md               # 모바일 VR·3D 홀로그램 UX/아키텍처 기획서
├── public/                            # 정적 에셋
├── src/
│   ├── components/
│   │   ├── AnimatedCuratorPortrait.tsx # WebGL 크로마키 2.5D 라이브 아바타
│   │   ├── Charts.tsx                  # 시계열 막대, 줌/팬 산점도, 6축 레이더
│   │   ├── DetailModal.tsx             # 데스크톱 작품 상세·리뷰·별점 모달
│   │   ├── FuturisticChartBoard.tsx    # 통합 차트·20년 DB 검색 보드
│   │   ├── MobileHologramZoomModal.tsx # 모바일 3D 입체 포스터(360°) & 홀로그램 레이더
│   │   ├── MobileShell.tsx             # 모바일 VR 4탭 셸 (큐레이터/차트/분포/기록장)
│   │   ├── MobileSpatialCarousel.tsx   # 모바일 허공 3D 포스터 캐러셀
│   │   ├── MobileVrSpaceCanvas.tsx     # 모바일 Three.js VR 공간 배경 엔진
│   │   ├── PanoramaStudio3D.tsx        # 데스크톱 3D 파노라마 스튜디오
│   │   ├── PosterImage.tsx             # 라이선스 포스터 & 에디토리얼 폴백 렌더러
│   │   └── VirtualCuratorStage.tsx     # 데스크톱 1:1 큐레이터 스테이지
│   ├── data/
│   │   ├── koreanArchive20Y.ts         # 지난 20년 한국 영화·시리즈 명작 DB
│   │   └── koreanCatalog.ts            # 최신 OTT·박스오피스 카탈로그 및 옵션
│   ├── hooks/
│   │   └── useSerinVoice.ts            # Gemini TTS 음성 재생 훅
│   ├── types/
│   │   └── media.ts                    # MediaItem, WatchedEntry 등 공용 타입
│   ├── App.tsx                         # 전역 상태, 뷰 분기, Firestore 동기화
│   ├── firebase.ts                     # Firebase Auth / Firestore 초기화 및 CRUD
│   └── index.css                       # Tailwind v4 설정, 3D 홀로그램 스타일 및 키프레임
├── firebase-applet-config.json         # Firebase 웹 앱 설정
├── firebase-blueprint.json             # Firestore 데이터 스키마 정의
├── firestore.rules                     # 사용자 소유권 기반 Firestore 보안 규칙
├── server.ts                           # Express API 서버 + Vite 미들웨어
├── .env.example                        # 환경 변수 템플릿
└── package.json
```

---

## 시작하기

### 1. 사전 요구사항
- Node.js 20 이상
- Gemini API 키 (`GEMINI_API_KEY`)
- Firebase 프로젝트 (Auth Google 로그인 & Firestore 활성화)

### 2. 설치 및 환경 변수 설정
```bash
npm install
cp .env.example .env
```

`.env` 파일에 필요한 값을 입력합니다:
```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 3. 개발 서버 실행
```bash
npm run dev
```
브라우저에서 `http://localhost:3000`으로 접속합니다. Express 서버와 Vite 개발 미들웨어가 단일 포트(`3000`)에서 함께 실행됩니다.

### 4. 프로덕션 빌드 및 검증
```bash
npm run lint     # TypeScript 타입 검사 (tsc --noEmit)
npm run build    # Vite 프로덕션 번들 빌드
npm run start    # Node 서버 실행 (PORT=3000)
```

---

## 주요 API 엔드포인트

| 메서드 | 경로 | 설명 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | 서버 헬스체크 |
| `GET` | `/api/kobis/daily` | KOBIS 일별 박스오피스 TOP 10 조회 (`?force=1` 강제 동기화) |
| `GET` | `/api/poster-proxy` | 허용 호스트(KOBIS, TVMaze) 포스터 이미지 프록시 |
| `POST` | `/api/agent/recommend` | 기분·장르·상황·시청 제외 이력 기반 AI TOP 10 추천 |
| `POST` | `/api/reviews/search` | Google Search Grounding 기반 실시간 작품 리뷰·평점 검색 |
| `POST` | `/api/analytics/persona` | 시청 기록 기반 사용자 취향 페르소나 AI 진단 |
| `POST` | `/api/tts` | 세린 큐레이터 한국어 음성 합성(WAV) |

---

## Firestore 보안 모델

`firestore.rules` 및 `firebase-blueprint.json`을 통해 사용자별 최소 권한 원칙을 적용합니다.
- `/users/{userId}`: 로그인한 본인(`request.auth.uid == userId`)만 프로필 및 AI 페르소나 데이터 읽기/쓰기 가능
- `/users/{userId}/watched/{itemId}`: 본인 UID와 `ownerId`가 일치하는 경우에만 시청 기록 및 별점 생성·수정·삭제 가능
