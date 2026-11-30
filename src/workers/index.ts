import { startWorkers, stopWorkers } from './queue';

async function run() {
  await startWorkers();
  const shutdown = async () => {
    await stopWorkers();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

run().catch(() => {
  // Do not print connection strings or mailbox secrets through provider errors.
  process.stderr.write('ZYT worker failed to start. Check DATABASE_URL and service health.\n');
  process.exitCode = 1;
});
