// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { accessibleName, getRole } from '../src/content/aria';
import { buildLocator, cssPath, q } from '../src/content/locators';

const html = readFileSync(resolve(__dirname, 'fixtures/locators.html'), 'utf8');
const $ = (sel: string) => document.querySelector(sel)!;

beforeEach(() => {
  document.body.innerHTML = html;
});

describe('aria', () => {
  it('computes implicit roles', () => {
    expect(getRole($('a'))).toBe('link');
    expect(getRole($('#storage'))).toBe('combobox');
    expect(getRole($('input[type=email]'))).toBe('textbox');
    expect(getRole($('input[type=checkbox]'))).toBe('checkbox');
    expect(getRole($('h1'))).toBe('heading');
  });

  it('computes accessible names from content, aria-label and labels', () => {
    expect(accessibleName($('#bag'))).toBe('Bag (0)');
    expect(accessibleName($('button[aria-label]'))).toBe('Close dialog');
    expect(accessibleName($('#storage'))).toBe('Storage');
    expect(accessibleName($('input[type=email]'))).toBe('Email');
    expect(accessibleName($('input[type=checkbox]'))).toBe('I accept the terms');
  });
});

describe('buildLocator', () => {
  it('uses getByRole for a unique role + name', () => {
    expect(buildLocator($('#bag')).value).toBe("getByRole('button', { name: 'Bag (0)' })");
  });

  it('uses exact: true when the name is a substring of another visible element name', () => {
    const add = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Add to bag' && !b.hidden)!;
    expect(buildLocator(add).value).toBe("getByRole('button', { name: 'Add to bag' })");
  });

  it('ignores hidden duplicates when checking uniqueness', () => {
    // two hidden "Add to bag" buttons exist; the visible one is still unique
    const visible = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent === 'Add to bag');
    expect(visible).toHaveLength(3);
    expect(buildLocator(visible[0]!).strategy).toBe('role');
  });

  it('falls back to CSS when the role + name is duplicated', () => {
    const firstAdd = $('section.card button');
    const loc = buildLocator(firstAdd);
    expect(loc.strategy).toBe('css');
    expect(loc.value).toBe("locator('section:nth-of-type(1) > button')");
    expect(document.querySelectorAll('section:nth-of-type(1) > button')).toHaveLength(1);
  });

  it('uses getByRole for a labelled select and keeps getByLabel as an alternate', () => {
    const loc = buildLocator($('#storage'));
    expect(loc.value).toBe("getByRole('combobox', { name: 'Storage' })");
    expect(loc.alternates[0]).toBe("getByLabel('Storage')");
  });

  it('uses getByLabel for a password field (no ARIA role)', () => {
    expect(buildLocator($('#pw')).value).toBe("getByLabel('Password')");
  });

  it('uses getByRole textbox named by placeholder, with getByPlaceholder as an alternate', () => {
    const loc = buildLocator($('input[placeholder]'));
    expect(loc.value).toBe("getByRole('textbox', { name: 'Search products' })");
    expect(loc.alternates).toContain("getByPlaceholder('Search products')");
  });

  it('uses getByText for a clickable div with unique text', () => {
    expect(buildLocator($('.promo')).value).toBe("getByText('Free shipping today')");
  });

  it('uses getByTestId when nothing else is unique', () => {
    expect(buildLocator($('[data-testid=price-tag]')).value).toBe("getByTestId('price-tag')");
  });

  it('builds a unique CSS path as the last resort', () => {
    const second = document.querySelectorAll('ul.list span.x')[1]!;
    const sel = cssPath(second);
    expect(document.querySelectorAll(sel)).toHaveLength(1);
    expect(document.querySelector(sel)).toBe(second);
  });

  it('never returns more than two alternates', () => {
    for (const el of Array.from(document.querySelectorAll('body *'))) expect(buildLocator(el).alternates.length).toBeLessThanOrEqual(2);
  });
});

describe('cssPath on the page background', () => {
  it('never returns an empty selector', () => {
    expect(cssPath(document.documentElement)).toBe('html');
    expect(cssPath(document.body)).not.toBe('');
    expect(buildLocator(document.documentElement).value).not.toBe("locator('')");
  });
});

describe('q', () => {
  it('escapes quotes and backslashes', () => {
    expect(q("it's a \\ path")).toBe("'it\\'s a \\\\ path'");
  });
});
