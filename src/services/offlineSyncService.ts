export interface CachedPortalSnapshot<T = unknown> {
  userId: string;
  userName: string;
  userRole: string;
  payload: T;
  savedAt: string;
}

export interface QueuedOfflineMutation {
  id: string;
  userId: string;
  isPublic?: boolean;
  url: string;
  method: string;
  body?: unknown;
  label: string;
  createdAt: string;
}

const DB_NAME = 'grch_sacco_offline_v1';
const DB_VERSION = 1;
const STORE_SNAPSHOTS = 'portalSnapshots';
const STORE_QUEUE = 'syncQueue';
const STORE_META = 'meta';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'userId' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline database'));
  });
}

export async function savePortalSnapshot<T>(snapshot: CachedPortalSnapshot<T>): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      tx.objectStore(STORE_SNAPSHOTS).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully ignore storage errors on restricted contexts
  }
}

export async function loadPortalSnapshot<T>(userId: string): Promise<CachedPortalSnapshot<T> | null> {
  try {
    const db = await openOfflineDb();
    const result = await new Promise<CachedPortalSnapshot<T> | null>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOTS).get(userId);
      req.onsuccess = () => resolve((req.result as CachedPortalSnapshot<T>) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function listCachedProfiles(): Promise<
  { userId: string; userName: string; userRole: string; savedAt: string }[]
> {
  try {
    const db = await openOfflineDb();
    const rows = await new Promise<CachedPortalSnapshot[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOTS).getAll();
      req.onsuccess = () => resolve((req.result as CachedPortalSnapshot[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows
      .map((r) => ({
        userId: r.userId,
        userName: r.userName,
        userRole: r.userRole,
        savedAt: r.savedAt,
      }))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export async function savePublicRecommendersCache(recommenders: unknown[]): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: 'publicRecommenders', value: recommenders });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function loadPublicRecommendersCache<T = { id: string; name: string }>(): Promise<T[]> {
  try {
    const db = await openOfflineDb();
    const row = await new Promise<{ key: string; value: T[] } | null>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('publicRecommenders');
      req.onsuccess = () => resolve((req.result as { key: string; value: T[] }) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return row?.value || [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineMutation(
  item: Omit<QueuedOfflineMutation, 'id' | 'createdAt'>
): Promise<QueuedOfflineMutation> {
  const entry: QueuedOfflineMutation = {
    ...item,
    id: `SYNC-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  return entry;
}

export async function getQueuedMutations(): Promise<QueuedOfflineMutation[]> {
  try {
    const db = await openOfflineDb();
    const list = await new Promise<QueuedOfflineMutation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result as QueuedOfflineMutation[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function removeQueuedMutation(id: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function flushOfflineSyncQueue(authToken: string | null): Promise<{
  syncedCount: number;
  remainingCount: number;
  lastError?: string;
  latestPortalData?: unknown;
}> {
  const queue = await getQueuedMutations();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  let syncedCount = 0;
  let lastError: string | undefined;
  let latestPortalData: unknown;

  for (const item of queue) {
    if (!item.isPublic && !authToken) {
      // Cannot replay protected mutations until signed in online
      continue;
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (!item.isPublic && authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch(item.url, {
        method: item.method,
        headers,
        body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data && typeof data === 'object') {
          if ('members' in data) {
            latestPortalData = data;
          } else if ('portalData' in data && data.portalData && typeof data.portalData === 'object' && 'members' in (data.portalData as Record<string, unknown>)) {
            latestPortalData = data.portalData;
          }
        }
        await removeQueuedMutation(item.id);
        syncedCount += 1;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 401) {
        // Permanent client/validation error: drop invalid queued item and record reason
        const errData = await res.json().catch(() => ({}));
        lastError = errData.error || `Sync rejected (${res.status}) for ${item.label}`;
        await removeQueuedMutation(item.id);
      } else {
        lastError =
          res.status === 401
            ? 'Session expired — sign in online to finish syncing queued changes.'
            : `Server unavailable (${res.status}) — will retry automatically.`;
        break;
      }
    } catch {
      lastError = 'Network offline — waiting to reconnect.';
      break;
    }
  }

  const remaining = await getQueuedMutations();
  return {
    syncedCount,
    remainingCount: remaining.length,
    lastError,
    latestPortalData,
  };
}

export async function getQueuedResourceIds(): Promise<Set<string>> {
  try {
    const queue = await getQueuedMutations();
    const ids = new Set<string>();
    for (const item of queue) {
      // Check URL for IDs
      const match = item.url.match(/\/(?:membership-apps|loans|welfare|contributions|members)\/([A-Za-z0-9_-]+)/);
      if (match && match[1]) {
        ids.add(match[1]);
      }
      // Check body for ID properties
      if (item.body && typeof item.body === 'object') {
        const b = item.body as Record<string, unknown>;
        if (typeof b.id === 'string') ids.add(b.id);
        if (typeof b.loanId === 'string') ids.add(b.loanId);
        if (typeof b.applicationId === 'string') ids.add(b.applicationId);
        if (typeof b.claimId === 'string') ids.add(b.claimId);
      }
    }
    return ids;
  } catch {
    return new Set<string>();
  }
}

export interface OfflineAuthCredential {
  userId: string;
  userName: string;
  userRole: string;
  email?: string;
  admissionNo?: string;
  salt: string;
  passwordHash: string;
  updatedAt: string;
}

const META_KEY_OFFLINE_CREDS = 'offlineAuthCredentials';

function createRandomSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}`;
}

async function hashPasswordWithSalt(password: string, salt: string): Promise<string> {
  const input = `${salt}::${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const encoded = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below if subtle digest unavailable
    }
  }
  // Fallback deterministic hash for non-HTTPS contexts
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export async function listOfflineAuthCredentials(): Promise<OfflineAuthCredential[]> {
  try {
    const db = await openOfflineDb();
    const row = await new Promise<{ key: string; value: OfflineAuthCredential[] } | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get(META_KEY_OFFLINE_CREDS);
        req.onsuccess = () =>
          resolve((req.result as { key: string; value: OfflineAuthCredential[] }) || null);
        req.onerror = () => reject(req.error);
      }
    );
    db.close();
    return Array.isArray(row?.value) ? row.value : [];
  } catch {
    return [];
  }
}

export async function saveOfflineAuthCredential(
  profile: {
    userId: string;
    userName: string;
    userRole: string;
    email?: string;
    admissionNo?: string;
  },
  plainPassword: string
): Promise<void> {
  if (!profile.userId || !plainPassword) return;
  try {
    const salt = createRandomSalt();
    const passwordHash = await hashPasswordWithSalt(plainPassword, salt);
    const existing = await listOfflineAuthCredentials();
    const nextRecord: OfflineAuthCredential = {
      userId: profile.userId,
      userName: profile.userName,
      userRole: profile.userRole,
      email: profile.email,
      admissionNo: profile.admissionNo,
      salt,
      passwordHash,
      updatedAt: new Date().toISOString(),
    };
    const filtered = existing.filter(
      (c) => c.userId.toUpperCase() !== profile.userId.toUpperCase()
    );
    const nextList = [nextRecord, ...filtered];
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: META_KEY_OFFLINE_CREDS, value: nextList });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully ignore restricted IndexedDB errors
  }
}

export function normalizeOfflineLookupIdentifier(raw: string): string[] {
  const clean = String(raw || '').trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();
  const upper = clean.toUpperCase();
  const candidates = new Set<string>([lower, upper]);
  if (lower === 'admin' || lower === 'admin@goldenray.com' || upper === 'SYSADMIN') {
    candidates.add('SYSADMIN');
    candidates.add('admin@goldenray.com');
  }
  const stripped = clean.replace(/^GRCH-?/i, '');
  if (/^\d+$/.test(stripped)) {
    const padded = `GRCH-${stripped.padStart(Math.max(3, stripped.length), '0')}`;
    candidates.add(padded.toUpperCase());
    candidates.add(padded.toLowerCase());
  } else if (/^[A-Za-z0-9]+$/.test(stripped)) {
    candidates.add(`GRCH-${stripped.toUpperCase()}`);
  }
  return Array.from(candidates);
}

export async function verifyOfflineAuthCredential(
  identifier: string,
  plainPassword: string
): Promise<{
  status: 'matched' | 'wrong_password' | 'not_found';
  credential?: OfflineAuthCredential;
}> {
  const creds = await listOfflineAuthCredentials();
  const candidates = normalizeOfflineLookupIdentifier(identifier);
  if (candidates.length === 0) {
    return { status: 'not_found' };
  }

  const matchedCred = creds.find((c) => {
    const uid = c.userId.toUpperCase();
    const email = (c.email || '').toLowerCase();
    const adm = (c.admissionNo || '').toUpperCase();
    return candidates.some(
      (cand) =>
        cand.toUpperCase() === uid ||
        (email && cand.toLowerCase() === email) ||
        (adm && cand.toUpperCase() === adm)
    );
  });

  if (!matchedCred) {
    return { status: 'not_found' };
  }

  const computedHash = await hashPasswordWithSalt(plainPassword, matchedCred.salt);
  if (computedHash !== matchedCred.passwordHash) {
    return { status: 'wrong_password', credential: matchedCred };
  }

  return { status: 'matched', credential: matchedCred };
}

export async function loadAllPortalSnapshots<T>(): Promise<CachedPortalSnapshot<T>[]> {
  try {
    const db = await openOfflineDb();
    const rows = await new Promise<CachedPortalSnapshot<T>[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOTS).getAll();
      req.onsuccess = () => resolve((req.result as CachedPortalSnapshot<T>[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

