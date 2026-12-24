const express = require("express");
const { body, param, query, validationResult } = require("express-validator");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const { createLimiter } = require("../middleware/rateLimiter");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const AnalysisJob = require("../models/AnalysisJob");
const CodeSymbol = require("../models/CodeSymbol");
const Documentation = require("../models/Documentation");
const DocumentationVersion = require("../models/DocumentationVersion");
const queue = require("../services/jobQueue");
const docService = require("../services/documentation/docService");
const { DOC_TYPES, TITLES } = require("../services/documentation/generators");
const { buildOpenApi } = require("../services/documentation/openapi");
const { isAiConfigured } = require("../config/ai");
const logActivity = require("../utils/logActivity");
const { docPublic, versionPublic, jobPublic } = require("../utils/publicShapes");

const router = express.Router({ mergeParams: true });
router.use(requireAuth, loadOwnedProject);

const DAILY_LIMIT = () => Number(process.env.AI_DAILY_JOB_LIMIT) || 20;
const generateLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: Number(process.env.DOCS_RATE_LIMIT_MAX) || 10, message: "Too many generation requests. Please wait a few minutes." });

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: "Please check your request.", errors: errors.array() });
  next();
};
const typeParam = param("type").isIn(DOC_TYPES);

/** The latest completed analysis, or null. Documentation is only ever written from a finished analysis. */
async function currentAnalysis(project, ownerId) {
  const repo = await Repository.findOne({ projectId: project._id, ownerId });
  const analysis = repo?.latestAnalysisId ? await Analysis.findOne({ _id: repo.latestAnalysisId, projectId: project._id, ownerId }) : null;
  return { repo, analysis: analysis && analysis.insights && !analysis.insights.failed ? analysis : null };
}

/** GET /api/projects/:projectId/docs — what exists, what is outdated, and whether generation is possible. */
router.get("/", async (req, res, next) => {
  try {
    const ownerId = req.user._id;
    const { repo, analysis } = await currentAnalysis(req.project, ownerId);
    const [docs, job] = await Promise.all([
      Documentation.find({ projectId: req.project._id, ownerId }).lean(),
      AnalysisJob.findOne({ projectId: req.project._id, ownerId, type: "documentation" }).sort({ createdAt: -1 }),
    ]);
    const byType = Object.fromEntries(docs.map((d) => [d.type, d]));
    res.json({
      types: DOC_TYPES.map((type) => (byType[type] ? docPublic(byType[type], { outdated: !!repo && byType[type].sourceRevision !== repo.revision, withContent: false }) : { type, title: TITLES[type], contentStatus: null })),
      canGenerate: Boolean(analysis || repo?.latestAnalysisId || (await require("../models/CodeFile").exists({ projectId: req.project._id, ownerId: req.user._id }))),
      aiConfigured: isAiConfigured(),
      currentRevision: repo?.revision || null,
      job: jobPublic(job),
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/projects/:projectId/docs/openapi — OpenAPI 3 document built only from discovered routes. */
router.get("/openapi", async (req, res, next) => {
  try {
    const ownerId = req.user._id;
    const { analysis } = await currentAnalysis(req.project, ownerId);
    if (!analysis) return res.status(409).json({ message: "Import and analyse code first." });
    const rows = await CodeSymbol.find({ ownerId, projectId: req.project._id, analysisId: analysis._id, type: "route" }).lean();
    res.json(buildOpenApi(rows.map((s) => ({ key: s.name, file: s.file, line: s.line, ...s.details })), req.project));
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/docs/generate  { types?: [...] } — queues a background job. */
router.post("/generate", generateLimiter, [body("types").optional().isArray({ min: 1, max: DOC_TYPES.length }), body("types.*").optional().isIn(DOC_TYPES)], validate, async (req, res, next) => {
  try {
    const ownerId = req.user._id;
    if (req.project.status === "archived") return res.status(409).json({ message: "Restore this project before generating documentation." });
    if (!isAiConfigured()) return res.status(503).json({ message: "AI is not configured on this server." });
    let { analysis } = await currentAnalysis(req.project, ownerId);
    if (!analysis) {
      analysis = await Analysis.findOne({ projectId: req.project._id, ownerId }).sort({ createdAt: -1 }).lean();
    }
    const hasFiles = analysis || (await require("../models/CodeFile").exists({ projectId: req.project._id, ownerId }));
    if (!hasFiles) return res.status(409).json({ message: "Import and analyse code before generating documentation." });

    const startOfDay = new Date(); startOfDay.setUTCHours(0, 0, 0, 0);
    if ((await AnalysisJob.countDocuments({ ownerId, type: "documentation", createdAt: { $gte: startOfDay } })) >= DAILY_LIMIT()) {
      return res.status(429).json({ message: `You can start up to ${DAILY_LIMIT()} documentation runs per day.` });
    }

    const types = [...new Set(req.body.types || DOC_TYPES)];
    const job = await queue.enqueue({ ownerId, projectId: req.project._id, type: "documentation", options: { types }, revision: analysis.revision });
    res.status(202).json({ job: jobPublic(job) });
  } catch (err) {
    next(err);
  }
});

async function loadDoc(req, res) {
  const doc = await Documentation.findOne({ projectId: req.project._id, ownerId: req.user._id, type: req.params.type });
  if (!doc) res.status(404).json({ message: "This document has not been generated yet." });
  return doc;
}
const isOutdated = async (req, doc) => {
  const repo = await Repository.findOne({ projectId: req.project._id, ownerId: req.user._id });
  return !!repo && doc.sourceRevision !== repo.revision;
};

router.get("/:type", typeParam, validate, async (req, res, next) => {
  try {
    const doc = await loadDoc(req, res);
    if (doc) res.json({ document: docPublic(doc, { outdated: await isOutdated(req, doc) }) });
  } catch (err) {
    next(err);
  }
});

/** PUT /api/projects/:projectId/docs/:type  { content } — a person's edit. Marks the document as user-edited. */
router.put("/:type", typeParam, body("content").isString().isLength({ min: 1, max: 300000 }), validate, async (req, res, next) => {
  try {
    const doc = await loadDoc(req, res);
    if (!doc) return;
    await docService.editContent(doc, req.body.content);
    await logActivity(req.user._id, "docs_edited", `Edited "${doc.title}" in project "${req.project.name}".`, { projectId: req.project._id });
    res.json({ document: docPublic(doc, { outdated: await isOutdated(req, doc) }) });
  } catch (err) {
    next(err);
  }
});

router.post("/:type/verify", typeParam, validate, async (req, res, next) => {
  try {
    const doc = await loadDoc(req, res);
    if (!doc) return;
    await docService.verify(doc);
    await logActivity(req.user._id, "docs_verified", `Marked "${doc.title}" as verified in project "${req.project.name}".`, { projectId: req.project._id });
    res.json({ document: docPublic(doc, { outdated: await isOutdated(req, doc) }) });
  } catch (err) {
    next(err);
  }
});

router.post("/:type/proposal/accept", typeParam, validate, async (req, res, next) => {
  try {
    const doc = await loadDoc(req, res);
    if (!doc) return;
    if (!doc.proposal?.content) return res.status(409).json({ message: "There is no new draft to accept." });
    await docService.acceptProposal(doc);
    res.json({ document: docPublic(doc, { outdated: await isOutdated(req, doc) }) });
  } catch (err) {
    next(err);
  }
});

router.delete("/:type/proposal", typeParam, validate, async (req, res, next) => {
  try {
    const doc = await loadDoc(req, res);
    if (!doc) return;
    await docService.discardProposal(doc);
    res.json({ document: docPublic(doc, { outdated: await isOutdated(req, doc) }) });
  } catch (err) {
    next(err);
  }
});

router.get("/:type/versions", typeParam, query("limit").optional().isInt({ min: 1, max: 100 }), validate, async (req, res, next) => {
  try {
    const doc = await loadDoc(req, res);
    if (!doc) return;
    const rows = await DocumentationVersion.find({ documentationId: doc._id, ownerId: req.user._id, projectId: req.project._id }).sort({ version: -1 }).limit(Number(req.query.limit) || 50).lean();
    res.json({ versions: rows.map((v) => versionPublic(v)) });
  } catch (err) {
    next(err);
  }
});

router.get("/:type/versions/:version", typeParam, param("version").isInt({ min: 1 }), validate, async (req, res, next) => {
  try {
    const doc = await loadDoc(req, res);
    if (!doc) return;
    const v = await DocumentationVersion.findOne({ documentationId: doc._id, ownerId: req.user._id, projectId: req.project._id, version: Number(req.params.version) });
    if (!v) return res.status(404).json({ message: "Version not found." });
    res.json({ version: versionPublic(v, { withContent: true }) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
