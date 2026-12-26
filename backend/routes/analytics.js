const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const Project = require("../models/Project");
const CodeFile = require("../models/CodeFile");
const CodeSymbol = require("../models/CodeSymbol");
const Documentation = require("../models/Documentation");
const DocumentationSuggestion = require("../models/DocumentationSuggestion");
const AnalysisJob = require("../models/AnalysisJob");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const { calculateCompletenessScore, buildHealthReport } = require("../services/analytics");

const router = express.Router({ mergeParams: true });

/** GET /api/analytics/overview */
router.get("/overview", requireAuth, async (req, res, next) => {
  try {
    const ownerId = req.user._id;
    const [totalProjects, totalFiles, totalSymbols, totalDocs, failedJobs, pendingSuggestions] = await Promise.all([
      Project.countDocuments({ ownerId }),
      CodeFile.countDocuments({ ownerId }),
      CodeSymbol.countDocuments({ ownerId }),
      Documentation.countDocuments({ ownerId }),
      AnalysisJob.countDocuments({ ownerId, status: "failed" }),
      DocumentationSuggestion.countDocuments({ ownerId, reviewStatus: "pending" }),
    ]);
    res.json({
      totalProjects,
      totalFiles,
      totalSymbols,
      totalDocs,
      failedJobs,
      pendingSuggestions,
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/projects/:projectId/analytics */
router.get("/project", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const scope = { projectId: req.project._id, ownerId: req.user._id };
    const [files, symbols, docs, suggestions] = await Promise.all([
      CodeFile.countDocuments(scope),
      CodeSymbol.countDocuments(scope),
      Documentation.find(scope).select("type content sourceRevision").lean(),
      DocumentationSuggestion.find(scope).select("reviewStatus sectionType").lean(),
    ]);
    const completeness = calculateCompletenessScore(docs);
    res.json({ files, symbols, docsCount: docs.length, pendingSuggestions: suggestions.filter((s) => s.reviewStatus === "pending").length, completeness });
  } catch (err) {
    next(err);
  }
});

/** GET /api/projects/:projectId/documentation/health */
router.get("/health", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const scope = { projectId: req.project._id, ownerId: req.user._id };
    const [repo, docs, suggestions] = await Promise.all([
      Repository.findOne(scope).lean(),
      Documentation.find(scope).select("type content sourceRevision").lean(),
      DocumentationSuggestion.find(scope).select("reviewStatus sectionType").lean(),
    ]);
    const analysis = repo?.latestAnalysisId ? await Analysis.findById(repo.latestAnalysisId).select("revision").lean() : null;
    res.json(buildHealthReport({ docs, suggestions, latestRevision: analysis?.revision || null }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
