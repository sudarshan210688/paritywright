/** The Gemma models ParityWright may load (litert-community on Hugging Face, browser "-web" files). */
export interface ModelEntry {
  id: 'gemma-4-E4B' | 'gemma-4-E2B';
  label: string;
  repo: string;
  file: string;
  sizeBytes: number;
}

const GB = 1_000_000_000;

export const MODELS: readonly ModelEntry[] = [
  { id: 'gemma-4-E4B', label: 'Gemma 4 E4B', repo: 'litert-community/gemma-4-E4B-it-litert-lm', file: 'gemma-4-E4B-it-web.litertlm', sizeBytes: 2.97 * GB },
  { id: 'gemma-4-E2B', label: 'Gemma 4 E2B', repo: 'litert-community/gemma-4-E2B-it-litert-lm', file: 'gemma-4-E2B-it-web.litertlm', sizeBytes: 2.01 * GB },
];

export type ModelId = ModelEntry['id'];

export class UnknownModelError extends Error {
  constructor(id: string) {
    super(`Unknown model id "${id}". Known: ${MODELS.map((m) => m.id).join(', ')}.`);
    this.name = 'UnknownModelError';
  }
}

export function getModel(id: string): ModelEntry {
  const m = MODELS.find((x) => x.id === id);
  if (!m) throw new UnknownModelError(id);
  return m;
}

/** Direct download URL (explicit -web file, no hf:// lookup). */
export function modelUrl(m: ModelEntry): string {
  return `https://huggingface.co/${m.repo}/resolve/main/${m.file}`;
}

/** Load order: E4B then E2B on WebGPU; E2B on CPU only when there is no WebGPU adapter. */
export const LOAD_CHAIN: ReadonlyArray<{ model: ModelId; backend: 'gpu' | 'cpu' }> = [
  { model: 'gemma-4-E4B', backend: 'gpu' },
  { model: 'gemma-4-E2B', backend: 'gpu' },
  { model: 'gemma-4-E2B', backend: 'cpu' },
];

export function formatBytes(n: number): string {
  return n >= GB ? `${(n / GB).toFixed(2)} GB` : `${Math.round(n / 1_000_000)} MB`;
}
