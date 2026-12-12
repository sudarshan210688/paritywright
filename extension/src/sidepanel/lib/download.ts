/** Saves text as a file through the browser's download (no extra permission needed). */
export function downloadText(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "Chrome 158" from the user agent, or null. */
export function chromeVersion(ua: string = navigator.userAgent): string | null {
  const m = /Chrome\/(\d+(?:\.\d+){0,3})/.exec(ua);
  return m ? `Chrome ${m[1]}` : null;
}
