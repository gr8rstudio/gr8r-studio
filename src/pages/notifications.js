/* ---------- NOTIFICATIONS ---------- */
import { ago, dayBucket, esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { D, S, proj, task } from '../core/store.js';
import { empty, fmtComment } from '../ui/helpers.js';
import { notifIcon, notifText } from './inbox.js';
import { t } from '../core/i18n.js';

export function pageNotifications() {
  const f = S.ui.notifFilter;
  let ns = D()
    .notifs.slice()
    .sort((a, b) => b.at - a.at);
  const unread = ns.filter(n => !n.read).length;
  if (f === 'unread') ns = ns.filter(n => !n.read);
  const buckets = {};
  ns.forEach(n => (buckets[dayBucket(n.at)] ||= []).push(n));
  return `<div class="page" style="max-width:820px">
    <div class="ph"><div><h1 class="row" style="gap:10px">${t('Notifications')} ${unread ? `<span class="badge accent">${unread === 1 ? t('1 unread') : t('{n} unread', { n: unread })}</span>` : ''}</h1><p>${t('Updates on tasks and projects you follow.')}</p></div>
      <div class="acts"><div class="seg">${[
        ['all', 'All'],
        ['unread', 'Unread'],
      ]
        .map(([k, n]) => `<button class="${f === k ? 'on' : ''}" data-a="set" data-k="notifFilter" data-v="${k}">${t(n)}</button>`)
        .join('')}</div>
      <button class="btn btn-secondary" data-a="markAllRead" ${unread ? '' : 'disabled'}>${ic('check-check', 14)}${t('Mark all as read')}</button>
      <button class="ibtn" data-a="go" data-r="settings" data-sec="notif-email" data-tip="${t('Notification preferences')}" aria-label="${t('Notification preferences')}">${ic('settings-2', 16)}</button></div></div>
    ${
      ns.length
        ? Object.entries(buckets)
            .map(
              ([b, list]) =>
                `<div class="day-h">${b}</div><div class="panel" style="overflow:hidden">${list
                  .map(n => {
                    const tk = n.task ? task(n.task) : null;
                    const p = n.project ? proj(n.project) : tk ? proj(tk.project) : null;
                    return `<div class="nrow ${n.read ? '' : 'unread'}" data-a="openNotif" data-id="${n.id}" role="button" tabindex="0">
        ${notifIcon(n)}<div class="grow" style="font-size:13px"><div>${notifText(n)}</div><div class="muted trunc" style="font-size:12.5px;margin-top:2px">${fmtComment(n.snippet)}</div><div class="faint" style="font-size:11.5px;margin-top:4px">${p ? esc(p.name) + ' · ' : ''}${ago(n.at)}</div></div>
        ${n.read ? '' : '<span style="width:7px;height:7px;border-radius:50%;background:var(--accent);margin-top:8px" aria-label="' + t('Unread') + '"></span>'}
        <button class="ibtn ibtn-sm" data-a="toggleRead" data-id="${n.id}" data-tip="${n.read ? t('Mark as unread') : t('Mark as read')}" aria-label="${t('Toggle read')}">${ic(n.read ? 'mail' : 'check', 14)}</button></div>`;
                  })
                  .join('')}</div>`,
            )
            .join('')
        : `<div class="panel">${empty('bell-off', t("You're all caught up."), t("No unread notifications. We'll let you know when something needs you."), `<button class="btn btn-secondary btn-sm" data-a="set" data-k="notifFilter" data-v="all">${t('Show all')}</button>`)}</div>`
    }
  </div>`;
}
