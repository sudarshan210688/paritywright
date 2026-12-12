import { describe, expect, it, vi } from 'vitest';
import { removeStaleStores, type StoreAccess } from '../src/background/legacy';
import { MODEL_CACHE } from '../src/sidepanel/llm/modelCache';
import { DB_NAME } from '../src/background/db';

function fakeStores(cacheNames: string[], dbNames: string[]): StoreAccess & { deleteCache: ReturnType<typeof vi.fn>; deleteDatabase: ReturnType<typeof vi.fn> } {
  return {
    listCaches: async () => cacheNames,
    deleteCache: vi.fn().mockResolvedValue(true),
    listDatabases: async () => dbNames,
    deleteDatabase: vi.fn().mockResolvedValue(undefined),
  };
}

describe('stale store cleanup', () => {
  it('deletes old caches and databases, keeps the current ones', async () => {
    const s = fakeStores([MODEL_CACHE, 'old-models-v1'], [DB_NAME, 'old-db']);
    const removed = await removeStaleStores(s);
    expect(s.deleteCache).toHaveBeenCalledTimes(1);
    expect(s.deleteCache).toHaveBeenCalledWith('old-models-v1');
    expect(s.deleteDatabase).toHaveBeenCalledTimes(1);
    expect(s.deleteDatabase).toHaveBeenCalledWith('old-db');
    expect(removed).toEqual(['cache old-models-v1', 'database old-db']);
  });

  it('does nothing when only current stores exist', async () => {
    const s = fakeStores([MODEL_CACHE], [DB_NAME]);
    expect(await removeStaleStores(s)).toEqual([]);
    expect(s.deleteCache).not.toHaveBeenCalled();
    expect(s.deleteDatabase).not.toHaveBeenCalled();
  });

  it('does not throw when listing fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const removed = await removeStaleStores({
      listCaches: () => Promise.reject(new Error('no')),
      deleteCache: vi.fn(),
      listDatabases: () => Promise.reject(new Error('no')),
      deleteDatabase: vi.fn(),
    });
    expect(removed).toEqual([]);
    warn.mockRestore();
  });
});
