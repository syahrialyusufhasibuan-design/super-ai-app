// Uji terisolasi workflow permintaanChat di server Temporal lokal.
// Memakai aktivitas pengganti (stand-in) bernama asli, tanpa layanan nyata.
// Jalankan: node temporal/check.mjs (atau npm run temporal:test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Worker } from '@temporalio/worker';
import { TestWorkflowEnvironment } from '@temporalio/testing';

const taskQueue = 'superai-chat-uji';
const workflowsPath = fileURLToPath(new URL('./workflows.mjs', import.meta.url));

test('permintaanChat mengulang kirimKePenyedia yang gagal sekali lalu selesai', async () => {
  const env = await TestWorkflowEnvironment.createLocal({
    server: {
      executable: { type: 'cached-download', version: 'v1.10.1' },
      startupTimeout: '1 minute',
    },
  });

  let percobaan = 0;
  const activities = {
    async samarkanTeks({ teks }) {
      return `[aman] ${teks}`;
    },
    async ringkasLampiran({ teks }) {
      return `[ringkas] ${teks}`;
    },
    async kirimKePenyedia({ prompt, lampiran }) {
      percobaan += 1;
      // Gagal pada percobaan pertama, berhasil pada percobaan kedua.
      if (percobaan === 1) throw new Error('Penyedia AI sementara gagal.');
      return { jawaban: `Jawaban uji untuk: ${prompt}`, lampiran: lampiran.map((l) => l.teks) };
    },
  };

  try {
    const worker = await Worker.create({
      connection: env.nativeConnection,
      taskQueue,
      workflowsPath,
      activities,
    });
    const hasil = await worker.runUntil(
      env.client.workflow.execute('permintaanChat', {
        taskQueue,
        workflowId: 'chat-uji-retry',
        args: [
          {
            prompt: 'Halo dari uji retry',
            attachments: [{ nama: 'catatan.txt', teks: 'isi lampiran uji' }],
            system: '',
          },
        ],
      }),
    );
    assert.equal(percobaan, 2, 'kirimKePenyedia harus dipanggil tepat dua kali');
    assert.match(hasil.jawaban, /Jawaban uji untuk: \[aman\] Halo dari uji retry/);
    assert.deepEqual(hasil.lampiran, ['[ringkas] [aman] isi lampiran uji']);
  } finally {
    await env.teardown();
  }
});
