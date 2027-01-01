// Worker Temporal untuk workflow permintaanChat di task queue superai-chat.
import { fileURLToPath } from 'node:url';
import { NativeConnection, Worker } from '@temporalio/worker';
import { loadClientConnectConfig } from '@temporalio/envconfig';
import * as activities from './activities.mjs';

const taskQueue = 'superai-chat';
const workflowsPath = fileURLToPath(new URL('./workflows.mjs', import.meta.url));

async function run() {
  const { connectionOptions, namespace } = loadClientConnectConfig();
  const connection = await NativeConnection.connect(connectionOptions);
  const worker = await Worker.create({
    connection,
    namespace,
    taskQueue,
    workflowsPath,
    activities,
  });
  console.log(`Worker aktif di task queue "${taskQueue}".`);
  await worker.run();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
