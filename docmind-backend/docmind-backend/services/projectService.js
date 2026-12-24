const Project = require("../models/Project");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const AnalysisJob = require("../models/AnalysisJob");
const CodeSymbol = require("../models/CodeSymbol");
const Dependency = require("../models/Dependency");
const storage = require("./archiveStorage");
const { deleteDocumentation } = require("./documentation/docService");

const hasActiveJob = async (projectId, ownerId) => !!(await AnalysisJob.findOne({ projectId, ownerId, active: true }));

/** Removes everything imported for a project (inventory, analyses, jobs, stored archive). */
async function deleteRepositoryData({ _id: projectId, ownerId }) {
  const repo = await Repository.findOne({ projectId, ownerId });
  await Promise.all([
    CodeFile.deleteMany({ projectId, ownerId }),
    CodeSymbol.deleteMany({ projectId, ownerId }),
    Dependency.deleteMany({ projectId, ownerId }),
    Analysis.deleteMany({ projectId, ownerId }),
    AnalysisJob.deleteMany({ projectId, ownerId }),
    Repository.deleteMany({ projectId, ownerId }),
  ]);
  if (repo?.archive?.storageKey) {
    try { await storage.remove(repo.archive.storageKey); } catch (err) { console.error("[storage] archive removal failed:", err.message); }
  }
}

/** Recomputes a project's analysis status from what is actually stored. */
async function refreshAnalysisStatus(projectId, ownerId) {
  const done = await Analysis.findOne({ projectId, ownerId, status: "completed" });
  await Project.updateOne({ _id: projectId, ownerId }, { $set: { analysisStatus: done ? "completed" : "not_analysed" } });
}

/** Used when an account is deleted: stop running imports, then delete every project and its data. */
async function deleteAllProjectsOfUser(ownerId) {
  await AnalysisJob.updateMany({ ownerId, active: true }, { $set: { cancelRequested: true } });
  const projects = await Project.find({ ownerId }).lean();
  for (const p of projects) { await deleteRepositoryData({ _id: p._id, ownerId }); await deleteDocumentation(p._id, ownerId); }
  await Project.deleteMany({ ownerId });
}

module.exports = { deleteDocumentation, hasActiveJob, deleteRepositoryData, refreshAnalysisStatus, deleteAllProjectsOfUser };
