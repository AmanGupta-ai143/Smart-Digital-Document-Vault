const express = require("express");
const { body, validationResult } = require("express-validator");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const { createLimiter } = require("../middleware/rateLimiter");
const { getAiClient, isAiConfigured } = require("../config/ai");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const CodeSymbol = require("../models/CodeSymbol");
const Documentation = require("../models/Documentation");
const AssistantConversation = require("../models/AssistantConversation");
const { answer } = require("../services/codeAssistant");

const router = express.Router({ mergeParams: true });
const limiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 20, message: "Too many questions. Please wait a few minutes." });

/** GET /api/projects/:projectId/assistant/conversations */
router.get("/conversations", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const list = await AssistantConversation.find({ userId: req.user._id, projectId: req.project._id })
      .sort({ updatedAt: -1 })
      .select("_id title updatedAt createdAt messages")
      .lean();
    res.json(list);
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/assistant/conversations */
router.post("/conversations", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const title = typeof req.body?.title === "string" && req.body.title.trim() ? req.body.title.trim().slice(0, 120) : "New Conversation";
    const conv = await AssistantConversation.create({ userId: req.user._id, projectId: req.project._id, title, messages: [] });
    res.status(201).json(conv);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/projects/:projectId/assistant/conversations/:conversationId */
router.patch("/conversations/:conversationId", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const conv = await AssistantConversation.findOne({ _id: req.params.conversationId, userId: req.user._id, projectId: req.project._id });
    if (!conv) return res.status(404).json({ message: "Conversation not found." });
    if (typeof req.body?.title === "string" && req.body.title.trim()) conv.title = req.body.title.trim().slice(0, 120);
    if (req.body?.clearMessages) conv.messages = [];
    await conv.save();
    res.json(conv);
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/projects/:projectId/assistant/conversations/:conversationId */
router.delete("/conversations/:conversationId", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const deleted = await AssistantConversation.findOneAndDelete({
      _id: req.params.conversationId,
      userId: req.user._id,
      projectId: req.project._id,
    });
    if (!deleted) return res.status(404).json({ message: "Conversation not found." });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/assistant/ask */
router.post(
  "/ask",
  requireAuth,
  limiter,
  loadOwnedProject,
  body("question").isString().trim().isLength({ min: 3, max: 500 }),
  async (req, res, next) => {
    try {
      if (!validationResult(req).isEmpty()) return res.status(400).json({ message: "Ask a question of 3 to 500 characters." });
      if (!isAiConfigured()) return res.status(503).json({ message: "The AI service is not configured." });
      const scope = { projectId: req.project._id, ownerId: req.user._id };
      const repo = await Repository.findOne(scope);
      if (!repo?.latestAnalysisId) return res.status(409).json({ message: "Import a repository first." });
      const filter = { ...scope, analysisId: repo.latestAnalysisId };
      const [analysis, files, symbols, docs] = await Promise.all([
        Analysis.findOne({ ...scope, _id: repo.latestAnalysisId }).lean(),
        CodeFile.find(filter).lean(),
        CodeSymbol.find(filter).lean(),
        Documentation.find({ projectId: req.project._id, ownerId: req.user._id }).select("type title content").lean(),
      ]);
      const reply = await answer(req.body.question, { files, symbols, docs, revision: analysis?.revision }, getAiClient());

      if (req.body.conversationId) {
        const conv = await AssistantConversation.findOne({
          _id: req.body.conversationId,
          userId: req.user._id,
          projectId: req.project._id,
        });
        if (conv) {
          conv.messages.push(
            { role: "user", content: req.body.question },
            {
              role: "assistant",
              content: reply.answer,
              sources: reply.sources,
              confidence: reply.confidence,
              retrievalCount: reply.retrievalCount,
            }
          );
          await conv.save();
        }
      }
      res.json(reply);
    } catch (err) {
      if (err.userMessage) return res.status(502).json({ message: err.userMessage });
      next(err);
    }
  }
);

module.exports = router;
