import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type BadgeTone = 'pass' | 'warn' | 'fail' | 'neutral';

const tones: Record<BadgeTone, string> = {
  pass: 'bg-pass-tint text-pass',
  warn: 'bg-warn-tint text-warn',
  fail: 'bg-fail-tint text-fail',
  neutral: 'bg-surface text-muted',
};

/** Status pill: pass / warn / fail / neutral. */
export function Badge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 font-body text-[11px] font-semibold', tones[tone], className)}>
      {children}
    </span>
  );
}
