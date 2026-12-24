const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const CodeSymbol = require("../models/CodeSymbol");
const ArchitectureDiagram = require("../models/ArchitectureDiagram");
const { buildDiagrams } = require("../services/diagrams");

const router = express.Router({ mergeParams: true });

async function loadAnalysisContext(projectId, ownerId) {
  const scope = { projectId, ownerId };
  const repo = await Repository.findOne(scope);
  if (!repo?.latestAnalysisId) return null;
  const filter = { ...scope, analysisId: repo.latestAnalysisId };
  const [analysis, files, symbols] = await Promise.all([
    Analysis.findOne({ ...scope, _id: repo.latestAnalysisId }).lean(),
    CodeFile.find(filter).sort({ path: 1 }).lean(),
    CodeSymbol.find({ ...filter, type: { $in: ["route", "model"] } }).lean(),
  ]);
  return { analysis, files, symbols, analysisId: repo.latestAnalysisId };
}

/** GET /api/projects/:projectId/architecture — diagrams for the latest analysis. */
router.get("/", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const ctx = await loadAnalysisContext(req.project._id, req.user._id);
    if (!ctx) return res.json({ analysis: null, diagrams: null });
    const diagrams = buildDiagrams({ files: ctx.files, symbols: ctx.symbols });
    res.json({
      analysis: ctx.analysis && { revision: ctx.analysis.revision, completedAt: ctx.analysis.completedAt },
      diagrams,
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/architecture/generate — persist regenerated diagrams. */
router.post("/generate", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const ctx = await loadAnalysisContext(req.project._id, req.user._id);
    if (!ctx) return res.status(409).json({ message: "Import and analyze a repository first." });
    const diagrams = buildDiagrams({ files: ctx.files, symbols: ctx.symbols });
    const types = ["system", "frontend", "backend", "api", "database", "dependencies"];
    const saved = [];
    for (const diagramType of types) {
      const d = diagrams[diagramType];
      const v = diagrams.validation[diagramType];
      const doc = await ArchitectureDiagram.findOneAndUpdate(
        { projectId: req.project._id, ownerId: req.user._id, analysisId: ctx.analysisId, diagramType },
        {
          mermaidSource: d?.mermaid || "",
          sourceReferences: d?.sources || [],
          validationStatus: v?.validationStatus || "insufficient",
          validationErrors: v?.validationErrors || [],
          metadata: d ? { shown: d.shown, total: d.total, circularDependencies: d.circularDependencies || [] } : {},
        },
        { upsert: true, new: true }
      );
      saved.push(doc);
    }
    res.json({
      analysis: ctx.analysis && { revision: ctx.analysis.revision, completedAt: ctx.analysis.completedAt },
      diagrams,
      savedCount: saved.length,
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/projects/:projectId/architecture/:diagramId */
router.get("/:diagramId", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const diagram = await ArchitectureDiagram.findOne({
      _id: req.params.diagramId,
      projectId: req.project._id,
      ownerId: req.user._id,
    }).lean();
    if (!diagram) return res.status(404).json({ message: "Diagram not found." });
    res.json(diagram);
  } catch (err) {
    next(err);
  }
});

/** GET /api/projects/:projectId/architecture/:diagramId/export */
router.get("/:diagramId/export", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const diagram = await ArchitectureDiagram.findOne({
      _id: req.params.diagramId,
      projectId: req.project._id,
      ownerId: req.user._id,
    }).lean();
    if (!diagram) return res.status(404).json({ message: "Diagram not found." });
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${diagram.diagramType}.mmd"`);
    res.send(diagram.mermaidSource || "");
  } catch (err) {
    next(err);
  }
});

module.exports = router;
