import { spawn } from 'node:child_process';

const processes = [
  {
    name: 'web',
    args: ['node_modules/vite/bin/vite.js'],
    env: {},
  },
  {
    name: 'api',
    args: ['node_modules/tsx/dist/cli.mjs', 'watch', 'server/bootstrap.ts'],
    env: { API_PORT: '3001' },
  },
];

const children = processes.map(({ name, args, env }) => {
  const child = spawn(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env, NODE_ENV: 'development' },
  });
  child.on('error', error => {
    console.error(`[${name}] ${error.message}`);
    stop(1);
  });
  child.on('exit', code => {
    if (!shuttingDown && code !== 0) stop(code ?? 1);
  });
  return child;
});

let shuttingDown = false;
function stop(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill('SIGTERM');
  }
  process.exitCode = code;
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
