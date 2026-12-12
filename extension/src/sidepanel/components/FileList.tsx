import type { ExportFile } from '../export';
import { Chip, type ChipTone } from './ui/chip';

export const FILE_TONE: Record<ExportFile['beam'], ChipTone> = {
  ui: 'ui',
  webmcp: 'webmcp',
  parity: 'parity',
  contract: 'contract',
  agent: 'agent',
  config: 'neutral',
};

export const FILE_LABEL: Record<ExportFile['beam'], string> = {
  ui: 'UI spec',
  webmcp: 'WebMCP spec',
  parity: 'Parity spec',
  contract: 'Contract',
  agent: 'DevTools MCP kit',
  config: 'Config',
};

export function size(n: number): string {
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} kB`;
}

/** Generated files; each row opens to show the file. */
export function FileList({ files, label }: { files: ExportFile[]; label: string }) {
  return (
    <section aria-label={label}>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {files.map((f) => (
          <li key={f.path} className="rounded-[10px] border border-line bg-card px-2.5 py-2">
            <details>
              <summary className="flex cursor-pointer list-none items-center gap-2">
                <Chip tone={FILE_TONE[f.beam]} className="font-body font-semibold">
                  {FILE_LABEL[f.beam]}
                </Chip>
                <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{f.path}</span>
                <span className="text-[11px] text-muted">{size(new TextEncoder().encode(f.content).length)}</span>
              </summary>
              <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-ink p-2 font-mono text-[10.5px] leading-[1.45] text-[#E5E7F2]">{f.content}</pre>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Export notes for one tab. */
export function Notes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-[11px] text-warn" aria-label="Export notes">
      {notes.map((w, i) => (
        <li key={i}>{w}</li>
      ))}
    </ul>
  );
}
