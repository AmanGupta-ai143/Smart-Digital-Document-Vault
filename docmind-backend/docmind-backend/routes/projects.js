const express = require("express");
const { body, query, validationResult } = require("express-validator");
const { requireAuth } = require("../middleware/auth");
const { loadOwnedProject } = require("../middleware/ownership");
const Project = require("../models/Project");
const logActivity = require("../utils/logActivity");
const pick = require("../utils/pick");
const projectService = require("../services/projectService");

const router = express.Router();
router.use(requireAuth);

const MAX_PROJECTS = Number(process.env.MAX_PROJECTS_PER_USER) || 25;
const EDITABLE_FIELDS = ["name", "description"];

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: "Please check the highlighted fields.", errors: errors.array() });
  next();
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The fields the client may see. ownerId is deliberately left out. */
function toPublic(doc) {
  const p = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    _id: p._id,
    name: p.name,
    description: p.description,
    status: p.status,
    archivedAt: p.archivedAt,
    techStack: p.techStack,
    analysisStatus: p.analysisStatus,
    documentationStatus: p.documentationStatus,
    lastAnalysedAt: p.lastAnalysedAt,
    lastCodeChangeAt: p.lastCodeChangeAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

const nameRules = body("name").isString().trim().isLength({ min: 1, max: 80 }).withMessage("Name must be 1-80 characters.");
const descriptionRules = body("description").optional({ nullable: true }).isString().trim().isLength({ max: 500 });

/** GET /api/projects?status=active|archived|all&q=text&page=1&limit=50 */
router.get(
  "/",
  [
    query("status").optional().isIn(["active", "archived", "all"]),
    query("q").optional().isString().isLength({ max: 80 }),
    query("page").optional().isInt({ min: 1 }),
    query("limit").optional().isInt({ min: 1, max: 100 }),
  ],
  validate,
  async (req, res, next) => {
    try {
      const status = req.query.status || "active";
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 50;

      const filter = { ownerId: req.user._id };
      if (status !== "all") filter.status = status;
      if (req.query.q) filter.name = { $regex: escapeRegex(req.query.q), $options: "i" };

      const [projects, total] = await Promise.all([
        Project.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Project.countDocuments(filter),
      ]);
      res.json({ projects: projects.map(toPublic), total, page, limit });
    } catch (err) {
      next(err);
    }
  }
);

/** POST /api/projects */
router.post("/", [nameRules, descriptionRules], validate, async (req, res, next) => {
  try {
    const owned = await Project.countDocuments({ ownerId: req.user._id });
    if (owned >= MAX_PROJECTS) {
      return res.status(409).json({ message: `You can have up to ${MAX_PROJECTS} projects. Delete one to add another.` });
    }

    // Only name and description come from the client; the owner is always the signed-in user.
    const project = await Project.create({ ...pick(req.body, EDITABLE_FIELDS), ownerId: req.user._id });
    await logActivity(req.user._id, "project_created", `Created project "${project.name}".`, { projectId: project._id });
    res.status(201).json({ project: toPublic(project) });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "You already have a project with that name." });
    next(err);
  }
});

/** GET /api/projects/:projectId */
router.get("/:projectId", loadOwnedProject, (req, res) => {
  res.json({ project: toPublic(req.project) });
});

/** PATCH /api/projects/:projectId  (name and description only) */
router.patch(
  "/:projectId",
  loadOwnedProject,
  [body("name").optional().isString().trim().isLength({ min: 1, max: 80 }), descriptionRules],
  validate,
  async (req, res, next) => {
    try {
      const changes = pick(req.body, EDITABLE_FIELDS);
      if (Object.keys(changes).length === 0) return res.status(400).json({ message: "Nothing to update." });

      Object.assign(req.project, changes);
      await req.project.save();
      await logActivity(req.user._id, "project_updated", `Updated project "${req.project.name}".`, { projectId: req.project._id });
      res.json({ project: toPublic(req.project) });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ message: "You already have a project with that name." });
      next(err);
    }
  }
);

async function setStatus(req, res, next, status, type, verb) {
  try {
    req.project.status = status;
    req.project.archivedAt = status === "archived" ? new Date() : undefined;
    await req.project.save();
    await logActivity(req.user._id, type, `${verb} project "${req.project.name}".`, { projectId: req.project._id });
    res.json({ project: toPublic(req.project) });
  } catch (err) {
    next(err);
  }
}

router.post("/:projectId/archive", loadOwnedProject, (req, res, next) => setStatus(req, res, next, "archived", "project_archived", "Archived"));
router.post("/:projectId/restore", loadOwnedProject, (req, res, next) => setStatus(req, res, next, "active", "project_restored", "Restored"));

/**
 * DELETE /api/projects/:projectId
 * Permanent. Everything attached to the project is removed with it. As later phases add records
 * that belong to a project (documentation, change records), they must be deleted in
 * projectService.deleteRepositoryData or alongside it.
 */
router.delete("/:projectId", loadOwnedProject, async (req, res, next) => {
  try {
    const { name, _id } = req.project;
    if (await projectService.hasActiveJob(_id, req.user._id)) {
      return res.status(409).json({ message: "An import is in progress. Cancel it before deleting the project." });
    }
    await projectService.deleteRepositoryData(req.project);
    await projectService.deleteDocumentation(_id, req.user._id);
    await req.project.deleteOne();
    await logActivity(req.user._id, "project_deleted", `Deleted project "${name}".`, { projectId: _id });
    res.json({ message: "Project deleted." });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
