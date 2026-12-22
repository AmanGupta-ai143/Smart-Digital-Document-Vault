const mongoose = require("mongoose");

/**
 * A software project owned by one user. Everything attached to a project later (repository,
 * analysis, code files, documentation) carries the project id and the same ownerId.
 *
 * The technology and analysis fields are written only by the analysis pipeline, never by the
 * create/update API, so they cannot be set to values the code did not actually produce.
 */
const projectSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    nameKey: { type: String, required: true }, // lower-cased name, for per-owner uniqueness
    description: { type: String, trim: true, maxlength: 500, default: "" },
    status: { type: String, enum: ["active", "archived"], default: "active" },
    archivedAt: { type: Date },

    techStack: {
      languages: { type: [String], default: [] },
      frameworks: { type: [String], default: [] },
    },
    analysisStatus: { type: String, enum: ["not_analysed", "queued", "running", "completed", "failed"], default: "not_analysed" },
    documentationStatus: { type: String, enum: ["none", "generated", "outdated"], default: "none" },
    lastAnalysedAt: { type: Date },
    lastCodeChangeAt: { type: Date },
  },
  { timestamps: true }
);

projectSchema.pre("validate", function setNameKey(next) {
  if (this.name) this.nameKey = this.name.trim().toLowerCase();
  next();
});

// Names are unique per owner. NOTE: production runs with autoIndex off; run `npm run db:sync-indexes`.
projectSchema.index({ ownerId: 1, nameKey: 1 }, { unique: true });
projectSchema.index({ ownerId: 1, status: 1, updatedAt: -1 });

module.exports = mongoose.model("Project", projectSchema);
