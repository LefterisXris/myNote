// Εκκίνηση: node server/index.js [--open] [--auto-exit] [--port N] [--data DIR]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createApp } from './app.js';

const appRoot = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 ? args[i + 1] : undefined;
};

let config = {};
try {
  config = JSON.parse(fs.readFileSync(path.join(appRoot, 'mynotes.config.json'), 'utf8'));
} catch {
  // προαιρετικό αρχείο ρυθμίσεων
}

const dataDir = path.resolve(appRoot, option('data') || process.env.MYNOTES_DATA || config.dataDir || 'data');
const distDir = path.join(appRoot, 'dist');
const firstPort = Number(option('port') || process.env.MYNOTES_PORT || config.port || 4747);
const HOST = '127.0.0.1';

function openWindow(url) {
  const env = process.env;
  const candidates = [
    config.browser,
    path.join(env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(env.ProgramFiles || '', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'),
    path.join(env['ProgramFiles(x86)'] || '', 'Google/Chrome/Application/chrome.exe'),
    path.join(env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
  ].filter((p) => p && fs.existsSync(p));
  if (candidates.length) {
    spawn(candidates[0], [`--app=${url}`, '--new-window'], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    console.log(`Άνοιξε στον browser: ${url}`);
  }
}

async function isMyNotes(port) {
  try {
    const res = await fetch(`http://${HOST}:${port}/api/ping`, { signal: AbortSignal.timeout(1500) });
    return (await res.json()).app === 'mynotes';
  } catch {
    return false;
  }
}

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('Λείπει ο φάκελος dist/. Τρέξε "npm install" και "npm run build".');
  process.exit(1);
}

const app = createApp({ dataDir, distDir });

function listen(port, attempt = 0) {
  app.server.once('error', async (err) => {
    if (err.code !== 'EADDRINUSE' || attempt > 10) throw err;
    app.server.removeAllListeners('listening');
    if (await isMyNotes(port)) {
      // τρέχει ήδη: ανοίγουμε απλώς νέο παράθυρο
      if (flag('open')) openWindow(`http://${HOST}:${port}/`);
      await app.close();
      process.exit(0);
    }
    listen(port + 1, attempt + 1);
  });
  app.server.listen(port, HOST, () => {
    const url = `http://${HOST}:${port}/`;
    console.log(`MyNotes: ${url}`);
    console.log(`Δεδομένα: ${dataDir}`);
    if (flag('open')) openWindow(url);
  });
}
listen(firstPort);

if (flag('auto-exit')) {
  // κλείνουμε όταν δεν υπάρχει ανοιχτό παράθυρο για πάνω από ένα λεπτό
  let empty = 0;
  setInterval(() => {
    empty = app.everConnected() && app.clientCount() === 0 ? empty + 1 : 0;
    if (empty >= 4) process.exit(0);
  }, 20000);
}
