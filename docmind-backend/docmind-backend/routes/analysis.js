const express = require("express");
const { query, validationResult } = require("express-validator");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const Repository = require("../models/Repository");
const CodeFile = require("../models/CodeFile");
const AnalysisJob = require("../models/AnalysisJob");
const queue = require("../services/jobQueue");
const projectService = require("../services/projectService");
const { jobPublic, filePublic } = require("../utils/publicShapes");

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

const OBJECT_ID = /^[a-f\d]{24}$/i;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** GET /api/projects/:projectId/files?language=&kind=&q=&page=&limit= — the latest file inventory. */
router.get(
  "/files",
  loadOwnedProject,
  [
    query("page").optional().isInt({ min: 1 }),
    query("limit").optional().isInt({ min: 1, max: 200 }),
    query("language").optional().isString().isLength({ max: 40 }),
    query("kind").optional().isIn(["source", "config", "docs", "data", "asset", "other"]),
    query("q").optional().isString().isLength({ max: 100 }),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: "Please check the filters.", errors: errors.array() });

      const { _id: projectId } = req.project;
      const ownerId = req.user._id;
      const repo = await Repository.findOne({ projectId, ownerId });
      if (!repo?.latestAnalysisId) return res.json({ files: [], total: 0, page: 1, limit: 50 });

      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 50;
      const filter = { ownerId, projectId, analysisId: repo.latestAnalysisId };
      if (req.query.language) filter.language = req.query.language;
      if (req.query.kind) filter.kind = req.query.kind;
      if (req.query.q) filter.path = { $regex: escapeRegex(req.query.q), $options: "i" };

      const [files, total] = await Promise.all([
        CodeFile.find(filter).sort({ path: 1 }).skip((page - 1) * limit).limit(limit).lean(),
        CodeFile.countDocuments(filter),
      ]);
      res.json({ files: files.map(filePublic), total, page, limit });
    } catch (err) {
      next(err);
    }
  }
);

/** GET /api/projects/:projectId/jobs/:jobId — used to poll import progress. */
router.get("/jobs/:jobId", loadOwnedProject, async (req, res, next) => {
  try {
    if (!OBJECT_ID.test(req.params.jobId)) return res.status(404).json({ message: "Job not found." });
    const job = await AnalysisJob.findOne({ _id: req.params.jobId, projectId: req.project._id, ownerId: req.user._id });
    if (!job) return res.status(404).json({ message: "Job not found." });
    res.json({ job: jobPublic(job) });
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/jobs/:jobId/cancel */
router.post("/jobs/:jobId/cancel", loadOwnedProject, async (req, res, next) => {
  try {
    if (!OBJECT_ID.test(req.params.jobId)) return res.status(404).json({ message: "Job not found." });
    const job = await AnalysisJob.findOne({ _id: req.params.jobId, projectId: req.project._id, ownerId: req.user._id });
    if (!job) return res.status(404).json({ message: "Job not found." });

    const outcome = await queue.requestCancel(job);
    if (outcome === "cancelled") await projectService.refreshAnalysisStatus(req.project._id, req.user._id);
    const fresh = await AnalysisJob.findOne({ _id: job._id });
    res.json({ job: jobPublic(fresh), outcome });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
