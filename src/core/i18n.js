/* ---------- i18n ----------
   Source strings are the keys (English). Only pt-BR has a real dictionary;
   other locales from the legacy list fall back to English.
   `setLang` is called from applyPrefs (core/theme.js) on every render,
   so this module never depends on the store. */
import ptA from './i18n-pt-a.js';
import ptB from './i18n-pt-b.js';
import ptC from './i18n-pt-c.js';
import ptD from './i18n-pt-d.js';
import ptE from './i18n-pt-e.js';
import ptF from './i18n-pt-f.js';

const PT = Object.assign({}, ptA, ptB, ptC, ptD, ptE, ptF);

const CODES = {
  'English (US)': 'en-US',
  'English (UK)': 'en-GB',
  Deutsch: 'de',
  Español: 'es',
  Français: 'fr',
  日本語: 'ja',
  'Português (BR)': 'pt-BR',
};

let current = 'en';
export const langCode = () => CODES[current] || 'en';
export const isPt = () => current === 'Português (BR)';

export function setLang(value) {
  current = value || 'English (US)';
  if (typeof document !== 'undefined') document.documentElement.lang = langCode();
}

/* Third arg disambiguates senses that share one English word (e.g. Archive noun vs verb). */
export function t(en, params, pt) {
  let s = (isPt() && (pt || PT[en])) || en;
  if (params) for (const k of Object.keys(params)) s = s.split('{' + k + '}').join(params[k]);
  return s;
}

/* Singular/plural pair for n (e.g. tn(n, '{n} task', '{n} tasks', { n })). */
export function tn(n, one, many, params) {
  return t(n === 1 ? one : many, { n, ...params });
}
