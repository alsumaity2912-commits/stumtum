// Starts the real Edge Function under Deno in a child process.
// Network access is limited to this machine, so a test can never reach the real USDA.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WRAPPER = fileURLToPath(new URL('./serve-function.ts', import.meta.url));

function denoBinary() {
  const local = `${ROOT}node_modules/deno/${process.platform === 'win32' ? 'deno.exe' : 'deno'}`;
  // the npm package puts the binary in place the first time its launcher runs
  if (!existsSync(local)) execFileSync(process.execPath, [`${ROOT}node_modules/deno/bin.cjs`, '--version'], { stdio: 'ignore' });
  return local;
}

export function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

export async function startFunction(env) {
  const port = await freePort();
  // only what Deno itself needs from this machine, plus the settings the test passes
  const base = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LOCALAPPDATA']) {
    if (process.env[k] !== undefined) base[k] = process.env[k];
  }
  const child = spawn(denoBinary(), ['run', '--no-config', '--no-lock', '--allow-env', '--allow-net=127.0.0.1', WRAPPER], {
    env: { ...base, DENO_DIR: `${ROOT}test-output/deno`, DENO_NO_UPDATE_CHECK: '1', NO_COLOR: '1', ...env, FUNCTION_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let output = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`function did not start:\n${output}`)), 60_000);
    const onData = (d) => {
      output += d;
      if (output.includes('listening')) { clearTimeout(timer); resolve(); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`function exited ${code}:\n${output}`)); });
  });
  return {
    url: `http://127.0.0.1:${port}`,
    log: () => output,
    close: () => new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.removeAllListeners('exit');
      child.on('exit', resolve);
      child.kill();
    }),
  };
}
