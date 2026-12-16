# `/api` — Vercel Serverless Function 어댑터

Vercel 프로덕션 환경에서 모든 `/api/*` 요청을 Express 백엔드(`server.ts`)로 연결하는 서버리스 진입점입니다.

## 파일 구성

| 파일 | 역할 |
| :--- | :--- |
| `index.mjs` | Git에 포함되는 정적 Vercel Serverless 진입점 (`maxDuration: 60` 설정 + `dist-api/index.mjs` 연결) |

## 동작 구조

```text
Client Request (/api/netflix/top10 등)
   │
   ▼ vercel.json rewrite: /api/(.*) -> /api/index
api/index.mjs (정적 ESM 래퍼 · Warm Instance 시 appPromise 재사용)
   │
   ▼ npm run build:api (esbuild -> dist-api/index.mjs 단일 ESM 번들)
server/vercelHandler.ts -> server.ts Express Router (/api/catalog/live, /api/agent/recommend, ...)
```

## Vercel 배포 시 참고사항

- `server.ts`는 `process.env.VERCEL`이 설정된 경우 Vite 개발 미들웨어나 `app.listen(3000)` 및 상시 `setInterval` 타이머를 실행하지 않고 Express 인스턴스만 반환합니다.
- 정적 클라이언트 번들(`dist/`)은 `vercel.json`에 의해 Vercel Edge CDN이 직접 서빙합니다.
- 서버리스 함수는 상태를 영구 보존하지 않으므로, RAG/외부 API 캐시는 인스턴스 메모리 및 `/tmp/.rag-cache`를 기반으로 TTL 갱신됩니다.
