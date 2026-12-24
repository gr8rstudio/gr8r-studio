/* =====================================================================
   QUIRE — core: utils, icons, seed data, store, render loop, events
   ===================================================================== */
import { isPt } from './i18n.js';
// Web fonts load without blocking first paint (the link starts as media=print).
document.querySelectorAll('link[data-font]').forEach(l => {
  l.media = 'all';
});
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 8);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl';

/* ---------- dates ---------- */
export const DAY = 864e5;
export const sod = d => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
export const TODAY = sod(new Date());
export const iso = d => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const parse = s => {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addD = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const dOff = n => iso(addD(TODAY, n));
export const diffD = (a, b) => Math.round((sod(a) - sod(b)) / DAY);
const EN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EN_WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PT_MON = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const PT_MONL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const PT_WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const PT_WDL = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
/* Live bindings: reassigned from preferences on every render (core/theme.js), like dateFormat below. */
export let MON = EN_MON;
export let MONL = EN_MONL;
export let WD = EN_WD;
export let WDL = EN_WDL;
export function setDateNames(pt) {
  MON = pt ? PT_MON : EN_MON;
  MONL = pt ? PT_MONL : EN_MONL;
  WD = pt ? PT_WD : EN_WD;
  WDL = pt ? PT_WDL : EN_WDL;
}
/* Date phrases whose word order depends on the language: pt puts the day
   first ("15 jan", "22 de dezembro", "janeiro de 2027"). */
export const shortDay = d => (isPt() ? `${d.getDate()} ${MON[d.getMonth()]}` : `${MON[d.getMonth()]} ${d.getDate()}`);
export const longDay = d => {
  const mon = MONL[d.getMonth()];
  return isPt() ? `${WDL[d.getDay()]}, ${d.getDate()} de ${mon[0].toLowerCase() + mon.slice(1)}` : `${WDL[d.getDay()]}, ${mon} ${d.getDate()}`;
};
export const monthYear = d => (isPt() ? `${MONL[d.getMonth()]} de ${d.getFullYear()}` : `${MONL[d.getMonth()]} ${d.getFullYear()}`);
/* Set from preferences on every render (core/theme.js), so utils never depends on the store. */
export let dateFormat = 'MMM d';
export function setDateFormat(f) {
  dateFormat = f || 'MMM d';
}
export function fmtDate(s, long) {
  const d = typeof s === 'string' ? parse(s) : s;
  if (!d) return '';
  const fmt = dateFormat;
  if (fmt === 'd/M') return `${d.getDate()}/${d.getMonth() + 1}${long ? '/' + d.getFullYear() : ''}`;
  if (fmt === 'M/d') return `${d.getMonth() + 1}/${d.getDate()}${long ? '/' + d.getFullYear() : ''}`;
  if (fmt === 'yyyy-MM-dd') return iso(d);
  if (isPt()) return `${shortDay(d)}${long || d.getFullYear() !== TODAY.getFullYear() ? ' ' + d.getFullYear() : ''}`;
  return `${MON[d.getMonth()]} ${d.getDate()}${long || d.getFullYear() !== TODAY.getFullYear() ? ', ' + d.getFullYear() : ''}`;
}
export function relDate(s) {
  if (!s) return '';
  const n = diffD(parse(s), TODAY);
  if (n === 0) return isPt() ? 'Hoje' : 'Today';
  if (n === 1) return isPt() ? 'Amanhã' : 'Tomorrow';
  if (n === -1) return isPt() ? 'Ontem' : 'Yesterday';
  if (n > 1 && n < 7) return WD[parse(s).getDay()];
  return fmtDate(s);
}
export function ago(ts) {
  const m = Math.round((Date.now() - ts) / 6e4);
  if (m < 1) return isPt() ? 'agora mesmo' : 'just now';
  if (m < 60) return isPt() ? 'há ' + m + ' min' : m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 24) return isPt() ? 'há ' + h + ' h' : h + 'h ago';
  const d = Math.round(h / 24);
  if (d < 7) return isPt() ? 'há ' + d + ' d' : d + 'd ago';
  return fmtDate(iso(new Date(ts)));
}
export const minsAgo = m => Date.now() - m * 6e4;
export function dayBucket(ts) {
  const n = diffD(new Date(ts), TODAY);
  if (n === 0) return isPt() ? 'Hoje' : 'Today';
  if (n === -1) return isPt() ? 'Ontem' : 'Yesterday';
  if (n > -7) return isPt() ? 'Esta semana' : 'This week';
  return isPt() ? 'Anteriores' : 'Earlier';
}
