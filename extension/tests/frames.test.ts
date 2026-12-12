// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { cssString, findFrameElement, frameHopFor, locateFrame } from '../src/content/frames';

beforeEach(() => {
  document.body.innerHTML = `
    <iframe title="Cart widget" src="/w/cart.html"></iframe>
    <iframe title="Ad" src="https://ads.example/a.html"></iframe>
    <iframe title="Ad" src="https://ads.example/b.html#x"></iframe>
    <iframe name="help" src="https://help.example/chat"></iframe>
    <iframe id="map1" src="https://maps.example/embed?q=1"></iframe>
    <iframe src="https://plain.example/one.html"></iframe>
    <iframe src="https://plain.example/one.html?v=2"></iframe>`;
});

describe('frame locator', () => {
  it('prefers a unique title', () => {
    expect(locateFrame(document, new URL('/w/cart.html', document.baseURI).href)).toEqual({ css: 'iframe[title="Cart widget"]' });
  });

  it('falls back to src when the title repeats, ignoring the hash', () => {
    expect(locateFrame(document, 'https://ads.example/b.html')).toEqual({ css: 'iframe[src="https://ads.example/b.html#x"]' });
  });

  it('uses name, then id', () => {
    expect(locateFrame(document, 'https://help.example/chat')).toEqual({ css: 'iframe[name="help"]' });
    expect(locateFrame(document, 'https://maps.example/embed?q=1')).toEqual({ css: '#map1' });
  });

  it('matches origin + path when the child navigated within the page (query changed)', () => {
    const el = findFrameElement(document, 'https://maps.example/embed?q=2');
    expect(el?.id).toBe('map1');
  });

  it('uses an index when nothing is unique', () => {
    const frames = document.querySelectorAll('iframe');
    frames[6]!.setAttribute('src', 'https://plain.example/one.html');
    expect(frameHopFor(frames[6] as HTMLIFrameElement)).toEqual({ css: 'iframe', nth: 6 });
  });

  it('returns null when no frame matches and there are several', () => {
    expect(locateFrame(document, 'https://nowhere.example/')).toBeNull();
  });

  it('takes the only frame when the URL does not match', () => {
    document.body.innerHTML = '<iframe srcdoc="<p>x</p>"></iframe>';
    expect(locateFrame(document, 'about:srcdoc')).toEqual({ css: 'iframe', nth: 0 });
  });

  it('escapes quotes in CSS strings', () => {
    expect(cssString('a "b" \\c')).toBe('"a \\"b\\" \\\\c"');
  });
});
