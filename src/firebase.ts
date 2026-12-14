import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from "firebase/auth";
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  serverTimestamp,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import type { DailySnapshotPoint, MediaItem, WatchedEntry } from "./types/media";

const app = initializeApp(firebaseConfig);
const configuredDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = configuredDbId ? getFirestore(app, configuredDbId) : getFirestore(app);
export const auth = getAuth(app);

export const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.readonly"] as const;

const googleProvider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: "select_account" });

// Strictly in-memory OAuth token cache (never persisted to localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isDriveSigningIn = false;

export type { User };

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
void testConnection();

export function sanitizeFirestoreId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return cleaned.length > 0 ? cleaned : "item_default";
}

function formatWatchedDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 10);
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export async function signInWithGoogle(): Promise<User> {
  isDriveSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedDriveAccessToken = credential.accessToken;
    }
    return result.user;
  } finally {
    isDriveSigningIn = false;
  }
}

export async function connectGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  isDriveSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Google Drive 접근 토큰을 발급받지 못했습니다. 다시 로그인해 주세요.");
    }
    cachedDriveAccessToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isDriveSigningIn = false;
  }
}

export async function signOutUser(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isDriveSigningIn) {
      cachedDriveAccessToken = null;
    }
    callback(user);
  });
}

export interface CloudUserProfile {
  personaTitle?: string;
  personaSummary?: string;
}

export async function ensureUserProfile(user: User): Promise<CloudUserProfile> {
  const uid = sanitizeFirestoreId(user.uid);
  const path = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  const displayName = (user.displayName?.trim() || user.email?.split("@")[0]?.trim() || "시청자").slice(0, 100);
  const photoURL =
    user.photoURL && user.photoURL.length <= 500 ? user.photoURL : undefined;

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {};
    }

    const data = snap.data() as {
      displayName?: string;
      photoURL?: string;
      personaTitle?: string;
      personaSummary?: string;
    };

    if (
      data.displayName !== displayName ||
      (photoURL && data.photoURL !== photoURL)
    ) {
      await updateDoc(userRef, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      personaTitle: typeof data.personaTitle === "string" ? data.personaTitle : undefined,
      personaSummary: typeof data.personaSummary === "string" ? data.personaSummary : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserPersona(
  uidRaw: string,
  personaTitle: string,
  personaSummary: string
): Promise<void> {
  const uid = sanitizeFirestoreId(uidRaw);
  const path = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  try {
    await updateDoc(userRef, {
      personaTitle: personaTitle.trim().slice(0, 120),
      personaSummary: personaSummary.trim().slice(0, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadWatchedEntries(uidRaw: string): Promise<WatchedEntry[]> {
  const uid = sanitizeFirestoreId(uidRaw);
  const path = `users/${uid}/watched`;
  try {
    const q = query(
      collection(db, "users", uid, "watched"),
      where("ownerId", "==", uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: WatchedEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as {
        itemId?: string;
        userRating?: number;
        watchedAt?: string;
        title?: string;
        genre?: string;
      };
      if (typeof d.itemId === "string" && typeof d.userRating === "number") {
        items.push({
          itemId: d.itemId,
          userRating: Math.min(5, Math.max(1, d.userRating)),
          watchedAt: formatWatchedDate(d.watchedAt),
          title: typeof d.title === "string" ? d.title : undefined,
          genre: typeof d.genre === "string" ? d.genre : undefined,
        });
      }
    });
    return items.sort((a, b) => b.watchedAt.localeCompare(a.watchedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertWatchedEntry(
  uidRaw: string,
  item: Pick<MediaItem, "id" | "title" | "genre">,
  rating: number,
  watchedAt?: string
): Promise<WatchedEntry> {
  const uid = sanitizeFirestoreId(uidRaw);
  const itemId = sanitizeFirestoreId(item.id);
  const path = `users/${uid}/watched/${itemId}`;
  const entryRef = doc(db, "users", uid, "watched", itemId);
  const safeRating = Math.min(5, Math.max(1, Number(rating) || 4));
  const safeTitle = (item.title || "작품").trim().slice(0, 140);
  const safeGenre = (item.genre || "드라마·휴먼").trim().slice(0, 60);
  const safeWatchedAt = formatWatchedDate(watchedAt);

  try {
    const existing = await getDoc(entryRef);
    if (existing.exists()) {
      await updateDoc(entryRef, {
        userRating: safeRating,
        title: safeTitle,
        genre: safeGenre,
        watchedAt: safeWatchedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(entryRef, {
        ownerId: uid,
        itemId,
        title: safeTitle,
        genre: safeGenre,
        userRating: safeRating,
        watchedAt: safeWatchedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      itemId,
      userRating: safeRating,
      watchedAt: safeWatchedAt,
      title: safeTitle,
      genre: safeGenre,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteWatchedEntry(uidRaw: string, rawItemId: string): Promise<void> {
  const uid = sanitizeFirestoreId(uidRaw);
  const itemId = sanitizeFirestoreId(rawItemId);
  const path = `users/${uid}/watched/${itemId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "watched", itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserRagWorks(uidRaw: string): Promise<MediaItem[]> {
  const uid = sanitizeFirestoreId(uidRaw);
  const path = `users/${uid}/ragWorks`;
  try {
    const q = query(
      collection(db, "users", uid, "ragWorks"),
      where("ownerId", "==", uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: MediaItem[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as {
        workId?: string;
        title?: string;
        originalTitle?: string;
        type?: "영화" | "OTT 시리즈";
        year?: number;
        platforms?: string[];
        genre?: string;
        viewershipMetric?: string;
        popularityIndex?: number;
        funScore?: number;
        criticSummary?: string;
        sourceSummary?: string;
        sourceUrls?: string[];
        pros?: string[];
        cons?: string[];
        verifiedAt?: string;
      };
      if (typeof d.title === "string" && typeof d.workId === "string") {
        const safeUrls = Array.isArray(d.sourceUrls)
          ? d.sourceUrls.filter((u) => /^https?:\/\//i.test(u))
          : [];
        items.push({
          id: d.workId,
          title: d.title,
          originalTitle: typeof d.originalTitle === "string" ? d.originalTitle : d.title,
          type: d.type === "영화" ? "영화" : "OTT 시리즈",
          year: typeof d.year === "number" ? d.year : 2025,
          platforms: (Array.isArray(d.platforms) && d.platforms.length > 0
            ? d.platforms
            : ["Netflix"]) as MediaItem["platforms"],
          genre: (typeof d.genre === "string" ? d.genre : "드라마·휴먼") as MediaItem["genre"],
          runtimeLabel: d.type === "영화" ? "영화" : "시리즈",
          viewershipMetric: typeof d.viewershipMetric === "string" ? d.viewershipMetric : "웹 RAG 검증 완료",
          popularityIndex: typeof d.popularityIndex === "number" ? d.popularityIndex : 85,
          ratingPercent: 18.0,
          rankDelta: 0,
          funScore: typeof d.funScore === "number" ? d.funScore : 85,
          axes: {
            immersion: typeof d.funScore === "number" ? d.funScore : 85,
            tension: 76,
            humor: 62,
            emotion: 75,
            rewatch: 80,
            pacing: 82,
          },
          moods: ["짜릿한 긴장감"],
          situations: ["주말 밤 정주행"],
          criticSummary: typeof d.criticSummary === "string" ? d.criticSummary : "",
          pros: Array.isArray(d.pros) ? d.pros : [],
          cons: Array.isArray(d.cons) ? d.cons : [],
          sampleReviews: [],
          groundingSources: safeUrls.map((uri) => ({ title: uri, uri })),
          sourceSummary: typeof d.sourceSummary === "string" ? d.sourceSummary : undefined,
          verifiedAt: typeof d.verifiedAt === "string" ? d.verifiedAt : undefined,
          isUserSearched: true,
        });
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertUserRagWork(uidRaw: string, item: MediaItem): Promise<void> {
  const uid = sanitizeFirestoreId(uidRaw);
  const workId = sanitizeFirestoreId(item.id || item.title);
  const path = `users/${uid}/ragWorks/${workId}`;
  const ref = doc(db, "users", uid, "ragWorks", workId);

  const safePlatforms = (item.platforms?.length ? item.platforms : ["Netflix"])
    .map((p) => String(p).slice(0, 40))
    .slice(0, 6);
  const safeUrls = (item.groundingSources ?? [])
    .map((s) => s.uri)
    .filter((u) => /^https?:\/\//i.test(u))
    .map((u) => u.slice(0, 400))
    .slice(0, 6);
  const safePros = (item.pros ?? []).map((s) => String(s).slice(0, 200)).slice(0, 6);
  const safeCons = (item.cons ?? []).map((s) => String(s).slice(0, 200)).slice(0, 6);
  const verifiedAt = formatWatchedDate(item.verifiedAt);

  const basePayload = {
    title: (item.title?.trim() || "작품").slice(0, 140),
    originalTitle: (item.originalTitle?.trim() || item.title?.trim() || "Title").slice(0, 160),
    type: item.type === "영화" ? "영화" : "OTT 시리즈",
    year: Math.min(2100, Math.max(1900, Math.round(Number(item.year) || 2025))),
    platforms: safePlatforms,
    genre: (item.genre?.trim() || "드라마·휴먼").slice(0, 60),
    viewershipMetric: (item.viewershipMetric?.trim() || "실시간 검증 집계").slice(0, 200),
    popularityIndex: Math.min(100, Math.max(0, Number(item.popularityIndex) || 80)),
    funScore: Math.min(100, Math.max(0, Number(item.funScore) || 80)),
    criticSummary: (item.criticSummary || "").trim().slice(0, 800),
    sourceSummary: (item.sourceSummary?.trim() || "실시간 웹 검색 RAG 누적").slice(0, 160),
    sourceUrls: safeUrls,
    pros: safePros,
    cons: safeCons,
    verifiedAt,
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, basePayload);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        workId,
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserDailySnapshots(uidRaw: string): Promise<DailySnapshotPoint[]> {
  const uid = sanitizeFirestoreId(uidRaw);
  const path = `users/${uid}/dailySnapshots`;
  try {
    const q = query(
      collection(db, "users", uid, "dailySnapshots"),
      where("ownerId", "==", uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const points: DailySnapshotPoint[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Partial<DailySnapshotPoint>;
      if (
        typeof d.workId === "string" &&
        typeof d.title === "string" &&
        typeof d.snapshotDate === "string" &&
        typeof d.popularityIndex === "number" &&
        typeof d.funScore === "number"
      ) {
        points.push({
          workId: d.workId,
          title: d.title,
          snapshotDate: d.snapshotDate,
          rank: Number(d.rank) || 0,
          audiCnt: Number(d.audiCnt) || 0,
          totalAudiCnt: Number(d.totalAudiCnt) || 0,
          popularityIndex: d.popularityIndex,
          funScore: d.funScore,
          rankDelta: Number(d.rankDelta) || 0,
          sourceLabel: typeof d.sourceLabel === "string" ? d.sourceLabel : "KOBIS 일별 박스오피스",
        });
      }
    });
    return points.sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertUserDailySnapshots(
  uidRaw: string,
  snapshots: DailySnapshotPoint[],
  alreadyStoredKeys: Set<string>
): Promise<void> {
  const uid = sanitizeFirestoreId(uidRaw);
  const bounded = snapshots.slice(0, 12);
  for (const s of bounded) {
    const workId = sanitizeFirestoreId(s.workId || s.title);
    const snapshotDate = formatWatchedDate(s.snapshotDate);
    const snapshotId = sanitizeFirestoreId(`${workId}_${snapshotDate}`);
    const dedupKey = `${workId}__${snapshotDate}`;
    if (alreadyStoredKeys.has(dedupKey)) continue;

    const path = `users/${uid}/dailySnapshots/${snapshotId}`;
    const ref = doc(db, "users", uid, "dailySnapshots", snapshotId);
    try {
      const existingSnap = await getDoc(ref);
      const payload = {
        title: (s.title?.trim() || "작품").slice(0, 140),
        rank: Math.min(500, Math.max(0, Math.round(Number(s.rank) || 0))),
        audiCnt: Math.min(100000000, Math.max(0, Math.round(Number(s.audiCnt) || 0))),
        totalAudiCnt: Math.min(200000000, Math.max(0, Math.round(Number(s.totalAudiCnt) || 0))),
        popularityIndex: Math.min(100, Math.max(0, Number(s.popularityIndex) || 0)),
        funScore: Math.min(100, Math.max(0, Number(s.funScore) || 0)),
        rankDelta: Math.min(500, Math.max(-500, Math.round(Number(s.rankDelta) || 0))),
        sourceLabel: (s.sourceLabel?.trim() || "KOBIS 일별 박스오피스").slice(0, 80),
        updatedAt: serverTimestamp(),
      };
      if (existingSnap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, {
          ownerId: uid,
          snapshotId,
          workId,
          snapshotDate,
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      alreadyStoredKeys.add(dedupKey);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}
