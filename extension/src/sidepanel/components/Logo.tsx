/** ParityWright logo: two parallel beams (UI path and tool path) ending in a check mark. Decorative. */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <path d="M3 9.5 H11" stroke="#8C86FF" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M3 16.5 H11" stroke="#2FB8CE" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M13 13 L16.5 17.5 L23 7.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
