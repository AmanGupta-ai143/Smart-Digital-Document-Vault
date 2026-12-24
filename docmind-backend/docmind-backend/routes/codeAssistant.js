const express = require("express");
const { body, validationResult } = require("express-validator");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const { createLimiter } = require("../middleware/rateLimiter");
const { getAiClient, isAiConfigured } = require("../config/ai");
const Repository = require("../models/Repository");
const CodeFile = require("../models/CodeFile");
const CodeSymbol = require("../models/CodeSymbol");
const { answer } = require("../services/codeAssistant");

const router = express.Router({ mergeParams: true });
const limiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 20, message: "Too many questions. Please wait a few minutes." });

/** POST /api/projects/:projectId/assistant/ask */
router.post("/ask", requireAuth, limiter, loadOwnedProject, body("question").isString().trim().isLength({ min: 3, max: 500 }), async (req, res, next) => {
  try {
    if (!validationResult(req).isEmpty()) return res.status(400).json({ message: "Ask a question of 3 to 500 characters." });
    if (!isAiConfigured()) return res.status(503).json({ message: "The AI service is not configured." });
    const scope = { projectId: req.project._id, ownerId: req.user._id };
    const repo = await Repository.findOne(scope);
    if (!repo?.latestAnalysisId) return res.status(409).json({ message: "Import a repository first." });
    const filter = { ...scope, analysisId: repo.latestAnalysisId };
    const [files, symbols] = await Promise.all([CodeFile.find(filter).lean(), CodeSymbol.find(filter).lean()]);
    res.json(await answer(req.body.question, { files, symbols }, getAiClient()));
  } catch (err) {
    if (err.userMessage) return res.status(502).json({ message: err.userMessage });
    next(err);
  }
});
module.exports = router;
