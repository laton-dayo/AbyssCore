export const IDB_DB_NAME = 'abyssal_core_db';
export const IDB_DB_VERSION = 2;
export const IDB_SAVES_STORE = 'saves';
export const IDB_SUMMARIES_STORE = 'summaries';
export const IDB_MANIFESTS_STORE = 'manifests';
export const IDB_CHUNKS_STORE = 'chunks';
export const SAVE_KEY_V2 = 'abyssal_core_save_v2';
export const SAVE_KEY_V3_MANIFEST = 'abyssal_core_save_v3_manifest';

export interface SaveSummaryV2Record {
  version: 2;
  savedAt: number;
  biomeName: string;
  defeatedBossCount: number;
  coordinateSpace: string;
}

export interface SaveSummaryV3Record {
  version: 3;
  worldId: string;
  saveGeneration: number;
  savedAt: number;
  biomeName: string;
  defeatedBossCount: number;
  coordinateSpace: string;
  persistedChunkCount: number;
}

export interface StoredChunkRecordV3 {
  version: 3;
  worldId: string;
  worldSeed: number;
  chunkKey: string;
  cx: number;
  cy: number;
  revision: number;
  savedGeneration: number;
  snapshotId: string;
  updatedAt: number;
  generated: true;
  tilesB64: string;
  baseFloorsB64: string;
  exploredB64: string;
}

export interface WorldManifestV3Record {
  version: 3;
  worldId: string;
  snapshotId: string;
  saveGeneration: number;
  savedAt: number;
  biomeName: string;
  coordinateSpace: string;
  legacyCoreX: number;
  legacyCoreY: number;
  worldSeed: number;
  worldWidth: number;
  worldHeight: number;
  chunkSize: number;
  player: unknown;
  worldMetadata: unknown;
  persistedChunkKeys: string[];
  chunkRevisions: Record<string, number>;
}

export interface V2SaveStoreDriver {
  readonly isAsync: boolean;
  readRawSave(): Promise<unknown | null>;
  writeSaveAndSummary(save: unknown, summary: SaveSummaryV2Record): Promise<void>;
  readSummary(): Promise<unknown | null>;
  clearV2(): Promise<void>;
}

export interface V3ChunkStoreDriver {
  readonly isAsync: boolean;
  readManifest(): Promise<unknown | null>;
  readChunk(worldId: string, chunkKey: string): Promise<unknown | null>;
  readChunksForWorld(
    worldId: string,
    chunkKeys: string[]
  ): Promise<Array<{ chunkKey: string; record: unknown | null }>>;
  listWorldChunkKeys(worldId: string): Promise<string[]>;
  writeManifestAndChunks(params: {
    manifest: WorldManifestV3Record;
    summary: SaveSummaryV3Record;
    chunks: StoredChunkRecordV3[];
  }): Promise<void>;
  writeSingleChunk(chunk: StoredChunkRecordV3): Promise<void>;
  readSummary(): Promise<unknown | null>;
  clearV3(): Promise<void>;
  readRawV2Save?(): Promise<unknown | null>;
  clearV2?(): Promise<void>;
}

export function makeChunkStorageRecordKey(worldId: string, chunkKey: string): string {
  return `${worldId}:${chunkKey}`;
}

let customDriver: V2SaveStoreDriver | null = null;
let customV3Driver: V3ChunkStoreDriver | null = null;

// Synchronous in-memory store used only when IndexedDB is unavailable (e.g. headless Node unit tests)
let inMemorySaveRecord: unknown | null = null;
let inMemorySummaryRecord: SaveSummaryV2Record | null = null;

export function setCustomV2StoreDriver(driver: V2SaveStoreDriver | null): void {
  customDriver = driver;
}

export function hasCustomV2StoreDriver(): boolean {
  return customDriver !== null;
}

export function setCustomV3StoreDriver(driver: V3ChunkStoreDriver | null): void {
  customV3Driver = driver;
}

export function hasCustomV3StoreDriver(): boolean {
  return customV3Driver !== null;
}

export function shouldUseV3Persistence(): boolean {
  if (customV3Driver) return true;
  if (customDriver) return false;
  return hasNativeIndexedDB();
}

export function clearInMemoryV2FallbackStore(): void {
  inMemorySaveRecord = null;
  inMemorySummaryRecord = null;
}

export function hasNativeIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

export function getInMemoryV2Snapshot(): {
  save: unknown | null;
  summary: SaveSummaryV2Record | null;
} {
  return {
    save: inMemorySaveRecord,
    summary: inMemorySummaryRecord,
  };
}

export function writeInMemoryV2Fallback(save: unknown, summary: SaveSummaryV2Record): void {
  inMemorySaveRecord = structuredCloneSafe(save);
  inMemorySummaryRecord = { ...summary };
}

function structuredCloneSafe<T>(val: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val)) as T;
}

function openAbyssalDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(IDB_DB_NAME, IDB_DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_SAVES_STORE)) {
        db.createObjectStore(IDB_SAVES_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_SUMMARIES_STORE)) {
        db.createObjectStore(IDB_SUMMARIES_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_MANIFESTS_STORE)) {
        db.createObjectStore(IDB_MANIFESTS_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_CHUNKS_STORE)) {
        const chunkStore = db.createObjectStore(IDB_CHUNKS_STORE);
        chunkStore.createIndex('by_worldId', 'worldId', { unique: false });
      } else {
        const tx = request.transaction;
        const chunkStore = tx?.objectStore(IDB_CHUNKS_STORE);
        if (chunkStore && !chunkStore.indexNames.contains('by_worldId')) {
          chunkStore.createIndex('by_worldId', 'worldId', { unique: false });
        }
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error ?? new Error('Failed to open IndexedDB database.'));
    };

    request.onblocked = () => {
      reject(new Error('IndexedDB open blocked by another connection.'));
    };
  });
}

function isNewerOrEqualChunkRecord(
  candidate: StoredChunkRecordV3,
  existing: unknown
): boolean {
  if (!existing || typeof existing !== 'object') return true;
  const ex = existing as Partial<StoredChunkRecordV3>;
  if (ex.worldId !== candidate.worldId) return true;
  const exRev = typeof ex.revision === 'number' && Number.isFinite(ex.revision) ? ex.revision : -1;
  const exGen =
    typeof ex.savedGeneration === 'number' && Number.isFinite(ex.savedGeneration)
      ? ex.savedGeneration
      : -1;
  if (candidate.revision > exRev) return true;
  if (candidate.revision === exRev && candidate.savedGeneration >= exGen) return true;
  return false;
}

export function createBrowserIndexedDBDriver(factory: IDBFactory): V2SaveStoreDriver {
  return {
    isAsync: true,

    async readRawSave(): Promise<unknown | null> {
      const db = await openAbyssalDatabase(factory);
      try {
        return await new Promise<unknown | null>((resolve, reject) => {
          const tx = db.transaction(IDB_SAVES_STORE, 'readonly');
          const store = tx.objectStore(IDB_SAVES_STORE);
          const req = store.get(SAVE_KEY_V2);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => reject(req.error ?? new Error('Failed to read v2 save from IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB read transaction aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async writeSaveAndSummary(save: unknown, summary: SaveSummaryV2Record): Promise<void> {
      const db = await openAbyssalDatabase(factory);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([IDB_SAVES_STORE, IDB_SUMMARIES_STORE], 'readwrite');
          const savesStore = tx.objectStore(IDB_SAVES_STORE);
          const summariesStore = tx.objectStore(IDB_SUMMARIES_STORE);
          savesStore.put(save, SAVE_KEY_V2);
          summariesStore.put(summary, SAVE_KEY_V2);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed to write v2 save to IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write transaction aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async readSummary(): Promise<unknown | null> {
      const db = await openAbyssalDatabase(factory);
      try {
        return await new Promise<unknown | null>((resolve, reject) => {
          const tx = db.transaction(IDB_SUMMARIES_STORE, 'readonly');
          const store = tx.objectStore(IDB_SUMMARIES_STORE);
          const req = store.get(SAVE_KEY_V2);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => reject(req.error ?? new Error('Failed to read v2 summary from IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB summary read aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async clearV2(): Promise<void> {
      const db = await openAbyssalDatabase(factory);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([IDB_SAVES_STORE, IDB_SUMMARIES_STORE], 'readwrite');
          tx.objectStore(IDB_SAVES_STORE).delete(SAVE_KEY_V2);
          tx.objectStore(IDB_SUMMARIES_STORE).delete(SAVE_KEY_V2);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed to clear v2 save from IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB clear transaction aborted.'));
        });
      } finally {
        db.close();
      }
    },
  };
}

export function createBrowserIndexedDBV3Driver(factory: IDBFactory): V3ChunkStoreDriver {
  return {
    isAsync: true,

    async readManifest(): Promise<unknown | null> {
      const db = await openAbyssalDatabase(factory);
      try {
        return await new Promise<unknown | null>((resolve, reject) => {
          const tx = db.transaction(IDB_MANIFESTS_STORE, 'readonly');
          const req = tx.objectStore(IDB_MANIFESTS_STORE).get(SAVE_KEY_V3_MANIFEST);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => reject(req.error ?? new Error('Failed to read v3 manifest from IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB v3 manifest read aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async readChunk(worldId: string, chunkKey: string): Promise<unknown | null> {
      const db = await openAbyssalDatabase(factory);
      try {
        return await new Promise<unknown | null>((resolve, reject) => {
          const tx = db.transaction(IDB_CHUNKS_STORE, 'readonly');
          const req = tx
            .objectStore(IDB_CHUNKS_STORE)
            .get(makeChunkStorageRecordKey(worldId, chunkKey));
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => reject(req.error ?? new Error(`Failed to read chunk ${chunkKey} from IndexedDB.`));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB chunk read transaction aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async readChunksForWorld(
      worldId: string,
      chunkKeys: string[]
    ): Promise<Array<{ chunkKey: string; record: unknown | null }>> {
      if (chunkKeys.length === 0) return [];
      const db = await openAbyssalDatabase(factory);
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(IDB_CHUNKS_STORE, 'readonly');
          const store = tx.objectStore(IDB_CHUNKS_STORE);
          const results: Array<{ chunkKey: string; record: unknown | null }> = new Array(
            chunkKeys.length
          );
          let remaining = chunkKeys.length;
          for (let i = 0; i < chunkKeys.length; i++) {
            const cKey = chunkKeys[i];
            const req = store.get(makeChunkStorageRecordKey(worldId, cKey));
            req.onsuccess = () => {
              results[i] = { chunkKey: cKey, record: req.result ?? null };
              remaining--;
              if (remaining === 0) {
                resolve(results);
              }
            };
            req.onerror = () =>
              reject(req.error ?? new Error(`Failed to read chunk ${cKey} from IndexedDB.`));
          }
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB batch chunk read aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async listWorldChunkKeys(worldId: string): Promise<string[]> {
      const db = await openAbyssalDatabase(factory);
      try {
        return await new Promise<string[]>((resolve, reject) => {
          const tx = db.transaction(IDB_CHUNKS_STORE, 'readonly');
          const store = tx.objectStore(IDB_CHUNKS_STORE);
          const idx = store.index('by_worldId');
          const keys: string[] = [];
          const req = idx.openCursor(IDBKeyRange.only(worldId));
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
              resolve(keys);
              return;
            }
            const val = cursor.value as Partial<StoredChunkRecordV3> | undefined;
            if (val && typeof val.chunkKey === 'string') {
              keys.push(val.chunkKey);
            }
            cursor.continue();
          };
          req.onerror = () => reject(req.error ?? new Error('Failed to list world chunk keys.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB list chunks transaction aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async writeManifestAndChunks(params: {
      manifest: WorldManifestV3Record;
      summary: SaveSummaryV3Record;
      chunks: StoredChunkRecordV3[];
    }): Promise<void> {
      const db = await openAbyssalDatabase(factory);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(
            [IDB_MANIFESTS_STORE, IDB_CHUNKS_STORE, IDB_SUMMARIES_STORE],
            'readwrite'
          );
          const manifestsStore = tx.objectStore(IDB_MANIFESTS_STORE);
          const chunksStore = tx.objectStore(IDB_CHUNKS_STORE);
          const summariesStore = tx.objectStore(IDB_SUMMARIES_STORE);

          const writeAll = () => {
            for (const chunk of params.chunks) {
              const recKey = makeChunkStorageRecordKey(chunk.worldId, chunk.chunkKey);
              const existingReq = chunksStore.get(recKey);
              existingReq.onsuccess = () => {
                if (isNewerOrEqualChunkRecord(chunk, existingReq.result)) {
                  chunksStore.put(chunk, recKey);
                }
              };
            }
            manifestsStore.put(params.manifest, SAVE_KEY_V3_MANIFEST);
            summariesStore.put(params.summary, SAVE_KEY_V3_MANIFEST);
          };

          const existingManifestReq = manifestsStore.get(SAVE_KEY_V3_MANIFEST);
          existingManifestReq.onsuccess = () => {
            const oldManifest = existingManifestReq.result as Partial<WorldManifestV3Record> | undefined;
            if (
              oldManifest &&
              typeof oldManifest.worldId === 'string' &&
              oldManifest.worldId !== params.manifest.worldId
            ) {
              const idx = chunksStore.index('by_worldId');
              const cursorReq = idx.openCursor(IDBKeyRange.only(oldManifest.worldId));
              cursorReq.onsuccess = () => {
                const cursor = cursorReq.result;
                if (cursor) {
                  cursor.delete();
                  cursor.continue();
                } else {
                  writeAll();
                }
              };
              cursorReq.onerror = () =>
                reject(cursorReq.error ?? new Error('Failed to clean up superseded world chunks.'));
            } else {
              writeAll();
            }
          };
          existingManifestReq.onerror = () =>
            reject(existingManifestReq.error ?? new Error('Failed to inspect existing v3 manifest.'));

          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed to write v3 save to IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB v3 write transaction aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async writeSingleChunk(chunk: StoredChunkRecordV3): Promise<void> {
      const db = await openAbyssalDatabase(factory);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([IDB_CHUNKS_STORE, IDB_MANIFESTS_STORE], 'readwrite');
          const chunksStore = tx.objectStore(IDB_CHUNKS_STORE);
          const manifestsStore = tx.objectStore(IDB_MANIFESTS_STORE);
          const recKey = makeChunkStorageRecordKey(chunk.worldId, chunk.chunkKey);

          const existingReq = chunksStore.get(recKey);
          existingReq.onsuccess = () => {
            if (isNewerOrEqualChunkRecord(chunk, existingReq.result)) {
              chunksStore.put(chunk, recKey);
            }
          };

          const manifestReq = manifestsStore.get(SAVE_KEY_V3_MANIFEST);
          manifestReq.onsuccess = () => {
            const manifest = manifestReq.result as WorldManifestV3Record | undefined;
            if (manifest && manifest.version === 3 && manifest.worldId === chunk.worldId) {
              const keySet = new Set(manifest.persistedChunkKeys ?? []);
              keySet.add(chunk.chunkKey);
              const nextRevs = { ...(manifest.chunkRevisions ?? {}) };
              nextRevs[chunk.chunkKey] = Math.max(nextRevs[chunk.chunkKey] ?? 0, chunk.revision);
              manifestsStore.put(
                {
                  ...manifest,
                  persistedChunkKeys: Array.from(keySet),
                  chunkRevisions: nextRevs,
                },
                SAVE_KEY_V3_MANIFEST
              );
            }
          };

          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed to write single chunk to IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB single chunk write aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async readSummary(): Promise<unknown | null> {
      const db = await openAbyssalDatabase(factory);
      try {
        return await new Promise<unknown | null>((resolve, reject) => {
          const tx = db.transaction(IDB_SUMMARIES_STORE, 'readonly');
          const store = tx.objectStore(IDB_SUMMARIES_STORE);
          const v3Req = store.get(SAVE_KEY_V3_MANIFEST);
          v3Req.onsuccess = () => {
            if (v3Req.result) {
              resolve(v3Req.result);
              return;
            }
            const v2Req = store.get(SAVE_KEY_V2);
            v2Req.onsuccess = () => resolve(v2Req.result ?? null);
            v2Req.onerror = () =>
              reject(v2Req.error ?? new Error('Failed to read v2 summary from IndexedDB.'));
          };
          v3Req.onerror = () =>
            reject(v3Req.error ?? new Error('Failed to read v3 summary from IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB summary read aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async clearV3(): Promise<void> {
      const db = await openAbyssalDatabase(factory);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(
            [IDB_MANIFESTS_STORE, IDB_CHUNKS_STORE, IDB_SUMMARIES_STORE],
            'readwrite'
          );
          tx.objectStore(IDB_MANIFESTS_STORE).delete(SAVE_KEY_V3_MANIFEST);
          tx.objectStore(IDB_SUMMARIES_STORE).delete(SAVE_KEY_V3_MANIFEST);
          tx.objectStore(IDB_CHUNKS_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed to clear v3 store in IndexedDB.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB v3 clear transaction aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async readRawV2Save(): Promise<unknown | null> {
      return createBrowserIndexedDBDriver(factory).readRawSave();
    },

    async clearV2(): Promise<void> {
      return createBrowserIndexedDBDriver(factory).clearV2();
    },
  };
}

export function createMemoryV2StoreDriver(options?: {
  simulateWriteError?: () => Error | null;
  simulateReadError?: () => Error | null;
  delayMs?: number;
}): V2SaveStoreDriver & {
  getRawInternal: () => unknown | null;
  setCorruptedRawInternal: (raw: unknown) => void;
} {
  let storedSave: unknown | null = null;
  let storedSummary: SaveSummaryV2Record | null = null;

  const waitDelay = async () => {
    if (options?.delayMs && options.delayMs > 0) {
      await new Promise((r) => setTimeout(r, options.delayMs));
    }
  };

  return {
    isAsync: true,
    getRawInternal: () => storedSave,
    setCorruptedRawInternal: (raw: unknown) => {
      storedSave = raw;
    },
    async readRawSave(): Promise<unknown | null> {
      await waitDelay();
      const err = options?.simulateReadError?.();
      if (err) throw err;
      return storedSave === null ? null : structuredCloneSafe(storedSave);
    },
    async writeSaveAndSummary(save: unknown, summary: SaveSummaryV2Record): Promise<void> {
      await waitDelay();
      const err = options?.simulateWriteError?.();
      if (err) throw err;
      storedSave = structuredCloneSafe(save);
      storedSummary = { ...summary };
    },
    async readSummary(): Promise<unknown | null> {
      await waitDelay();
      return storedSummary === null ? null : { ...storedSummary };
    },
    async clearV2(): Promise<void> {
      await waitDelay();
      storedSave = null;
      storedSummary = null;
    },
  };
}

export interface MemoryV3WriteLogEntry {
  op: 'manifestAndChunks' | 'singleChunk';
  writtenChunkKeys: string[];
  saveGeneration: number | null;
}

export function createMemoryV3StoreDriver(options?: {
  simulateWriteError?: (ctx: {
    op: 'manifestAndChunks' | 'singleChunk';
    chunkCount: number;
  }) => Error | null;
  simulateReadError?: (ctx: { op: 'manifest' | 'chunk'; chunkKey?: string }) => Error | null;
  delayMs?: number;
}): V3ChunkStoreDriver & {
  getManifestRawInternal: () => unknown | null;
  setCorruptedManifestRaw: (raw: unknown) => void;
  getChunkRawInternal: (worldId: string, chunkKey: string) => unknown | null;
  setCorruptedChunkRaw: (worldId: string, chunkKey: string, raw: unknown) => void;
  deleteChunkRawInternal: (worldId: string, chunkKey: string) => void;
  getStoredChunkCount: (worldId?: string) => number;
  getWriteHistory: () => MemoryV3WriteLogEntry[];
  clearWriteHistory: () => void;
  seedRawV2: (rawV2: unknown) => void;
  getRawV2Internal: () => unknown | null;
} {
  let storedManifest: unknown | null = null;
  let storedSummary: SaveSummaryV3Record | null = null;
  const storedChunks = new Map<string, unknown>();
  let storedV2Save: unknown | null = null;
  const writeHistory: MemoryV3WriteLogEntry[] = [];

  const waitDelay = async () => {
    if (options?.delayMs && options.delayMs > 0) {
      await new Promise((r) => setTimeout(r, options.delayMs));
    }
  };

  return {
    isAsync: true,
    getManifestRawInternal: () => (storedManifest === null ? null : structuredCloneSafe(storedManifest)),
    setCorruptedManifestRaw: (raw: unknown) => {
      storedManifest = raw;
    },
    getChunkRawInternal: (worldId: string, chunkKey: string) => {
      const val = storedChunks.get(makeChunkStorageRecordKey(worldId, chunkKey));
      return val === undefined ? null : structuredCloneSafe(val);
    },
    setCorruptedChunkRaw: (worldId: string, chunkKey: string, raw: unknown) => {
      storedChunks.set(makeChunkStorageRecordKey(worldId, chunkKey), raw);
    },
    deleteChunkRawInternal: (worldId: string, chunkKey: string) => {
      storedChunks.delete(makeChunkStorageRecordKey(worldId, chunkKey));
    },
    getStoredChunkCount: (worldId?: string) => {
      if (!worldId) return storedChunks.size;
      let count = 0;
      const prefix = `${worldId}:`;
      for (const k of storedChunks.keys()) {
        if (k.startsWith(prefix)) count++;
      }
      return count;
    },
    getWriteHistory: () => writeHistory.map((h) => ({ ...h, writtenChunkKeys: [...h.writtenChunkKeys] })),
    clearWriteHistory: () => {
      writeHistory.length = 0;
    },
    seedRawV2: (rawV2: unknown) => {
      storedV2Save = structuredCloneSafe(rawV2);
    },
    getRawV2Internal: () => (storedV2Save === null ? null : structuredCloneSafe(storedV2Save)),

    async readManifest(): Promise<unknown | null> {
      await waitDelay();
      const err = options?.simulateReadError?.({ op: 'manifest' });
      if (err) throw err;
      return storedManifest === null ? null : structuredCloneSafe(storedManifest);
    },

    async readChunk(worldId: string, chunkKey: string): Promise<unknown | null> {
      await waitDelay();
      const err = options?.simulateReadError?.({ op: 'chunk', chunkKey });
      if (err) throw err;
      const val = storedChunks.get(makeChunkStorageRecordKey(worldId, chunkKey));
      return val === undefined ? null : structuredCloneSafe(val);
    },

    async readChunksForWorld(
      worldId: string,
      chunkKeys: string[]
    ): Promise<Array<{ chunkKey: string; record: unknown | null }>> {
      await waitDelay();
      const out: Array<{ chunkKey: string; record: unknown | null }> = [];
      for (const chunkKey of chunkKeys) {
        const err = options?.simulateReadError?.({ op: 'chunk', chunkKey });
        if (err) throw err;
        const val = storedChunks.get(makeChunkStorageRecordKey(worldId, chunkKey));
        out.push({
          chunkKey,
          record: val === undefined ? null : structuredCloneSafe(val),
        });
      }
      return out;
    },

    async listWorldChunkKeys(worldId: string): Promise<string[]> {
      await waitDelay();
      const keys: string[] = [];
      const prefix = `${worldId}:`;
      for (const [k, v] of storedChunks.entries()) {
        if (!k.startsWith(prefix)) continue;
        const rec = v as Partial<StoredChunkRecordV3> | undefined;
        keys.push(typeof rec?.chunkKey === 'string' ? rec.chunkKey : k.slice(prefix.length));
      }
      return keys;
    },

    async writeManifestAndChunks(params: {
      manifest: WorldManifestV3Record;
      summary: SaveSummaryV3Record;
      chunks: StoredChunkRecordV3[];
    }): Promise<void> {
      await waitDelay();
      const err = options?.simulateWriteError?.({
        op: 'manifestAndChunks',
        chunkCount: params.chunks.length,
      });
      if (err) throw err;

      // Atomic commit in memory: clone first, swap only if nothing threw
      const oldManifest = storedManifest as Partial<WorldManifestV3Record> | null;
      if (
        oldManifest &&
        typeof oldManifest.worldId === 'string' &&
        oldManifest.worldId !== params.manifest.worldId
      ) {
        const oldPrefix = `${oldManifest.worldId}:`;
        for (const k of Array.from(storedChunks.keys())) {
          if (k.startsWith(oldPrefix)) {
            storedChunks.delete(k);
          }
        }
      }

      const writtenKeys: string[] = [];
      for (const chunk of params.chunks) {
        const recKey = makeChunkStorageRecordKey(chunk.worldId, chunk.chunkKey);
        const existing = storedChunks.get(recKey);
        if (isNewerOrEqualChunkRecord(chunk, existing)) {
          storedChunks.set(recKey, structuredCloneSafe(chunk));
          writtenKeys.push(chunk.chunkKey);
        }
      }
      storedManifest = structuredCloneSafe(params.manifest);
      storedSummary = { ...params.summary };
      writeHistory.push({
        op: 'manifestAndChunks',
        writtenChunkKeys: writtenKeys,
        saveGeneration: params.manifest.saveGeneration,
      });
    },

    async writeSingleChunk(chunk: StoredChunkRecordV3): Promise<void> {
      await waitDelay();
      const err = options?.simulateWriteError?.({ op: 'singleChunk', chunkCount: 1 });
      if (err) throw err;

      const recKey = makeChunkStorageRecordKey(chunk.worldId, chunk.chunkKey);
      const existing = storedChunks.get(recKey);
      if (isNewerOrEqualChunkRecord(chunk, existing)) {
        storedChunks.set(recKey, structuredCloneSafe(chunk));
      }
      const m = storedManifest as WorldManifestV3Record | null;
      if (m && m.version === 3 && m.worldId === chunk.worldId) {
        const set = new Set(m.persistedChunkKeys ?? []);
        set.add(chunk.chunkKey);
        const nextRevs = { ...(m.chunkRevisions ?? {}) };
        nextRevs[chunk.chunkKey] = Math.max(nextRevs[chunk.chunkKey] ?? 0, chunk.revision);
        storedManifest = {
          ...m,
          persistedChunkKeys: Array.from(set),
          chunkRevisions: nextRevs,
        };
      }
      writeHistory.push({
        op: 'singleChunk',
        writtenChunkKeys: [chunk.chunkKey],
        saveGeneration: chunk.savedGeneration,
      });
    },

    async readSummary(): Promise<unknown | null> {
      await waitDelay();
      return storedSummary === null ? null : { ...storedSummary };
    },

    async clearV3(): Promise<void> {
      await waitDelay();
      storedManifest = null;
      storedSummary = null;
      storedChunks.clear();
    },

    async readRawV2Save(): Promise<unknown | null> {
      await waitDelay();
      return storedV2Save === null ? null : structuredCloneSafe(storedV2Save);
    },

    async clearV2(): Promise<void> {
      await waitDelay();
      storedV2Save = null;
    },
  };
}

export function getActiveV2StoreDriver(): V2SaveStoreDriver {
  if (customDriver) {
    return customDriver;
  }
  if (hasNativeIndexedDB()) {
    return createBrowserIndexedDBDriver(indexedDB);
  }
  return {
    isAsync: false,
    async readRawSave(): Promise<unknown | null> {
      return inMemorySaveRecord === null ? null : structuredCloneSafe(inMemorySaveRecord);
    },
    async writeSaveAndSummary(save: unknown, summary: SaveSummaryV2Record): Promise<void> {
      writeInMemoryV2Fallback(save, summary);
    },
    async readSummary(): Promise<unknown | null> {
      return inMemorySummaryRecord === null ? null : { ...inMemorySummaryRecord };
    },
    async clearV2(): Promise<void> {
      clearInMemoryV2FallbackStore();
    },
  };
}

export function getActiveV3StoreDriver(): V3ChunkStoreDriver | null {
  if (customV3Driver) {
    return customV3Driver;
  }
  if (customDriver) {
    return null;
  }
  if (hasNativeIndexedDB()) {
    return createBrowserIndexedDBV3Driver(indexedDB);
  }
  return null;
}
