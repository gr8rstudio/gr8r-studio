/* =====================================================================
   ACTIONS · TEAMS: create, edit, delete
   ===================================================================== */
import { $, uid } from '../core/utils.js';
import { PCOLORS } from '../core/constants.js';
import { D, S, mem, team, teamsList } from '../core/store.js';
import { mutate, toast } from '../ui/toast.js';
import { go, render } from '../shell/render.js';
import { openModal } from '../overlays/modals.js';
import { A, IN, confirmDlg, restore, snapshot } from './actions.js';
import { t } from '../core/i18n.js';

A.newTeam = () => {
  S.ui.pop = null;
  S.ui.errors = {};
  S.ui.tform = { name: '', desc: '', icon: 'users', color: 'teal', members: [] };
  openModal({ type: 'team' });
};
A.editTeam = el => {
  const t = team(el.dataset.id);
  if (!t) return;
  S.ui.pop = null;
  S.ui.errors = {};
  S.ui.tform = {
    name: t.name,
    desc: t.desc,
    icon: t.icon,
    color: Object.keys(PCOLORS).find(k => PCOLORS[k] === t.c) || 'slate',
    members: D()
      .members.filter(m => m.team === t.id)
      .map(m => m.id),
  };
  openModal({ type: 'team', edit: t.id });
};
IN.tform = el => {
  S.ui.tform[el.dataset.f] = el.value;
  if (el.dataset.f === 'name' && S.ui.errors.tname && el.value.trim()) {
    S.ui.errors.tname = null;
    render();
  }
};
A.tformSet = el => {
  S.ui.tform[el.dataset.f] = el.dataset.v;
  render();
};
A.tformMember = el => {
  const l = S.ui.tform.members;
  const id = el.dataset.id;
  S.ui.tform.members = l.includes(id) ? l.filter(x => x !== id) : [...l, id];
  render();
};
A.submitTeam = () => {
  const m = S.ui.modals[S.ui.modals.length - 1];
  const f = S.ui.tform;
  f.name = ($('#tm-name')?.value || '').trim();
  f.desc = ($('#tm-desc')?.value || '').trim();
  if (!f.name) {
    S.ui.errors.tname = t('Give the team a name');
    render();
    $('#tm-name')?.focus();
    return;
  }
  if (teamsList().some(t => t.name.toLowerCase() === f.name.toLowerCase() && t.id !== m.edit)) {
    S.ui.errors.tname = t('A team called “{name}” already exists', { name: f.name });
    render();
    $('#tm-name')?.focus();
    return;
  }
  let tm;
  const ok = mutate(() => {
    if (m.edit) {
      tm = team(m.edit);
      Object.assign(tm, { name: f.name, desc: f.desc, icon: f.icon, c: PCOLORS[f.color] });
      D().members.forEach(x => {
        if (x.team === tm.id && !f.members.includes(x.id)) x.team = '';
      });
    } else {
      tm = { id: uid('tm'), name: f.name, desc: f.desc || t('No description yet.'), icon: f.icon, c: PCOLORS[f.color] };
      teamsList().push(tm);
    }
    f.members.forEach(id => {
      const x = mem(id);
      if (x) x.team = tm.id;
    });
  });
  if (!ok) return;
  S.ui.modals.pop();
  if (m.edit) {
    render();
    toast(t('Saved {name}', { name: tm.name }));
  } else {
    go('team', { id: tm.id });
    toast(t('Created {name}', { name: tm.name }));
  }
};
A.delTeam = el => {
  const tm = team(el.dataset.id);
  const n = D().members.filter(x => x.team === tm.id).length;
  const np = D().projects.filter(p => p.team === tm.id).length;
  S.ui.modals.pop();
  confirmDlg({
    title: t('Delete {name}?', { name: tm.name }),
    body: `${n ? (n > 1 ? t('<b>{n} members</b> will have no team', { n }) : t('<b>{n} member</b> will have no team', { n })) : t('The team has no members')}${np ? (np > 1 ? t(' and <b>{n} projects</b> will need a new team', { n: np }) : t(' and <b>{n} project</b> will need a new team', { n: np })) : ''}${t('. People and projects are not deleted.')}`,
    ok: t('Delete team'),
    danger: true,
    icon: 'users',
    run: () => {
      const snap = snapshot();
      if (
        mutate(() => {
          D().teams = teamsList().filter(x => x !== tm);
          D().members.forEach(x => {
            if (x.team === tm.id) x.team = '';
          });
          D().projects.forEach(p => {
            if (p.team === tm.id) p.team = '';
          });
        })
      ) {
        if (S.ui.route === 'team') go('teams');
        toast(t('Deleted {name}', { name: tm.name }), { action: t('Undo'), onAction: () => restore(snap) });
      }
    },
  });
};
