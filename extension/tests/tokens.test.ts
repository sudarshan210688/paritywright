import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { colors, spectrum } from '../src/sidepanel/theme/tokens';

const css = readFileSync(resolve(__dirname, '../src/sidepanel/index.css'), 'utf8');

function cssColors(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--color-([a-z-]+):\s*(#[0-9A-Fa-f]{6});/g)) out[m[1]!] = m[2]!.toUpperCase();
  return out;
}

describe('theme tokens', () => {
  it('index.css @theme mirrors tokens.ts exactly', () => {
    const fromTs = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, v.toUpperCase()]));
    expect(cssColors()).toEqual(fromTs);
  });

  it('spectrum line in CSS matches tokens.ts', () => {
    expect(css).toContain(spectrum);
  });
});
