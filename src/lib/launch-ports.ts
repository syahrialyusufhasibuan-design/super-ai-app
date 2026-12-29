import net from 'node:net';
import { request } from 'node:http';

const FIRST_PORT = 3000;
const LAST_PORT = 3010;
const APP_MARKER = 'SuperAI Studio';
const READY_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 750;

export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

export async function appAlreadyRunning(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = request({
      hostname: '127.0.0.1',
      port,
      path: '/',
      method: 'GET',
      timeout: 5000,
    });
    let body = '';
    req.on('response', (res) => {
      if (res.statusCode !== 200) return resolve(false);
      let chunked = '';
      res.on('data', (chunk) => (chunked += chunk));
      res.on('end', () => resolve(chunked.includes(APP_MARKER)));
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

export async function findExistingApp(): Promise<number | null> {
  for (let port = FIRST_PORT; port <= LAST_PORT; port++) {
    if (await appAlreadyRunning(port)) return port;
  }
  return null;
}

export async function findFreePort(): Promise<number> {
  for (let port = FIRST_PORT; port <= LAST_PORT; port++) {
    if (await portFree(port)) return port;
  }
  throw new Error(`Port ${FIRST_PORT}–${LAST_PORT} sedang dipakai. Tutup server lain lalu coba lagi.`);
}

export async function waitForReady(port: number, isReady: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await isReady()) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error('Server belum siap setelah 2 menit. Periksa jendela server yang terbuka.');
}
