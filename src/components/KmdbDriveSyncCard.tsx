import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  FileJson,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  clearDriveAccessToken,
  connectGoogleDrive,
  getDriveAccessToken,
} from "../firebase";
import type { MediaItem } from "../types/media";

interface DriveFileEntry {
  id: string;
  name: string;
  size: number;
  modifiedTime?: string;
  mimeType?: string;
  folderName: string;
}

interface RagCorpusSummary {
  totalWorks: number;
  coreWorks?: number;
  kmdbWorks?: number;
  kmdbLastSyncedAt?: string | null;
  kmdbSourceFiles?: string[];
  kmdbHeaderMap?: Record<string, string>;
}

interface SyncResultSummary {
  file: { id: string; name: string; size: number };
  parseStats: {
    totalRows: number;
    validRows: number;
    skippedRows: number;
    uniqueWorks: number;
    headerMap: Record<string, string>;
    mappedColumns: Array<{ column: string; label: string; canonicalField: string }>;
  };
  ingestStats: {
    totalKmdbWorks: number;
    newlyAdded: number;
    mergedExisting: number;
    totalRowsProcessed: number;
    syncedAt: string;
  };
}

interface KmdbDriveSyncCardProps {
  theme?: "studio" | "paper" | "mobile";
  onSelectItem?: (item: MediaItem) => void;
  onSyncComplete?: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "-";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const KmdbDriveSyncCard: React.FC<KmdbDriveSyncCardProps> = ({
  theme = "studio",
  onSelectItem,
  onSyncComplete,
}) => {
  const isPaper = theme === "paper";
  const isMobile = theme === "mobile";

  const [driveConnected, setDriveConnected] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const [connecting, setConnecting] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [syncingFileId, setSyncingFileId] = useState<string | null>(null);
  const [files, setFiles] = useState<DriveFileEntry[]>([]);
  const [folders, setFolders] = useState<Array<{ id: string; name: string }>>([]);
  const [ragSummary, setRagSummary] = useState<RagCorpusSummary | null>(null);
  const [lastSyncResult, setLastSyncResult] = useState<SyncResultSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [kmdbQuery, setKmdbQuery] = useState("");
  const [kmdbSearching, setKmdbSearching] = useState(false);
  const [kmdbResults, setKmdbResults] = useState<MediaItem[]>([]);

  const loadRagStats = useCallback(async () => {
    try {
      const res = await fetch("/api/rag/stats");
      if (!res.ok) return;
      const data = (await res.json()) as RagCorpusSummary;
      setRagSummary(data);
    } catch {
      // Non-fatal stats poll
    }
  }, []);

  const fetchDriveFiles = useCallback(async (explicitToken?: string) => {
    const token = explicitToken ?? getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }

    setLoadingFiles(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/drive/kmdb-files", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        folders?: Array<{ id: string; name: string }>;
        files?: DriveFileEntry[];
        ragStats?: RagCorpusSummary;
        error?: string;
      };
      if (res.status === 401 || res.status === 403) {
        clearDriveAccessToken();
        setDriveConnected(false);
        setFiles([]);
        setErrorMsg(data.error ?? "Google Drive 권한이 만료되었습니다. 다시 연결해 주세요.");
        return;
      }
      if (!res.ok) {
        throw new Error(data.error ?? "Google Drive 파일 목록을 가져오지 못했습니다.");
      }
      setDriveConnected(true);
      setFolders(Array.isArray(data.folders) ? data.folders : []);
      setFiles(Array.isArray(data.files) ? data.files : []);
      if (data.ragStats) setRagSummary(data.ragStats);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Google Drive 조회 실패");
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    void loadRagStats();
    if (getDriveAccessToken()) {
      void fetchDriveFiles();
    }
  }, [loadRagStats, fetchDriveFiles]);

  const handleConnectDrive = async () => {
    if (connecting) return;
    setConnecting(true);
    setErrorMsg(null);
    try {
      const { accessToken } = await connectGoogleDrive();
      setDriveConnected(true);
      await fetchDriveFiles(accessToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("popup-closed-by-user")) {
        setErrorMsg(msg || "Google Drive 연결에 실패했습니다. 팝업 허용 후 다시 시도해 주세요.");
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleStreamSync = async (file: DriveFileEntry) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      setErrorMsg("Google Drive 연결이 필요합니다.");
      return;
    }

    setSyncingFileId(file.id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/drive/kmdb-sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fileId: file.id }),
      });
      const data = (await res.json()) as SyncResultSummary & {
        ragStats?: RagCorpusSummary;
        error?: string;
      };
      if (res.status === 401 || res.status === 403) {
        clearDriveAccessToken();
        setDriveConnected(false);
        setErrorMsg(data.error ?? "Google Drive 권한이 만료되었습니다. 다시 연결해 주세요.");
        return;
      }
      if (!res.ok) {
        throw new Error(data.error ?? "스트리밍 색인에 실패했습니다.");
      }
      setLastSyncResult(data);
      if (data.ragStats) setRagSummary(data.ragStats);
      onSyncComplete?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "KMDb 스트리밍 색인 실패");
    } finally {
      setSyncingFileId(null);
    }
  };

  const handleSearchKmdb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kmdbQuery.trim() || kmdbSearching) return;
    setKmdbSearching(true);
    try {
      const res = await fetch(`/api/kmdb/search?q=${encodeURIComponent(kmdbQuery.trim())}&limit=8`);
      if (!res.ok) return;
      const data = (await res.json()) as { items?: MediaItem[] };
      setKmdbResults(Array.isArray(data.items) ? data.items : []);
    } finally {
      setKmdbSearching(false);
    }
  };

  const kmdbCount = ragSummary?.kmdbWorks ?? 0;
  const headerEntries = Object.entries(
    lastSyncResult?.parseStats.headerMap ?? ragSummary?.kmdbHeaderMap ?? {}
  ).slice(0, 8);

  return (
    <div
      className={
        isMobile
          ? "holo-panel rounded-2xl p-3.5 space-y-3"
          : isPaper
          ? "rounded-2xl border border-[#E8DCD4] bg-[#FAF4EE] p-5 space-y-3.5"
          : "rounded-2xl border border-white/12 bg-white/[0.03] p-4 space-y-3"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
              isPaper
                ? "bg-[#A13D54]/10 text-[#A13D54]"
                : "bg-sky-500/15 border border-sky-400/30 text-sky-300"
            }`}
          >
            <HardDrive className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div
              className={`text-xs font-bold flex items-center gap-1.5 ${
                isPaper ? "text-[#2E2320]" : "text-[#FAF3EE]"
              }`}
            >
              <span>Google Drive · KMDb 대용량 JSON 스트리밍 RAG 색인</span>
              {kmdbCount > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono-tabular ${
                    isPaper
                      ? "bg-[#E2EFE3] text-[#2F5736]"
                      : "bg-[#88D49E]/15 text-[#88D49E] border border-[#88D49E]/30"
                  }`}
                >
                  {kmdbCount.toLocaleString()}편 색인됨
                </span>
              )}
            </div>
            <p className={`text-[11px] truncate ${isPaper ? "text-[#73625C]" : "text-[#B8A59E]"}`}>
              내 드라이브 CineMetric 폴더의 KMDb JSON을 스트리밍으로 읽어 RAG 검색 DB에 색인합니다.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {driveConnected ? (
            <button
              type="button"
              disabled={loadingFiles}
              onClick={() => void fetchDriveFiles()}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 min-h-[40px] text-xs font-semibold transition-colors ${
                isPaper
                  ? "border border-[#D7C4BA] bg-white text-[#2E2320] hover:bg-[#F5ECE6]"
                  : "border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
              }`}
            >
              {loadingFiles ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>폴더 새로고침</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnectDrive()}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: "block" }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {connecting ? "Google Drive 연결 중..." : "Sign in with Google · Drive 연결"}
                </span>
              </div>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          className={`rounded-xl px-3 py-2 text-[11px] ${
            isPaper
              ? "border border-[#E5B8C2] bg-[#FDECEF] text-[#8F2F45]"
              : "border border-[#E0647B]/40 bg-[#E0647B]/15 text-[#FCD8DF]"
          }`}
        >
          {errorMsg}
        </div>
      )}

      {driveConnected && (
        <div className="space-y-2">
          <div
            className={`flex items-center gap-1.5 text-[11px] ${
              isPaper ? "text-[#5C4C47]" : "text-[#C9B8B0]"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#F09472]" />
            <span>
              감지된 폴더:{" "}
              {folders.length > 0 ? folders.map((f) => f.name).join(", ") : "드라이브 전체 KMDb 검색"}
            </span>
          </div>

          {loadingFiles ? (
            <div className={`text-xs py-2 flex items-center gap-2 ${isPaper ? "text-[#73625C]" : "text-[#B8A59E]"}`}>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F09472]" />
              <span>CineMetric 폴더의 JSON 파일을 불러오는 중...</span>
            </div>
          ) : files.length === 0 ? (
            <div className={`text-xs py-2 ${isPaper ? "text-[#73625C]" : "text-[#B8A59E]"}`}>
              CineMetric 폴더에서 .json 파일을 찾지 못했습니다. 파일 이름이나 폴더 위치를 확인해 주세요.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {files.map((file) => {
                const isSyncing = syncingFileId === file.id;
                const alreadyIndexed = ragSummary?.kmdbSourceFiles?.includes(file.name);
                return (
                  <div
                    key={file.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 ${
                      isPaper
                        ? "border border-[#E8DCD4] bg-white"
                        : "border border-white/10 bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <FileJson className="h-4 w-4 text-[#F09472] shrink-0" />
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-semibold truncate ${
                            isPaper ? "text-[#2E2320]" : "text-[#FAF3EE]"
                          }`}
                        >
                          {file.name}
                        </div>
                        <div
                          className={`text-[10px] font-mono-tabular ${
                            isPaper ? "text-[#73625C]" : "text-[#B8A59E]"
                          }`}
                        >
                          {file.folderName} · {formatBytes(file.size)}
                          {alreadyIndexed ? " · 색인 완료" : ""}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(syncingFileId)}
                      onClick={() => void handleStreamSync(file)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] px-3.5 min-h-[38px] text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-55 shrink-0"
                    >
                      {isSyncing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Database className="h-3.5 w-3.5" />
                      )}
                      <span>{isSyncing ? "스트리밍 색인 중..." : "스트리밍 색인"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {lastSyncResult && (
        <div
          className={`rounded-xl p-3 space-y-2 text-[11px] ${
            isPaper
              ? "border border-[#C9DEC9] bg-[#F2F8F3] text-[#2F5736]"
              : "border border-[#88D49E]/35 bg-[#88D49E]/10 text-[#D4F3DD]"
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              {lastSyncResult.file.name} 스트리밍 색인 완료 —{" "}
              {lastSyncResult.parseStats.totalRows.toLocaleString()}행 파싱 → 고유{" "}
              {lastSyncResult.parseStats.uniqueWorks.toLocaleString()}편 색인 (신규{" "}
              {lastSyncResult.ingestStats.newlyAdded.toLocaleString()}편 · 병합{" "}
              {lastSyncResult.ingestStats.mergedExisting.toLocaleString()}편)
            </span>
          </div>
          {headerEntries.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {headerEntries.map(([col, label]) => (
                <span
                  key={col}
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono-tabular ${
                    isPaper ? "bg-white/80 text-[#2E2320]" : "bg-black/25 text-[#FAF3EE]"
                  }`}
                >
                  {col}→{label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {kmdbCount > 0 && (
        <div className="space-y-2 pt-1 border-t border-white/10">
          <form onSubmit={handleSearchKmdb} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className={`h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                  isPaper ? "text-[#73625C]" : "text-[#B8A59E]"
                }`}
              />
              <input
                type="text"
                value={kmdbQuery}
                onChange={(e) => setKmdbQuery(e.target.value)}
                placeholder={`KMDb 색인 ${kmdbCount.toLocaleString()}편 검색 (제목, 감독, 제작사, 연도)`}
                className={`w-full rounded-full pl-8 pr-3 min-h-[38px] text-xs outline-none ${
                  isPaper
                    ? "border border-[#D7C4BA] bg-white text-[#2E2320]"
                    : "border border-white/15 bg-black/30 text-[#FAF3EE] placeholder:text-[#8E7D76]"
                }`}
              />
            </div>
            <button
              type="submit"
              disabled={kmdbSearching}
              className={`rounded-full px-3.5 min-h-[38px] text-xs font-semibold shrink-0 ${
                isPaper
                  ? "bg-[#2E2320] text-white"
                  : "border border-white/20 bg-white/[0.08] text-[#FAF3EE] hover:bg-white/[0.14]"
              }`}
            >
              {kmdbSearching ? "검색 중" : "DB 조회"}
            </button>
          </form>

          {kmdbResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {kmdbResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectItem?.(item)}
                  className={`text-left rounded-xl px-3 py-2 transition-colors ${
                    isPaper
                      ? "border border-[#E8DCD4] bg-white hover:border-[#A13D54]/50"
                      : "border border-white/10 bg-white/[0.04] hover:border-[#F09472]/50"
                  }`}
                >
                  <div
                    className={`text-xs font-bold truncate ${
                      isPaper ? "text-[#2E2320]" : "text-[#FAF3EE]"
                    }`}
                  >
                    {item.title} ({item.year})
                  </div>
                  <div
                    className={`text-[10px] truncate mt-0.5 ${
                      isPaper ? "text-[#73625C]" : "text-[#B8A59E]"
                    }`}
                  >
                    {item.viewershipMetric}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
