const crypto = require("crypto");
const Project = require("../models/Project");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const queue = require("../services/jobQueue");
const storage = require("../services/archiveStorage");
const { scanArchive } = require("../services/archiveScanner");
const { summarise } = require("../services/inventorySummary");
const { refreshAnalysisStatus } = require("../services/projectService");
const L = require("../config/limits");

const BATCH = 500;
const fatal = (userMessage) => Object.assign(new Error(userMessage), { userMessage, retryable: false });
const leaseLost = () => Object.assign(new Error("lease lost"), { code: "lease_lost" });

async function finishCancelled(job) {
  await queue.markCancelled(job);
  await refreshAnalysisStatus(job.projectId, job.ownerId);
}

/** Runs one import job: fetch the archive, scan it safely, store the inventory, update the project. */
async function processImport(job) {
  const { projectId, ownerId } = job;
  const [repo, project] = await Promise.all([
    Repository.findOne({ _id: job.repositoryId, projectId, ownerId }),
    Project.findOne({ _id: projectId, ownerId }),
  ]);
  if (!repo || !project) throw fatal("This project or its repository no longer exists.");

  await Project.updateOne({ _id: projectId, ownerId }, { $set: { analysisStatus: "running" } });
  await queue.setProgress(job._id, "fetching", 5);

  const buffer = await storage.get(repo.archive.storageKey, { maxBytes: L.MAX_ZIP_BYTES + 4096 });
  if (crypto.createHash("sha256").update(buffer).digest("hex") !== repo.archive.sha256) {
    throw fatal("The stored archive failed its integrity check. Please upload it again.");
  }

  await queue.setProgress(job._id, "scanning", 15);
  let scan;
  try {
    scan = await scanArchive(buffer, {
      onProgress: (fraction) => { queue.setProgress(job._id, "scanning", Math.round(15 + fraction * 60)).catch(() => {}); },
      shouldCancel: async () => {
        if (!(await queue.heartbeat(job))) throw leaseLost();
        return queue.isCancelRequested(job._id);
      },
    });
  } catch (err) {
    if (err.code === "cancelled") return finishCancelled(job);
    throw err;
  }

  if (await queue.isCancelRequested(job._id)) return finishCancelled(job);
  if (!(await Project.findOne({ _id: projectId, ownerId }))) throw fatal("This project was deleted during the import.");

  await queue.setProgress(job._id, "saving", 80);
  const summary = summarise(scan);
  const analysis = await Analysis.create({ ownerId, projectId, repositoryId: repo._id, jobId: job._id, revision: repo.revision, status: "running", ...summary });

  try {
    for (let i = 0; i < scan.files.length; i += BATCH) {
      const rows = scan.files.slice(i, i + BATCH).map((f) => ({ ...f, ownerId, projectId, analysisId: analysis._id }));
      await CodeFile.insertMany(rows);
      if (!(await queue.heartbeat(job))) throw leaseLost();
    }
    await Analysis.updateOne({ _id: analysis._id }, { $set: { status: "completed", completedAt: new Date() } });
  } catch (err) {
    await CodeFile.deleteMany({ analysisId: analysis._id });
    await Analysis.deleteOne({ _id: analysis._id });
    throw err;
  }

  // The new inventory is complete, so the previous one can go.
  await CodeFile.deleteMany({ projectId, ownerId, analysisId: { $ne: analysis._id } });
  await Analysis.deleteMany({ projectId, ownerId, _id: { $ne: analysis._id } });

  const now = new Date();
  const sourceLangs = new Set(scan.files.filter((f) => f.kind === "source" && f.language).map((f) => f.language));
  await Repository.updateOne({ _id: repo._id }, { $set: { latestAnalysisId: analysis._id, lastImportedAt: now } });
  await Project.updateOne(
    { _id: projectId, ownerId },
    { $set: { analysisStatus: "completed", lastAnalysedAt: now, lastCodeChangeAt: now, "techStack.languages": summary.languages.filter((l) => sourceLangs.has(l.name)).map((l) => l.name) } }
  );
  await queue.complete(job, { analysisId: analysis._id, totalFiles: summary.totalFiles });
}

/** Runs a claimed job and records the outcome. Never throws. */
async function runOne(job) {
  try {
    if (job.attempts > job.maxAttempts) throw fatal("This import kept failing and was stopped.");
    await processImport(job);
  } catch (err) {
    if (err.code === "lease_lost") return; // another worker owns the job now
    console.error(`[worker] job ${job._id} failed (attempt ${job.attempts}):`, err.message);
    try {
      const outcome = await queue.fail(job, err);
      if (outcome === "failed") await Project.updateOne({ _id: job.projectId, ownerId: job.ownerId }, { $set: { analysisStatus: "failed" } });
    } catch (inner) {
      console.error("[worker] could not record failure:", inner.message);
    }
  }
}

module.exports = { processImport, runOne };
