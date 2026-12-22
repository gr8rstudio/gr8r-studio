/* ---------- translations ----------
   The English source text is the key: tr('Due date') returns the text for the
   active language, or the English text itself when there is no translation.
   The language is read once at load; changing it in Settings reloads the page,
   so module-level constants can call tr() too. */
import { ptBR } from '../i18n/pt-BR.js';

export const STORE_KEY = 'gr8r.v2';
export const PT_BR = 'Português (Brasil)';

function savedLang() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY))?.prefs?.lang;
  } catch {
    return null; /* storage blocked or corrupt: use English */
  }
}
export const isPt = savedLang() === PT_BR;
export const LOCALE = isPt ? 'pt-BR' : 'en';
const dict = isPt ? ptBR : {};

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);

/** Translate a text, filling {name} placeholders. Values are inserted as given, so escape them for HTML first. */
export const tr = (s, vars) => fill(Object.hasOwn(dict, s) ? dict[s] : s, vars);

/** Same as tr(), for a word that needs a different translation in one context (dictionary key "context|text"). */
export const trc = (ctx, s, vars) => (Object.hasOwn(dict, ctx + '|' + s) ? fill(dict[ctx + '|' + s], vars) : tr(s, vars));

/** Pick the singular or plural text for n; {n} is filled in. When English uses one text for both, the
    singular translation goes under "one|text". */
export const trn = (n, one, many, vars) => (n === 1 ? trc('one', one, { n, ...vars }) : tr(many, { n, ...vars }));
