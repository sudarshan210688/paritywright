/**
 * Model cache in Cache Storage. Engine.create() has no persistent cache and the HTTP cache does not
 * reliably keep multi-GB files, so the first load downloads the file into Cache Storage with progress,
 * and every load streams it back from there.
 */
export const MODEL_CACHE = 'paritywright-models-v1';

export interface Progress {
  phase: 'download' | 'cache';
  loaded: number;
  total?: number;
}

function counting(body: ReadableStream<Uint8Array>, phase: Progress['phase'], total: number | undefined, onProgress: (p: Progress) => void) {
  let loaded = 0;
  let last = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctrl) {
        loaded += chunk.byteLength;
        if (Date.now() - last > 250) {
          last = Date.now();
          onProgress({ phase, loaded, ...(total ? { total } : {}) });
        }
        ctrl.enqueue(chunk);
      },
      flush() {
        onProgress({ phase, loaded, ...(total ? { total } : {}) });
      },
    }),
  );
}

const lengthOf = (r: Response) => {
  const n = Number(r.headers.get('content-length'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export async function isCached(url: string): Promise<boolean> {
  const cache = await caches.open(MODEL_CACHE);
  return !!(await cache.match(url));
}

/** Downloads `url` into the cache if needed, then returns a stream of the cached file. */
export async function openModelStream(url: string, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  const cache = await caches.open(MODEL_CACHE);
  let hit = await cache.match(url);
  if (!hit) {
    const res = await fetch(url, { signal });
    if (!res.ok || !res.body) throw new Error(`Model download failed: HTTP ${res.status} for ${url}`);
    const total = lengthOf(res);
    const body = counting(res.body, 'download', total, onProgress);
    await cache.put(url, new Response(body, { headers: { 'content-type': 'application/octet-stream', ...(total ? { 'content-length': String(total) } : {}) } }));
    hit = await cache.match(url);
    if (!hit?.body) throw new Error('Model was downloaded but could not be read back from the cache.');
  }
  return counting(hit.body!, 'cache', lengthOf(hit), onProgress);
}

export async function clearModelCache(): Promise<void> {
  await caches.delete(MODEL_CACHE);
}
