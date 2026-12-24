const AnalysisJob = require("../models/AnalysisJob");
const { JOB } = require("../config/limits");

/**
 * A small job queue stored in MongoDB. It gives retries with back-off, progress, cancellation and
 * crash recovery without extra infrastructure: a worker holds a time-limited lease on the job it
 * runs and keeps renewing it; if the worker dies the lease expires and another worker takes over.
 */
const httpError = (status, message) => Object.assign(new Error(message), { status });

async function enqueue({ ownerId, projectId, repositoryId, revision, type = "import", options }) {
  try {
    return await AnalysisJob.create({ ownerId, projectId, repositoryId, revision, type, options, maxAttempts: JOB.MAX_ATTEMPTS });
  } catch (err) {
    // The partial unique index (one active job per project) fired: another import is already running.
    if (err.code === 11000) throw httpError(409, "Another job is already running for this project.");
    throw err;
  }
}

/** Atomically takes the oldest runnable job: a queued one that is due, or a running one whose lease expired. */
function claimNext(workerId, now = new Date()) {
  return AnalysisJob.findOneAndUpdate(
    { $or: [{ status: "queued", runAfter: { $lte: now } }, { status: "running", lockedUntil: { $lt: now } }] },
    { $set: { status: "running", lockedBy: workerId, lockedUntil: new Date(now.getTime() + JOB.LEASE_MS), startedAt: now }, $inc: { attempts: 1 } },
    { sort: { createdAt: 1 }, new: true }
  );
}

/** Renews the lease. Returns false if this worker no longer owns the job. */
async function heartbeat(job, now = new Date()) {
  const res = await AnalysisJob.updateOne(
    { _id: job._id, status: "running", lockedBy: job.lockedBy },
    { $set: { lockedUntil: new Date(now.getTime() + JOB.LEASE_MS) } }
  );
  return (res.matchedCount ?? res.n ?? 0) > 0;
}

function setProgress(jobId, stage, percent) {
  return AnalysisJob.updateOne({ _id: jobId, status: "running" }, { $set: { "progress.stage": stage, "progress.percent": percent } });
}

async function isCancelRequested(jobId) {
  const job = await AnalysisJob.findOne({ _id: jobId });
  return !job || job.cancelRequested === true || job.status === "cancelled";
}

function complete(job, result) {
  return AnalysisJob.updateOne(
    { _id: job._id, lockedBy: job.lockedBy },
    { $set: { status: "completed", active: false, finishedAt: new Date(), error: null, result, "progress.stage": "done", "progress.percent": 100 } }
  );
}

const backoffMs = (attempts) => JOB.RETRY_BASE_MS * 4 ** Math.max(0, attempts - 1);

/** Records a failure. Returns "retry" if the job was put back in the queue, otherwise "failed". */
async function fail(job, err, now = new Date()) {
  const message = err.userMessage || "The import failed. Please try again.";
  const canRetry = err.retryable !== false && job.attempts < job.maxAttempts;
  if (canRetry) {
    await AnalysisJob.updateOne(
      { _id: job._id, lockedBy: job.lockedBy },
      { $set: { status: "queued", runAfter: new Date(now.getTime() + backoffMs(job.attempts)), lockedBy: null, lockedUntil: null, error: message, "progress.stage": "queued", "progress.percent": 0 } }
    );
    return "retry";
  }
  await AnalysisJob.updateOne(
    { _id: job._id },
    { $set: { status: "failed", active: false, finishedAt: now, error: message, lockedBy: null, lockedUntil: null } }
  );
  return "failed";
}

function markCancelled(job) {
  return AnalysisJob.updateOne(
    { _id: job._id },
    { $set: { status: "cancelled", active: false, finishedAt: new Date(), lockedBy: null, lockedUntil: null, "progress.stage": "cancelled" } }
  );
}

/** A queued job is cancelled at once; a running one is flagged and the worker stops at its next checkpoint. */
async function requestCancel(job) {
  if (job.status === "queued") {
    await markCancelled(job);
    return "cancelled";
  }
  if (job.status === "running") {
    await AnalysisJob.updateOne({ _id: job._id }, { $set: { cancelRequested: true } });
    return "cancelling";
  }
  return "finished";
}

module.exports = { enqueue, claimNext, heartbeat, setProgress, isCancelRequested, complete, fail, markCancelled, requestCancel, backoffMs };
