import { strToU8, zipSync } from 'fflate';
import type { ExportBundle } from './index';

/** Zips the bundle under a top folder named after the journey. */
export function zipBundle(bundle: ExportBundle): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const f of bundle.files) entries[`${bundle.slug}/${f.path}`] = strToU8(f.content);
  return zipSync(entries, { level: 6 });
}

export function downloadZip(bundle: ExportBundle): void {
  const blob = new Blob([zipBundle(bundle) as BlobPart], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${bundle.slug}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
