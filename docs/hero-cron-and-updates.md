# KOBIS 날짜 동기화 · 모바일 극장/굿즈 애니메이션 · 히어로 자동 크론 가이드

본 문서는 CineMetric에 적용된 다음 3가지 변경 사항의 설계·동작 원리·운영 방법을 정리한 기술 문서입니다.

1. **KOBIS 날짜 새로고침 캐시 우회 및 `최신 갱신 HH:MM KST` 표시**
2. **모바일 `주변 영화관 · 굿즈` 강조 UI 및 동적 애니메이션**
3. **KOBIS 일별 박스오피스 순위 기반 히어로 자동 동기화 크론 시스템**

---

## 1. KOBIS 날짜 새로고침 및 캐시 정책

### 배경 및 원인
영화진흥위원회(KOBIS) 일별 박스오피스 API는 **전일 확정 집계(1일 지연)** 데이터를 반환합니다.  
예: `2026-12-19 KST`에 조회하면 `2026년 12월 18일(금)` 집계가 최신입니다.  
기존에는 브라우저/프록시 캐시로 인해 새로고침 시 날짜나 갱신 여부가 명확히 드러나지 않는 문제가 있었습니다.

### 적용 내용
| 계층 | 파일 | 변경 사항 |
| :--- | :--- | :--- |
| **Server** | `server.ts` | `/api/kobis/daily`, `/api/catalog/live` 응답에 `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate`, `Pragma: no-cache` 헤더 강제. `/api/catalog/live`에 `kobisSyncedAt` 필드 추가 |
| **Client** | `src/App.tsx` | `fetchKobisDaily`, `fetchLiveCatalog` 호출 시 `cache: "no-store"` 및 `&_t=${Date.now()}` 쿼리 부여. 수동 새로고침(`force=true`) 시 `fetchKobisDaily(true)` 완료 후 `fetchLiveCatalog(true)`를 순차 호출하고 `kobisDate`, `kobisSyncedAt`, `kobisKstDate`를 항상 최신값으로 덮어씀 |
| **Mobile UI** | `src/components/MobileShell.tsx` | 상단 헤더에 `KOBIS {전일 확정일}`과 함께 `최신 갱신 HH:MM KST`를 2줄로 표시하고, 새로고침 버튼 터치 영역을 확대(`h-9 w-9`) |
| **Desktop UI** | `src/App.tsx` | 동기화 버튼 `title` 툴팁에 `KOBIS 전일 확정 집계 (...) · 최근 갱신 HH:MM KST` 노출 |

---

## 2. 모바일 `주변 영화관 · 굿즈` 강조 UI 및 동적 애니메이션

모바일 3D 작품 모달(`MobileHologramZoomModal.tsx`)에서 기존 작은 텍스트 링크였던 진입점을 눈에 띄는 인터랙티브 CTA와 탭으로 개편했습니다.

### 애니메이션 클래스 (`src/index.css`)
모든 애니메이션은 **GPU 합성 속성(`transform`, `opacity`)** 중심으로 작성했으며, **`@media (prefers-reduced-motion: reduce)`** 설정 시 자동으로 비활성화됩니다. 또한 WebGL 캔버스 위 패널에는 `backdrop-blur`를 사용하지 않는 저장소 규율을 준수합니다.

| 클래스 | 효과 | 적용 위치 |
| :--- | :--- | :--- |
| `.cinema-cta-shimmer` | 대각선 광택 스윕(3.4s 주기) | 포스터 프리뷰 대형 CTA, 리뷰 탭 퀵 점프 버튼, `내 현재 위치로 찾기` 버튼 |
| `.cinema-pin-bounce` | 지도 핀 상하 바운스(2.2s 주기) | `극장·굿즈` 탭 아이콘, 대형 CTA 아이콘 |
| `.cinema-beacon-ring` | 확장형 레이더 맥동 링(2.1s 주기) | 비활성 `극장·굿즈` 탭 핀, 대형 CTA 배지, 위치 찾기 버튼 |
| `.cinema-tab-glow` | 에메랄드→시안 테두리 발광(2.8s 주기) | 비활성 `극장·굿즈` 상단 탭 |
| `.cinema-stage-enter` | 위로 10px 슬라이드 + 스케일 진입(0.32s) | `극장·굿즈` 탭 전환 본문 |
| `.cinema-stagger-item` | `--stagger-idx` 기반 순차 등장(55ms 간격) | CGV/롯데/메가박스 예매 카드, OTT 바로가기 및 도서·굿즈·OST 카드 |

### 접근성 및 터치 규율
- 대형 `주변 영화관 · 원작 굿즈` CTA: **`min-h-[56px]`** 확보
- `내 현재 위치로 찾기` 버튼: **`min-h-[44px]`** 확보
- 예매·OTT·굿즈 카드: **`min-h-[52px~54px]`** + `active:scale-[0.98]` 촉각 피드백
- 상단 4탭 스위처(`극장·굿즈`): 비활성 시 맥동 링·발광, 활성 시 에메랄드-시안-코랄 그라데이션 강조

---

## 3. 박스오피스 순위 기반 히어로 자동 동기화 크론

### 아키텍처 흐름

```text
[Vercel Cron: 0 0 * * * (09:00 KST)]   [Linux crontab: npm run cron:hero]
                 │                                      │
                 ▼                                      ▼
        GET/POST /api/cron/hero-sync      scripts/sync-hero-boxoffice.ts
                 │                        (서버 미기동 시 KOBIS 직접 조회 폴백)
                 ▼                                      │
          syncKobisDaily(true)                          │
                 │                                      ▼
                 └────────► server/heroSync.ts ◄────────┘
                                 │
                                 ▼
              .rag-cache/hero_scenes.json (Vercel: /tmp/.rag-cache/)
                                 │
                                 ▼
                     GET /api/hero/scenes (no-store)
                                 │
                                 ▼
            src/App.tsx (PC 3D 스튜디오 · PC 스크롤 · MobileShell)
```

### 핵심 파일
- **`server/heroSync.ts`**: 공용 히어로 빌드·영속 저장(`hero_scenes.json`)·상수 시간 Bearer 인증(`timingSafeBearerCheck`) 모듈
- **`server.ts`**:
  - `syncKobisDaily()` 완료 시 `buildHeroScenesFromKobis()`로 TOP 5 자동 갱신
  - `GET /api/hero/scenes`, `GET/POST /api/cron/hero-sync` 라우트 제공
  - 상시 Node 서버(`startServer()`)의 30분 주기 백그라운드 체크와 자동 연동
- **`scripts/sync-hero-boxoffice.ts`**: 단독 실행 가능한 CLI 스크립트 (`npm run cron:hero`)
- **`vercel.json`**: 매일 `00:00 UTC`(**09:00 KST**) 자동 실행 Cron 등록
- **`src/App.tsx` / `src/components/MobileShell.tsx`**:
  - 마운트 및 KOBIS 수동 새로고침 시 `/api/hero/scenes`를 읽어 `heroScenes` 상태 동기화
  - 신규 박스오피스 작품에 매칭된 YouTube 예고편 ID가 없으면 예고편 `<iframe>` 및 토글 버튼을 자동 숨김 처리
  - 포스터 로드 실패 시 정적 `HERO_SCENES` 아트워크로 자동 폴백
  - `TOP N` / `박스오피스 N위` 배지 및 일일·누적 관객수 태그 표시

---

## 4. API 명세

### `GET /api/hero/scenes`
현재 박스오피스 순위대로 정렬된 히어로 TOP 5 목록을 반환합니다. (`Cache-Control: no-store`)

```json
{
  "scenes": [
    {
      "rank": 1,
      "src": "/api/poster-proxy?url=...",
      "channelLabel": "KOBIS 공식 집계 (2026년 12월 18일(금))",
      "title": "박스오피스 1위 · 범죄·액션",
      "tag": "박스오피스 1위 · 일 423,770명 · 누적 147.7만",
      "quote": "줄거리 요약 또는 흥행 통계 한마디",
      "workTitle": "어벤져스: 둠스데이",
      "targetDate": "2026년 12월 18일(금)",
      "audiCnt": 423770,
      "rankDelta": 0
    }
  ],
  "targetDate": "2026년 12월 18일(금)",
  "syncedAt": "2026-12-19T11:55:29.140Z",
  "source": "kobis_cron"
}
```

### `GET / POST /api/cron/hero-sync`
KOBIS 일별 박스오피스를 강제 동기화(`syncKobisDaily(true)`)하고 히어로 TOP 5를 재정렬·저장합니다.

- **응답 (200 OK)**:
```json
{
  "ok": true,
  "targetDate": "2026년 12월 18일(금)",
  "syncedAt": "2026-12-19T11:55:29.140Z",
  "count": 5,
  "topTitles": ["1위 어벤져스: 둠스데이", "2위 듄: 파트 3", "..."],
  "scenes": [ ... ]
}
```
- **인증 실패 (401 Unauthorized)**: `CRON_SECRET` 불일치 또는 비허용 외부 호출
- **업스트림 오류 (502 Bad Gateway)**: KOBIS API 호출 실패

---

## 5. 인증 및 보안 정책 (`CRON_SECRET`)

| 환경 | 인증 동작 |
| :--- | :--- |
| **`CRON_SECRET` 설정됨 (권장)** | `Authorization: Bearer <CRON_SECRET>` 헤더가 정확히 일치해야 통과 (`crypto.timingSafeEqual` 상수 시간 비교) |
| **Vercel 프로덕션 (`CRON_SECRET` 미설정)** | Vercel 내부 크론 헤더(`x-vercel-cron: 1`)가 있는 요청만 허용, 일반 외부 호출은 `401` 차단 |
| **로컬/일반 Node (`CRON_SECRET` 미설정)** | 루프백 주소(`127.0.0.1`, `::1`)에서만 허용 |

> `.env.example`에는 플레이스홀더(`CRON_SECRET=""`)만 유지하며, 실제 비밀값은 `.env` 또는 Vercel Environment Variables에만 등록하세요.

---

## 6. 스케줄링 설정 방법

### 방법 A. Vercel Cron (배포 기본값)
[`vercel.json`](../vercel.json)에 이미 설정되어 있습니다.

```json
"crons": [
  {
    "path": "/api/cron/hero-sync",
    "schedule": "0 0 * * *"
  }
]
```
- **실행 시각**: 매일 `00:00 UTC` = **`09:00 KST`** (KOBIS 전일 확정 집계 이후)
- **설정 단계**: Vercel Dashboard → Project Settings → Environment Variables에 `CRON_SECRET`을 등록하고 재배포하면, Vercel Cron이 실행 시 자동으로 `Authorization: Bearer <CRON_SECRET>` 헤더를 포함합니다.
- **참고**: Vercel Hobby 플랜은 일 1회 주기의 Cron Job을 지원하며, 서버리스 환경에서는 파일 캐시가 `/tmp/.rag-cache/hero_scenes.json`(인스턴스 휘발성)에 저장됩니다. 콜드 스타트 시 파일이 비어 있으면 `/api/hero/scenes`가 즉시 `syncKobisDaily(false)`로 재생성합니다.

### 방법 B. Linux / VPS `crontab`
로컬/자체 서버에서 `crontab -e`로 아래 한 줄을 등록하세요.

```cron
# 매일 오전 9시 KOBIS 박스오피스 순위로 히어로 자동 갱신
0 9 * * * cd /경로/cine-metric && npm run cron:hero >> /tmp/hero-cron.log 2>&1
```
- 특정 원격 서버 URL을 호출하려면 환경변수 `HERO_SYNC_URL`과 `CRON_SECRET`을 함께 지정합니다.
- JSON 로그가 필요하면 `npm run cron:hero -- --json` 옵션을 사용합니다.

### 방법 C. GitHub Actions (외부 스케줄러 선택)
Vercel 외에 별도 스케줄러를 쓰고 싶다면 `.github/workflows/hero-cron.yml`에 매일 `0 0 * * *`로 `POST https://cine-metric-ruby.vercel.app/api/cron/hero-sync` (`Authorization: Bearer ${{ secrets.CRON_SECRET }}`)를 호출하는 워크플로를 둘 수 있습니다.

---

## 7. 검증 체크리스트

```bash
# 1) 타입 검사 및 빌드 (클라이언트 + Vercel API 번들)
npm run lint
npm run build

# 2) 캐시 우회 헤더 점검
curl -sS -D - -o /dev/null http://127.0.0.1:3000/api/kobis/daily | grep -iE "^HTTP|cache-control|pragma"

# 3) 크론 수동 실행 및 결과 확인
curl -sS -X POST http://127.0.0.1:3000/api/cron/hero-sync
curl -sS http://127.0.0.1:3000/api/hero/scenes

# 4) 단독 CLI 스크립트 실행
npm run cron:hero
```
