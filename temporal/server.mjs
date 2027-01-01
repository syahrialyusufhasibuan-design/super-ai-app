// Server Temporal lokal untuk pengembangan: port 7233, Web UI di http://localhost:8233.
// Riwayat hanya di memori. Jangan dipakai di produksi.
import { TestWorkflowEnvironment } from '@temporalio/testing';

const env = await TestWorkflowEnvironment.createLocal({
  server: {
    port: 7233,
    ui: true,
    executable: { type: 'cached-download', version: 'v1.10.1' },
    startupTimeout: '1 minute',
  },
});

console.log('Temporal Web UI: http://localhost:8233');
console.log('Server Temporal lokal aktif di localhost:7233 (riwayat di memori, hanya untuk pengembangan).');

const keepAlive = setInterval(() => {}, 60000);

async function stop() {
  clearInterval(keepAlive);
  await env.teardown();
  process.exit();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
