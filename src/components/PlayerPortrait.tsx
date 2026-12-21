import React, { useEffect, useState } from 'react';
import { PLAYER_PORTRAIT_ASSETS, PLAYER_PORTRAIT_REAL_ASSETS } from '../game/playerPortraitAssets';

type PortraitResponse = { imageUrl?: string | null };

type QueueTask = { name: string; resolve: (url: string | null) => void };
type StoredPortrait = { key: string; png: Blob; updatedAt: number };

const PORTRAIT_DB_NAME = 'copero-player-portraits';
const PORTRAIT_DB_VERSION = 1;
const PORTRAIT_STORE_NAME = 'png';
const PORTRAIT_CACHE_TTL = 365 * 24 * 60 * 60 * 1000;

const imageCache = new Map<string, string | null>();
const imageCacheExpiresAt = new Map<string, number>();
const pendingRequests = new Map<string, Promise<string | null>>();
const objectUrls = new Map<string, string>();
const sourceUrls = new Map<string, string>();
const requestQueue: QueueTask[] = [];
const requestTimes: number[] = [];
let activePortraitRequests = 0;
let queueDrainScheduled = false;
let portraitDbPromise: Promise<IDBDatabase | null> | null = null;
const MAX_CONCURRENT_PORTRAITS = 5;
// The free TheSportsDB key is rate-limited. Keep this below its published
// request ceiling while using concurrency for the other portrait providers.
const MAX_PORTRAIT_REQUESTS_PER_MINUTE = 27;

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const normalize = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9 ]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

function openPortraitDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  if (portraitDbPromise) return portraitDbPromise;
  portraitDbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(PORTRAIT_DB_NAME, PORTRAIT_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(PORTRAIT_STORE_NAME)) {
          db.createObjectStore(PORTRAIT_STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return portraitDbPromise;
}

async function readCachedPng(name: string): Promise<Blob | null> {
  const db = await openPortraitDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(PORTRAIT_STORE_NAME, 'readonly')
        .objectStore(PORTRAIT_STORE_NAME).get(normalize(name));
      request.onsuccess = () => {
        const record = request.result as StoredPortrait | undefined;
        if (record && Date.now() - record.updatedAt > PORTRAIT_CACHE_TTL) {
          try {
            db.transaction(PORTRAIT_STORE_NAME, 'readwrite').objectStore(PORTRAIT_STORE_NAME).delete(normalize(name));
          } catch { /* Cache cleanup is best-effort. */ }
          resolve(null);
          return;
        }
        resolve(record?.png instanceof Blob && record.png.size > 0 ? record.png : null);
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCachedPng(name: string, png: Blob): Promise<void> {
  const db = await openPortraitDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(PORTRAIT_STORE_NAME, 'readwrite');
      const store = transaction.objectStore(PORTRAIT_STORE_NAME);
      store.put({
        key: normalize(name),
        png,
        updatedAt: Date.now(),
      } satisfies StoredPortrait);
      // Bound persistent storage: retain at most 200 recent portraits and
      // remove expired records whenever a new portrait is cached.
      const all = store.getAll() as IDBRequest<StoredPortrait[]>;
      all.onsuccess = () => {
        const cutoff = Date.now() - PORTRAIT_CACHE_TTL;
        const records = (all.result ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
        records.forEach((record, index) => {
          if (record.updatedAt < cutoff || index >= 200) store.delete(record.key);
        });
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function convertToPng(blob: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') throw new Error('Este navegador não consegue converter a foto para PNG.');
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar o PNG do jogador.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Falha ao converter o retrato para PNG.')), 'image/png');
    });
    return png;
  } finally {
    bitmap.close();
  }
}

async function downloadAndSavePng(name: string, remoteImageUrl: string): Promise<string | null> {
  const response = await fetch(`/api/player-portrait-image?url=${encodeURIComponent(remoteImageUrl)}`, {
    headers: { Accept: 'image/png,image/*;q=0.8' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`A foto do jogador não pôde ser baixada (${response.status}).`);
  const sourceBlob = await response.blob();
  if (!sourceBlob.type.toLowerCase().startsWith('image/') || sourceBlob.size === 0) {
    throw new Error('O provedor não retornou uma imagem válida.');
  }
  const png = await convertToPng(sourceBlob);
  await writeCachedPng(name, png);
  sourceUrls.set(normalize(name), remoteImageUrl);
  return getObjectUrl(normalize(name), png);
}

function getObjectUrl(key: string, blob: Blob): string {
  const existing = objectUrls.get(key);
  if (existing) return existing;
  const created = URL.createObjectURL(blob);
  objectUrls.set(key, created);
  return created;
}

function setMemoryPortrait(name: string, url: string | null, expiresAt?: number): void {
  const key = normalize(name);
  imageCache.set(key, url);
  imageCacheExpiresAt.set(key, expiresAt ?? (Date.now() + (url ? PORTRAIT_CACHE_TTL : 5 * 60 * 1000)));
}

function schedulePortraitQueue(delay = 0): void {
  if (queueDrainScheduled || typeof window === 'undefined') return;
  queueDrainScheduled = true;
  window.setTimeout(() => {
    queueDrainScheduled = false;
    drainPortraitQueue();
  }, delay);
}

function drainPortraitQueue(): void {
  if (typeof window === 'undefined') return;
  while (activePortraitRequests < MAX_CONCURRENT_PORTRAITS && requestQueue.length > 0) {
    const now = Date.now();
    while (requestTimes.length > 0 && now - requestTimes[0] >= 60_000) requestTimes.shift();
    if (requestTimes.length >= MAX_PORTRAIT_REQUESTS_PER_MINUTE) {
      schedulePortraitQueue(Math.max(500, 60_000 - (now - requestTimes[0]) + 100));
      return;
    }

    const task = requestQueue.shift();
    if (!task) return;
    activePortraitRequests += 1;
    requestTimes.push(Date.now());
    void (async () => {
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 24_000);
        let response: Response;
        try {
          response = await fetch(`/api/player-portrait?name=${encodeURIComponent(task.name)}`, {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
            cache: 'no-store',
          });
        } finally {
          window.clearTimeout(timeout);
        }
        if (!response.ok) throw new Error(`Busca de foto falhou (${response.status}).`);
        const data = await response.json() as PortraitResponse;
        const remoteImageUrl = typeof data.imageUrl === 'string' && data.imageUrl.startsWith('https://') ? data.imageUrl : null;
        const localPngUrl = remoteImageUrl ? await downloadAndSavePng(task.name, remoteImageUrl) : null;
        setMemoryPortrait(task.name, localPngUrl);
        task.resolve(localPngUrl);
      } catch {
        // A missing or temporarily unavailable provider result is retried later.
        setMemoryPortrait(task.name, null);
        task.resolve(null);
      } finally {
        activePortraitRequests = Math.max(0, activePortraitRequests - 1);
        schedulePortraitQueue(120);
      }
    })();
  }
}

async function refreshPortrait(name: string, failedRemoteUrl?: string | null): Promise<string | null> {
  const key = normalize(name);
  imageCache.delete(key);
  imageCacheExpiresAt.delete(key);
  const existingObjectUrl = objectUrls.get(key);
  if (existingObjectUrl) {
    URL.revokeObjectURL(existingObjectUrl);
    objectUrls.delete(key);
  }
  try {
    const db = await openPortraitDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(PORTRAIT_STORE_NAME, 'readwrite');
          tx.objectStore(PORTRAIT_STORE_NAME).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch { resolve(); }
      });
    }
  } catch { /* Retry still proceeds when local storage is unavailable. */ }

  const params = new URLSearchParams({ name, refresh: '1' });
  if (failedRemoteUrl) params.set('exclude', failedRemoteUrl);
  const response = await fetch(`/api/player-portrait?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(38_000),
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data = await response.json() as PortraitResponse;
  const remoteImageUrl = typeof data.imageUrl === 'string' && data.imageUrl.startsWith('https://') ? data.imageUrl : null;
  const localPngUrl = remoteImageUrl ? await downloadAndSavePng(name, remoteImageUrl) : null;
  setMemoryPortrait(name, localPngUrl);
  return localPngUrl;
}

function getPortrait(name: string): Promise<string | null> {
  const key = normalize(name);
  if (imageCache.has(key)) {
    const expiresAt = imageCacheExpiresAt.get(key) ?? 0;
    if (expiresAt > Date.now()) return Promise.resolve(imageCache.get(key) ?? null);
    imageCache.delete(key);
    imageCacheExpiresAt.delete(key);
  }
  const pending = pendingRequests.get(key);
  if (pending) return pending;

  const request = (async () => {
    const savedPng = await readCachedPng(name);
    if (savedPng) {
      const url = getObjectUrl(key, savedPng);
      setMemoryPortrait(name, url);
      return url;
    }
    return new Promise<string | null>((resolve) => {
      requestQueue.push({ name, resolve });
      void drainPortraitQueue();
    });
  })().finally(() => pendingRequests.delete(key));
  pendingRequests.set(key, request);
  return request;
}

interface PlayerPortraitProps {
  name: string;
  className?: string;
  fallbackClassName?: string;
  lookup?: boolean;
  /** Small jersey number/label shown over the bottom of the portrait. */
  overlay?: React.ReactNode;
}

/** Player portraits prefer bundled PNG assets and can fall back to the server lookup/cache. */
export const PlayerPortrait: React.FC<PlayerPortraitProps> = ({
  name,
  className = '',
  fallbackClassName = '',
  lookup = true,
  overlay,
}) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshAttempted, setRefreshAttempted] = useState(false);

  useEffect(() => {
    let active = true;
    const key = normalize(name);
    const localAsset = lookup ? (PLAYER_PORTRAIT_ASSETS[key] ?? null) : null;
    const localAssetIsReal = PLAYER_PORTRAIT_REAL_ASSETS.has(key);
    // Every registered real player has a local PNG immediately. Until the
    // downloader replaces a fallback avatar with a real portrait, try the
    // existing provider lookup in the background without hiding that PNG.
    setImageUrl(localAsset);
    setFailed(false);
    setRefreshAttempted(false);
    if (!lookup || !name.trim() || localAssetIsReal) return () => { active = false; };
    void getPortrait(name).then((url) => {
      if (active && url) setImageUrl(url);
    });
    return () => { active = false; };
  }, [name, lookup]);

  const showImage = Boolean(imageUrl) && !failed;
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#18252D] ${className}`}>
      {showImage ? (
        <img
          src={imageUrl ?? undefined}
          alt={`Foto de ${name}`}
          title={`Foto de ${name}`}
          loading="eager"
          onError={() => {
            if (!refreshAttempted) {
              setRefreshAttempted(true);
              void refreshPortrait(name, sourceUrls.get(normalize(name))).then((url) => {
                if (url) { setImageUrl(url); setFailed(false); }
                else if (PLAYER_PORTRAIT_ASSETS[normalize(name)]) {
                  setImageUrl(PLAYER_PORTRAIT_ASSETS[normalize(name)]);
                  setFailed(false);
                } else setFailed(true);
              }).catch(() => {
                if (PLAYER_PORTRAIT_ASSETS[normalize(name)]) {
                  setImageUrl(PLAYER_PORTRAIT_ASSETS[normalize(name)]);
                  setFailed(false);
                } else setFailed(true);
              });
            } else {
              setFailed(true);
            }
          }}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <span className={`flex h-full w-full items-center justify-center font-bold text-slate-100 ${fallbackClassName}`}>{getInitials(name)}</span>
      )}
      {overlay && <span className="absolute inset-x-0 bottom-0 bg-black/65 py-0.5 text-center text-[8px] font-bold text-white">{overlay}</span>}
    </span>
  );
};
