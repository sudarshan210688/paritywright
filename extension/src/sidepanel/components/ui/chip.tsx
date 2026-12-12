import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type ChipTone = 'ui' | 'webmcp' | 'parity' | 'contract' | 'agent' | 'neutral';

const tones: Record<ChipTone, string> = {
  ui: 'bg-beam-ui-tint text-beam-ui',
  webmcp: 'bg-beam-webmcp-tint text-beam-webmcp',
  parity: 'bg-beam-parity-tint text-beam-parity',
  contract: 'bg-beam-contract-tint text-beam-contract',
  agent: 'bg-beam-agent-tint text-beam-agent',
  neutral: 'bg-surface text-muted',
};

/** Monospace chip for tool names, locators and file names, tinted by output (beam). */
export function Chip({ tone = 'neutral', children, className, title }: { tone?: ChipTone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-medium', tones[tone], className)}>
      {children}
    </span>
  );
}
