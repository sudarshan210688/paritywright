/**
 * Removes stores this extension no longer uses: any Cache Storage cache other than the current model cache,
 * and any IndexedDB database other than the current one. These only exist on this extension's own origin, so
 * nothing outside the extension is touched. Frees the space taken by old model downloads and recordings.
 * Runs on install or update; when there is nothing stale it does nothing.
 */
import { MODEL_CACHE } from '../sidepanel/llm/modelCache';
import { DB_NAME } from './db';

export interface StoreAccess {
  listCaches(): Promise<string[]>;
  deleteCache(name: string): Promise<boolean>;
  listDatabases(): Promise<string[]>;
  deleteDatabase(name: string): Promise<void>;
}

/** Browser stores as seen from the service worker. */
export const browserStores: StoreAccess = {
  listCaches: () => caches.keys(),
  deleteCache: (name) => caches.delete(name),
  listDatabases: async () => (await indexedDB.databases()).map((d) => d.name ?? '').filter(Boolean),
  deleteDatabase: (name) =>
    new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    }),
};

/** Deletes every stale cache and database. Never throws: a failed cleanup must not break the extension. */
export async function removeStaleStores(stores: StoreAccess = browserStores): Promise<string[]> {
  const removed: string[] = [];
  try {
    for (const name of await stores.listCaches()) {
      if (name !== MODEL_CACHE && (await stores.deleteCache(name))) removed.push(`cache ${name}`);
    }
  } catch (err) {
    console.warn('[paritywright] could not clean up old caches', err);
  }
  try {
    for (const name of await stores.listDatabases()) {
      if (name === DB_NAME) continue;
      await stores.deleteDatabase(name);
      removed.push(`database ${name}`);
    }
  } catch (err) {
    console.warn('[paritywright] could not clean up old databases', err);
  }
  return removed;
}
