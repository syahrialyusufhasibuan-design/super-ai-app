// Workflow Temporal untuk permintaan chat SuperAI Studio.
// Impor hanya @temporalio/workflow; semua efek samping ada di activities.mjs.
import { proxyActivities } from '@temporalio/workflow';

const { samarkanTeks, ringkasLampiran, kirimKePenyedia } = proxyActivities({
  startToCloseTimeout: '2 minutes',
  retry: { initialInterval: '1 second', backoffCoefficient: 2, maximumAttempts: 5 },
});

/** input: { prompt: string, attachments?: { nama: string, teks: string }[], system?: string } */
export async function permintaanChat(input) {
  // 1. Samarkan data sensitif di prompt sebelum diproses lebih lanjut.
  const promptAman = await samarkanTeks({ teks: input.prompt });

  // 2. Samarkan dan ringkas tiap lampiran teks yang panjang.
  const lampiranAman = [];
  for (const lampiran of input.attachments ?? []) {
    const teksAman = await samarkanTeks({ teks: lampiran.teks });
    lampiranAman.push({ nama: lampiran.nama, teks: await ringkasLampiran({ teks: teksAman }) });
  }

  // 3. Kirim ke penyedia AI. Kegagalan di sini diulang sesuai kebijakan retry.
  return await kirimKePenyedia({ prompt: promptAman, lampiran: lampiranAman, system: input.system ?? '' });
}
