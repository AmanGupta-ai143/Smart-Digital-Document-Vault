const Project = require("../models/Project");

const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * Loads the project named by :projectId and attaches it as req.project, but only if the signed-in
 * user owns it. A project that exists but belongs to someone else gets the same 404 as one that
 * does not exist, so ids cannot be probed. Every route under /api/projects/:projectId must use this.
 */
async function loadOwnedProject(req, res, next) {
  try {
    const { projectId } = req.params;
    if (!OBJECT_ID.test(projectId || "")) return res.status(404).json({ message: "Project not found." });

    const project = await Project.findOne({ _id: projectId, ownerId: req.user._id });
    if (!project) return res.status(404).json({ message: "Project not found." });

    req.project = project;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { loadOwnedProject };
