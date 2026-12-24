/**
 * Background worker process:  npm run worker
 * Run it as a separate service (for example a Render "Background Worker") with the same environment
 * variables as the API. It claims jobs from MongoDB one at a time and keeps running until stopped.
 */
require("dotenv").config();
const os = require("os");
const mongoose = require("mongoose");
const queue = require("../services/jobQueue");
const { runOne: runImport } = require("./repositoryWorker");
const { runOne: runDocumentation } = require("./documentationWorker");
const { JOB } = require("../config/limits");

const workerId = `${os.hostname()}-${process.pid}`;
let stopping = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  mongoose.set("strictQuery", true);
  await mongoose.connect(process.env.MONGODB_URI);
  console.log(`[worker] ${workerId} started`);

  while (!stopping) {
    let job = null;
    try {
      job = await queue.claimNext(workerId);
    } catch (err) {
      console.error("[worker] could not claim a job:", err.message);
    }
    if (!job) { await sleep(JOB.POLL_MS); continue; }
    console.log(`[worker] running ${job.type} job ${job._id} (attempt ${job.attempts})`);
    await (job.type === "documentation" ? runDocumentation(job) : runImport(job));
  }

  await mongoose.disconnect();
  console.log("[worker] stopped");
}

// Finish the job in progress, then exit.
["SIGINT", "SIGTERM"].forEach((sig) => process.on(sig, () => { stopping = true; }));

main().catch((err) => { console.error("[worker] fatal:", err.message); process.exit(1); });
