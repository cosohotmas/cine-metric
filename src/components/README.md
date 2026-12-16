# `/src/components` — UI · 3D 스튜디오 · 데이터 시각화 컴포넌트

데스크톱 `360° VR 스튜디오`, 매거진 스크롤, 모바일 `3D 홀로그램 VR`, 지식 그래프 RAG, 차트 및 상세 모달을 담당하는 React 컴포넌트 계층입니다.

## 컴포넌트 맵

### 1) 3D 공간 · 스테이지
| 컴포넌트 | 설명 |
| :--- | :--- |
| `PanoramaStudio3D.tsx` | PC용 7면 N각형 버추얼 LED 볼륨(`Three.js` + `CSS3DRenderer`). `focus`(100% 풀스크린) / `stage` / `panorama` 3단계 뷰와 360° 드래그 회전 제공 |
| `VirtualCuratorStage.tsx` | 데스크톱 1:1 AI 큐레이터 ‘세린’ 전용 콘솔(기분/장르/상황/플랫폼 선택, TOP 10 추천, 실시간 웹 리뷰 검색) |
| `AnimatedCuratorPortrait.tsx` | WebGL 2.5D 크로마키 분리·블루 디스필·시선 추적·TTS 립싱크 아바타 (`framing="waist" \| "full"`) |
| `MobileVrSpaceCanvas.tsx` | 모바일 전용 Three.js VR 배경(다크 그리드 바닥, 자이로/터치 패럴랙스, Software WebGL `fenceSync` 프레임 페이싱) |

### 2) 모바일 VR UI
| 컴포넌트 | 설명 |
| :--- | :--- |
| `MobileShell.tsx` | 모바일 4탭(`curator`, `charts`, `analytics`, `journal`) VR 홀로그램 셸 |
| `MobileSpatialCarousel.tsx` | 3D 원근 회전 포스터 캐러셀 + 미니 6축 레이더 + 스와이프 관성 스냅 |
| `MobileHologramZoomModal.tsx` | 360° 터치 회전 입체 포스터 + 기울일 수 있는 6축 홀로그램 레이더 + 리뷰/별점 모달 |

### 3) 데이터 시각화 · 지식 그래프 · 유틸 UI
| 컴포넌트 | 설명 |
| :--- | :--- |
| `KnowledgeGraphRagMap.tsx` | 추천 의도 → 데이터 출처(KOBIS·TMDB·KMDb·NSMC·Google Search·Gemini RAG) → 작품 3열 근거 맵 (실제 근거 기반 엣지만 연결, 근거 없는 작품 구분 표기) |
| `Charts.tsx` | `FunRankingBars`(1~8주 추정 추이), `FunVsPopularityScatter`(휠 줌·드래그 팬·4방향 이동 산점도), `TasteRadarChart`(6축 레이더) |
| `FuturisticChartBoard.tsx` | 통합 차트 탐색, 20년 DB 검색, 스포트라이트 레일, 3D 커버플로우 HUD 보드 |
| `DetailModal.tsx` | 데스크톱 상세 텔레메트리·6축 비교·`사실 근거 · 출처 문서`(큐레이션 인용 vs 실관람 웹 리뷰 구분) 모달 |
| `KmdbDriveSyncCard.tsx` | Google Drive OAuth 연동 KMDb JSON 스트리밍 동기화 카드 |
| `PosterImage.tsx` | 라이선스 포스터 프록시 로드 및 에디토리얼 폴백 포스터 렌더러 |
| `ErrorBoundary.tsx` | 3D/VR 캔버스 런타임 예외 격리 및 안전 복구 UI |

## 구현 규율

- **WebGL 오버레이 블러 금지**: `PanoramaStudio3D`, `MobileVrSpaceCanvas` 위에 올라가는 패널(`.holo-panel`, 헤더, 도크)에는 `backdrop-blur` / `backdrop-filter`를 사용하지 않고 반투명 그라데이션을 사용합니다.
- **외부 출처 링크 안전성**: 웹 그라운딩/TMDB 링크는 `^https?://` 스킴만 허용하고 `rel="noopener noreferrer"`를 부여합니다.
