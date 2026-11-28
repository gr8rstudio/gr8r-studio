import fs from 'node:fs';

/**
 * Watch a config directory and debounce bursts into one `config:changed` callback.
 * Changes apply to new runs only; callers must not mutate an in-flight stage definition.
 */
export function watchConfig(root, onChange, { delay = 50 } = {}) {
  let timer = null;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, delay);
  };
  let watcher;
  try {
    watcher = fs.watch(root, { recursive: true }, schedule);
  } catch {
    watcher = fs.watch(root, schedule);
  }
  return {
    close() {
      clearTimeout(timer);
      watcher.close();
    },
  };
}
