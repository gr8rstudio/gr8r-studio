import fs from 'node:fs';
import { spawn } from 'node:child_process';

// Simulates an agent that spawned a child: both must die with the process group.
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
  stdio: 'ignore',
});
if (process.env.FACTORY_TEST_PID_FILE) {
  fs.writeFileSync(process.env.FACTORY_TEST_PID_FILE, String(child.pid));
}
process.stdout.write('ready\n');
setInterval(() => {}, 1000);
