/**
 * ParityWright theme tokens — the single source of truth for colours and fonts.
 * src/sidepanel/index.css mirrors these in its Tailwind `@theme` block;
 * tests/tokens.test.ts keeps both in sync.
 */
export const colors = {
  ink: '#14182B',
  'ink-soft': '#262B45',
  'on-ink-muted': '#C9CCE0',
  surface: '#F7F8FB',
  card: '#FFFFFF',
  line: '#E3E6EE',
  muted: '#5B6478',
  primary: '#4F46E5',
  'primary-hover': '#3730A3',
  'beam-ui': '#4F46E5',
  'beam-ui-tint': '#EEEDFD',
  'beam-webmcp': '#0E7490',
  'beam-webmcp-tint': '#E3F1F4',
  'beam-parity': '#B45309',
  'beam-parity-tint': '#FBF0E4',
  'beam-contract': '#475569',
  'beam-contract-tint': '#EEF1F5',
  'beam-agent': '#7C3AED',
  'beam-agent-tint': '#F1EBFD',
  pass: '#2E7D4F',
  'pass-tint': '#E8F3EC',
  warn: '#8A5A12',
  'warn-tint': '#F6EEDF',
  fail: '#B3261E',
  'fail-tint': '#FBE9E8',
} as const;

export const fonts = {
  body: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, 'Cascadia Code', Consolas, monospace",
} as const;

/** The 3 px line under the header (and in the logo). */
export const spectrum = 'linear-gradient(90deg, #4F46E5, #0E7490, #2E7D4F, #B45309, #B3261E)';

export type ColorToken = keyof typeof colors;
