/** Fields whose values are never stored: they become {{SECRET}}. */

export const SECRET = '{{SECRET}}';

const SENSITIVE_WORDS = /pass(word|code|phrase)?|pwd|secret|token|otp|one.?time|cvv|cvc|card.?num|cc.?num|iban|ssn|\bpin\b|api.?key/i;

export interface FieldInfo {
  type?: string | null;
  name?: string | null;
  id?: string | null;
  autocomplete?: string | null;
  label?: string | null;
}

export function isSensitiveField(f: FieldInfo): boolean {
  if ((f.type ?? '').toLowerCase() === 'password') return true;
  const ac = (f.autocomplete ?? '').toLowerCase();
  if (/(^|\s)(current-password|new-password|one-time-code)(\s|$)/.test(ac) || /(^|\s)cc-/.test(ac)) return true;
  return [f.name, f.id, f.label].some((v) => !!v && SENSITIVE_WORDS.test(v));
}

export function maskValue(f: FieldInfo, value: string): string {
  return isSensitiveField(f) ? SECRET : value;
}
