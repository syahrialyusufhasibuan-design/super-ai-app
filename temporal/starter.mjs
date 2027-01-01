// Starter: memulai workflow permintaanChat.
// PERINGATAN: aktivitas asli berjalan sungguhan, termasuk panggilan AI ke penyedia di aplikasi.
import { Client, Connection } from '@temporalio/client';
import { loadClientConnectConfig } from '@temporalio/envconfig';
import { redactPrivacy } from '../src/lib/privacy-guard.ts';

const taskQueue = 'superai-chat';
const prompt = process.argv.slice(2).join(' ').trim() || 'Tulis satu kalimat sambutan ramah untuk pengguna baru.';

async function run() {
  const { connectionOptions, namespace } = loadClientConnectConfig();
  const connection = await Connection.connect(connectionOptions);
  const client = new Client({ connection, namespace });

  // Temporal menyimpan input workflow di riwayat, jadi rahasia disamarkan dulu di sini.
  const input = {
    prompt: redactPrivacy(prompt).text,
    attachments: [],
    system: '',
  };

  const workflowId = `chat-${Date.now()}`;
  const handle = await client.workflow.start('permintaanChat', {
    taskQueue,
    workflowId,
    args: [input],
  });
  console.log(`Workflow dimulai: ${handle.workflowId}. Pastikan worker berjalan agar selesai.`);
  const hasil = await handle.result();
  console.log('Hasil workflow:', hasil);
  await connection.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
