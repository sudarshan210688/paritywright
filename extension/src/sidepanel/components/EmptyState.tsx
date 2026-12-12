import type { ReactNode } from 'react';
import { Card } from './ui/card';

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-1.5 p-4">
      <h2 className="m-0 text-[13px] font-semibold">{title}</h2>
      <p className="m-0 text-[12px] leading-[1.5] text-muted">{children}</p>
    </Card>
  );
}
