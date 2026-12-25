import { parentPort, workerData } from 'node:worker_threads';
import { PackConfig } from './config.ts';
import { runSearchShard } from './search.ts';

interface ShardTask {
  pack: PackConfig;
  seed: number;
  iterations: number;
  lineageOffset: number;
}

const task = workerData as ShardTask;
const entries = runSearchShard(task.pack, task.seed, task.iterations, task.lineageOffset);
parentPort!.postMessage(entries);
