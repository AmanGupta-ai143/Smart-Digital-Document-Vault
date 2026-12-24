const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const CodeSymbol = require("../models/CodeSymbol");
const { buildDiagrams } = require("../services/diagrams");

const router = express.Router({ mergeParams: true });

/** GET /api/projects/:projectId/architecture — diagrams for the latest analysis. */
router.get("/", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const scope = { projectId: req.project._id, ownerId: req.user._id };
    const repo = await Repository.findOne(scope);
    if (!repo?.latestAnalysisId) return res.json({ analysis: null, diagrams: null });
    const filter = { ...scope, analysisId: repo.latestAnalysisId };
    const [analysis, files, symbols] = await Promise.all([
      Analysis.findOne({ ...scope, _id: repo.latestAnalysisId }).lean(),
      CodeFile.find(filter).sort({ path: 1 }).lean(),
      CodeSymbol.find({ ...filter, type: { $in: ["route", "model"] } }).lean(),
    ]);
    res.json({
      analysis: analysis && { revision: analysis.revision, completedAt: analysis.completedAt },
      diagrams: buildDiagrams({ files, symbols }),
    });
  } catch (err) {
    next(err);
  }
});
module.exports = router;
