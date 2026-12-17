/* =====================================================================
   ACTIONS · ARCHIVE: restore and purge
   ===================================================================== */
import { esc } from '../core/utils.js';
import { logAct, task } from '../core/store.js';
import { mutate, toast } from '../ui/toast.js';
import { A, confirmDlg, deleteTasks } from './actions.js';
import { t } from '../core/i18n.js';

A.restoreTask = el => {
  const tk = task(el.dataset.id);
  if (
    mutate(() => {
      tk.archived = false;
      tk.archivedAt = null;
      logAct('restored', tk);
    })
  )
    toast(t('Restored “{title}”', { title: tk.title }), { action: t('Open'), onAction: () => A.openTask({ dataset: { id: tk.id } }) });
};
A.purgeTask = el => {
  const tk = task(el.dataset.id);
  confirmDlg({
    title: t('Delete task permanently?'),
    body: `<b>${esc(tk.title)}</b>${t(", its subtasks, comments, and attachments will be deleted for everyone. This can't be undone.")}`,
    ok: t('Delete permanently'),
    danger: true,
    run: () => {
      if (mutate(() => deleteTasks([tk.id]))) toast(t('Deleted “{title}”', { title: tk.title }));
    },
  });
};
