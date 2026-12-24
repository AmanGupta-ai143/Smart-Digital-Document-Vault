const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const ChangeRecord = require("../models/ChangeRecord");
const DocumentationSuggestion = require("../models/DocumentationSuggestion");
const Documentation = require("../models/Documentation");
const DocumentationVersion = require("../models/DocumentationVersion");
const RepositoryRevision = require("../models/RepositoryRevision");
const { analyzeImpact } = require("../services/changeIntelligence");

const router = express.Router({ mergeParams: true });

/** GET /api/projects/:projectId/changes */
router.get("/", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const [changes, revisions] = await Promise.all([
      ChangeRecord.find({ projectId: req.project._id, ownerId: req.user._id }).sort({ createdAt: -1 }).lean(),
      RepositoryRevision.find({ projectId: req.project._id, ownerId: req.user._id }).sort({ commitDate: -1 }).limit(20).lean(),
    ]);
    res.json({ changes, revisions });
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/changes/analyze */
router.post("/analyze", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const { previousRevision = "", currentRevision = "HEAD", changedFiles = [], changedSymbols = [] } = req.body || {};
    const { impactSummary, affectedModules } = analyzeImpact({ changedFiles });
    const record = await ChangeRecord.create({
      projectId: req.project._id,
      ownerId: req.user._id,
      previousRevision,
      currentRevision,
      changedFiles,
      changedSymbols,
      affectedModules,
      impactSummary,
      status: "analyzed",
    });

    const suggestions = [];
    for (const sectionType of impactSummary) {
      const doc = await Documentation.findOne({ projectId: req.project._id, ownerId: req.user._id, type: sectionType }).lean();
      const s = await DocumentationSuggestion.create({
        projectId: req.project._id,
        ownerId: req.user._id,
        changeRecordId: record._id,
        documentationId: doc?._id || null,
        sectionType,
        changedFile: changedFiles[0]?.path || "",
        changedSymbol: changedSymbols[0] || "",
        previousBehaviour: doc?.content?.slice(0, 300) || "",
        proposedContent: `Update ${sectionType} documentation for changes in ${changedFiles.map((f) => f.path).join(", ") || currentRevision}.`,
        sourceReferences: changedFiles.map((f) => f.path),
        confidence: changedFiles.length > 0 ? "medium" : "low",
      });
      suggestions.push(s);
    }
    res.status(201).json({ changeRecord: record, suggestions });
  } catch (err) {
    next(err);
  }
});

/** GET /api/projects/:projectId/changes/:changeId/suggestions */
router.get("/:changeId/suggestions", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const list = await DocumentationSuggestion.find({
      projectId: req.project._id,
      ownerId: req.user._id,
      changeRecordId: req.params.changeId,
    }).lean();
    res.json(list);
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/changes/suggestions/:suggestionId/approve */
router.post("/suggestions/:suggestionId/approve", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const suggestion = await DocumentationSuggestion.findOne({
      _id: req.params.suggestionId,
      projectId: req.project._id,
      ownerId: req.user._id,
    });
    if (!suggestion) return res.status(404).json({ message: "Suggestion not found." });

    suggestion.reviewStatus = "approved";
    suggestion.reviewedBy = req.user._id;
    suggestion.reviewedAt = new Date();
    await suggestion.save();

    if (suggestion.documentationId) {
      const doc = await Documentation.findOne({ _id: suggestion.documentationId, ownerId: req.user._id });
      if (doc) {
        const latest = await DocumentationVersion.findOne({ documentationId: doc._id }).sort({ versionNumber: -1 }).lean();
        const nextVersion = (latest?.versionNumber || 0) + 1;
        await DocumentationVersion.create({
          documentationId: doc._id,
          projectId: req.project._id,
          ownerId: req.user._id,
          versionNumber: nextVersion,
          content: suggestion.proposedContent,
          sourceType: "approved_suggestion",
          verificationStatus: doc.verificationStatus || "draft",
          createdBy: req.user._id,
        });
        doc.content = suggestion.proposedContent;
        await doc.save();
      }
    }
    res.json(suggestion);
  } catch (err) {
    next(err);
  }
});

/** POST /api/projects/:projectId/changes/suggestions/:suggestionId/reject */
router.post("/suggestions/:suggestionId/reject", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const suggestion = await DocumentationSuggestion.findOneAndUpdate(
      { _id: req.params.suggestionId, projectId: req.project._id, ownerId: req.user._id },
      { reviewStatus: "rejected", reviewedBy: req.user._id, reviewedAt: new Date() },
      { new: true }
    );
    if (!suggestion) return res.status(404).json({ message: "Suggestion not found." });
    res.json(suggestion);
  } catch (err) {
    next(err);
  }
});

/** PUT /api/projects/:projectId/changes/suggestions/:suggestionId */
router.put("/suggestions/:suggestionId", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const update = {};
    if (typeof req.body?.proposedContent === "string") update.proposedContent = req.body.proposedContent;
    if (req.body?.reviewStatus === "deferred") update.reviewStatus = "deferred";
    const suggestion = await DocumentationSuggestion.findOneAndUpdate(
      { _id: req.params.suggestionId, projectId: req.project._id, ownerId: req.user._id },
      update,
      { new: true }
    );
    if (!suggestion) return res.status(404).json({ message: "Suggestion not found." });
    res.json(suggestion);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
