const crypto = require("crypto");
const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const { createLimiter } = require("../middleware/rateLimiter");
const { zipUpload } = require("../middleware/zipUpload");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const AnalysisJob = require("../models/AnalysisJob");
const Project = require("../models/Project");
const queue = require("../services/jobQueue");
const storage = require("../services/archiveStorage");
const projectService = require("../services/projectService");
const logActivity = require("../utils/logActivity");
const { repositoryPublic, jobPublic, analysisPublic } = require("../utils/publicShapes");

const router = express.Router({ mergeParams: true });
router.use(requireAuth, loadOwnedProject);

const importLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: Number(process.env.IMPORT_RATE_LIMIT_MAX) || 10, message: "Too many imports. Please wait a few minutes." });

// Every ZIP file starts with the local-file-header signature "PK\x03\x04". Archives that start with the
// end-of-directory signature "PK\x05\x06" are empty. Anything else is not a ZIP, whatever its name says.
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** GET /api/projects/:projectId/repository — repository, latest analysis summary and latest job. */
router.get("/", async (req, res, next) => {
  try {
    const { _id: projectId } = req.project;
    const ownerId = req.user._id;
    const [repository, job] = await Promise.all([
      Repository.findOne({ projectId, ownerId }),
      AnalysisJob.findOne({ projectId, ownerId, type: "import" }).sort({ createdAt: -1 }),
    ]);
    const analysis = repository?.latestAnalysisId ? await Analysis.findOne({ _id: repository.latestAnalysisId, projectId, ownerId }) : null;
    res.json({ repository: repositoryPublic(repository), analysis: analysisPublic(analysis), job: jobPublic(job) });
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/repository/zip — multipart field "archive". Responds 202; a worker does the rest. */
router.post("/zip", importLimiter, zipUpload, async (req, res, next) => {
  let uploadedKey = null;
  try {
    const project = req.project;
    const ownerId = req.user._id;
    if (project.status === "archived") return res.status(409).json({ message: "Restore this project before importing code into it." });
    if (!req.file) return res.status(400).json({ message: "Choose a .zip file to import." });
    if (req.file.buffer.length < 22 || !req.file.buffer.subarray(0, 4).equals(ZIP_MAGIC)) {
      return res.status(400).json({ message: "That file is not a valid ZIP archive." });
    }
    if (await projectService.hasActiveJob(project._id, ownerId)) {
      return res.status(409).json({ message: "An import is already in progress for this project." });
    }

    const sha256 = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
    const existing = await Repository.findOne({ projectId: project._id, ownerId });
    const previousKey = existing?.archive?.storageKey;
    const key = `docmind-ai/${ownerId}/projects/${project._id}/${sha256.slice(0, 16)}.zip`;

    await storage.put(req.file.buffer, key);
    if (previousKey !== key) uploadedKey = key;

    const repository = await Repository.findOneAndUpdate(
      { projectId: project._id, ownerId },
      {
        $set: {
          provider: "zip",
          revision: sha256,
          archive: { fileName: String(req.file.originalname).slice(0, 255), sizeBytes: req.file.buffer.length, sha256, storageKey: key },
        },
      },
      { upsert: true, new: true }
    );

    const job = await queue.enqueue({ ownerId, projectId: project._id, repositoryId: repository._id, revision: sha256 });
    uploadedKey = null; // committed: the repository record now points at this archive
    await Project.updateOne({ _id: project._id, ownerId }, { $set: { analysisStatus: "queued" } });

    if (previousKey && previousKey !== key) {
      storage.remove(previousKey).catch((e) => console.error("[storage] old archive removal failed:", e.message));
    }

    await logActivity(ownerId, "repository_uploaded", `Uploaded a ZIP to project "${project.name}".`, { projectId: project._id });
    res.status(202).json({ repository: repositoryPublic(repository), job: jobPublic(job) });
  } catch (err) {
    if (uploadedKey) storage.remove(uploadedKey).catch(() => {});
    next(err);
  }
});

/** DELETE /api/projects/:projectId/repository — removes imported code data but keeps the project. */
router.delete("/", async (req, res, next) => {
  try {
    const ownerId = req.user._id;
    if (await projectService.hasActiveJob(req.project._id, ownerId)) {
      return res.status(409).json({ message: "An import is in progress. Cancel it first." });
    }
    await projectService.deleteRepositoryData(req.project);
    await Project.updateOne(
      { _id: req.project._id, ownerId },
      { $set: { analysisStatus: "not_analysed", "techStack.languages": [], "techStack.frameworks": [] }, $unset: { lastAnalysedAt: "" } }
    );
    await logActivity(ownerId, "repository_removed", `Removed imported code from project "${req.project.name}".`, { projectId: req.project._id });
    res.json({ message: "Imported code removed." });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
