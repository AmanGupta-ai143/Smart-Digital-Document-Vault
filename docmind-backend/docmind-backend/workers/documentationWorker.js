const Project = require("../models/Project");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const Documentation = require("../models/Documentation");
const queue = require("../services/jobQueue");
const { getAiClient } = require("../config/ai");
const { generators, DOC_TYPES } = require("../services/documentation/generators");
const { loadContext } = require("../services/documentation/context");
const docService = require("../services/documentation/docService");
const logActivity = require("../utils/logActivity");

const fatal = (userMessage) => Object.assign(new Error(userMessage), { userMessage, retryable: false });
const leaseLost = () => Object.assign(new Error("lease lost"), { code: "lease_lost" });

/** Writes the requested documents for a project from its latest analysis. */
async function processDocumentation(job) {
  const { projectId, ownerId } = job;
  const project = await Project.findOne({ _id: projectId, ownerId });
  const repository = await Repository.findOne({ projectId, ownerId });
  let analysis = repository?.latestAnalysisId ? await Analysis.findOne({ _id: repository.latestAnalysisId, projectId, ownerId }) : null;
  if (!analysis) {
    analysis = await Analysis.findOne({ projectId, ownerId }).sort({ createdAt: -1 });
  }
  if (!project || !repository || !analysis || analysis.insights?.failed) {
    throw fatal("Import and analyse code before generating documentation.");
  }

  const types = (job.options?.types?.length ? job.options.types : DOC_TYPES).filter((t) => DOC_TYPES.includes(t));
  const ctx = await loadContext({ project, repository, analysis });
  const ai = getAiClient();

  const generated = [];
  const failed = [];
  const tokens = { input: 0, output: 0 };
  let lastError = null;

  for (let n = 0; n < types.length; n++) {
    const type = types[n];
    if (await queue.isCancelRequested(job._id)) { await queue.markCancelled(job); return; }
    if (!(await queue.heartbeat(job))) throw leaseLost();

    // A retry after a crash does not pay for documents this job already wrote.
    const existing = await Documentation.findOne({ projectId, ownerId, type });
    if (existing?.generatedByJob && String(existing.generatedByJob) === String(job._id)) { generated.push(type); continue; }

    await queue.setProgress(job._id, `writing:${type}`, Math.round(5 + (n / types.length) * 90));
    try {
      const result = await generators[type](ctx, { ai });
      await docService.saveGenerated({ project, type, result, revision: repository.revision, analysisId: analysis._id, jobId: job._id });
      tokens.input += result.usage?.input || 0;
      tokens.output += result.usage?.output || 0;
      generated.push(type);
    } catch (err) {
      console.error(`[docs] ${type} failed for job ${job._id}:`, err.message);
      lastError = err;
      failed.push({ type, error: err.userMessage || "This document could not be generated." });
    }
  }

  if (!generated.length && lastError) throw lastError; // nothing worked: let the queue retry (if the error is temporary) or fail
  await docService.refreshDocumentationStatus(projectId, ownerId);
  await queue.complete(job, { generated, failed, tokens });
  console.log(`[docs] job ${job._id}: ${generated.length} written, ${failed.length} failed, tokens in/out ${tokens.input}/${tokens.output}`);
  if (generated.length) await logActivity(ownerId, "docs_generated", `Generated ${generated.length} document(s) for project "${project.name}".`, { projectId });
}

/** Runs a claimed documentation job and records the outcome. Never throws. */
async function runOne(job) {
  try {
    if (job.attempts > job.maxAttempts) throw fatal("This job kept failing and was stopped.");
    await processDocumentation(job);
  } catch (err) {
    if (err.code === "lease_lost") return;
    console.error(`[docs] job ${job._id} failed (attempt ${job.attempts}):`, err.message);
    try { await queue.fail(job, err); } catch (inner) { console.error("[docs] could not record failure:", inner.message); }
  }
}

module.exports = { processDocumentation, runOne };
