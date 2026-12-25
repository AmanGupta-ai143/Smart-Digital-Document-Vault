const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const Documentation = require("../models/Documentation");
const DocumentationVersion = require("../models/DocumentationVersion");
const { diffVersions, exportMarkdown, exportHtml, exportPdfBuffer } = require("../services/documentation/docExport");

const router = express.Router({ mergeParams: true });

/** GET /api/projects/:projectId/documentation/history */
router.get("/history", requireAuth, loadOwnedProject, async (req, res, next) => {
  try {
    const versions = await DocumentationVersion.find({ projectId: req.project._id, ownerId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json(versions);
  } catch (err) {
    next(err);
  }
});

/** GET /api/documentation/:documentationId/versions/compare?from=id1&to=id2 */
router.get("/:documentationId/versions/compare", requireAuth, async (req, res, next) => {
  try {
    const doc = await Documentation.findOne({ _id: req.params.documentationId, ownerId: req.user._id }).lean();
    if (!doc) return res.status(404).json({ message: "Documentation not found." });
    const [fromVer, toVer] = await Promise.all([
      DocumentationVersion.findOne({ _id: req.query.from, documentationId: doc._id, ownerId: req.user._id }).lean(),
      DocumentationVersion.findOne({ _id: req.query.to, documentationId: doc._id, ownerId: req.user._id }).lean(),
    ]);
    if (!fromVer || !toVer) return res.status(404).json({ message: "Version not found." });
    res.json({
      from: fromVer.versionNumber,
      to: toVer.versionNumber,
      diff: diffVersions(fromVer.content, toVer.content),
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/documentation/:documentationId/versions/:versionId/restore */
router.post("/:documentationId/versions/:versionId/restore", requireAuth, async (req, res, next) => {
  try {
    const doc = await Documentation.findOne({ _id: req.params.documentationId, ownerId: req.user._id });
    if (!doc) return res.status(404).json({ message: "Documentation not found." });
    const target = await DocumentationVersion.findOne({
      _id: req.params.versionId,
      documentationId: doc._id,
      ownerId: req.user._id,
    }).lean();
    if (!target) return res.status(404).json({ message: "Version not found." });

    const latest = await DocumentationVersion.findOne({ documentationId: doc._id }).sort({ versionNumber: -1 }).lean();
    const nextVersion = (latest?.versionNumber || 0) + 1;
    const restored = await DocumentationVersion.create({
      documentationId: doc._id,
      projectId: doc.projectId,
      ownerId: req.user._id,
      versionNumber: nextVersion,
      content: target.content,
      sourceType: "restored",
      verificationStatus: "draft",
      createdBy: req.user._id,
      restoredFromVersion: target.versionNumber,
    });
    doc.content = target.content;
    await doc.save();
    res.status(201).json(restored);
  } catch (err) {
    next(err);
  }
});

/** POST /api/documentation/:documentationId/export */
router.post("/:documentationId/export", requireAuth, async (req, res, next) => {
  try {
    const format = String(req.body?.format || "markdown").toLowerCase();
    const doc = await Documentation.findOne({ _id: req.params.documentationId, ownerId: req.user._id }).lean();
    if (!doc) return res.status(404).json({ message: "Documentation not found." });
    const version = req.body?.versionId
      ? await DocumentationVersion.findOne({ _id: req.body.versionId, documentationId: doc._id, ownerId: req.user._id }).lean()
      : null;

    if (format === "html") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${doc.type || "doc"}.html"`);
      return res.send(exportHtml(doc, version));
    }
    if (format === "pdf") {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${doc.type || "doc"}.pdf"`);
      return res.send(exportPdfBuffer(doc, version));
    }
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${doc.type || "doc"}.md"`);
    return res.send(exportMarkdown(doc, version));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
