/**
 * Builds the indexes declared on the newer models. Production runs with autoIndex disabled
 * (see config/db.js), so without this the unique and ownership indexes would never exist.
 * Run after each deployment that adds or changes an index:  npm run db:sync-indexes
 */
require("dotenv").config();
const mongoose = require("mongoose");

const MODELS = [
  require("../models/Project"),
  require("../models/ActivityLog"),
  require("../models/Repository"),
  require("../models/AnalysisJob"), // includes the partial unique index: one active job per project
  require("../models/Analysis"),
  require("../models/CodeFile"),
  require("../models/CodeSymbol"),
  require("../models/Dependency"),
  require("../models/Documentation"),
  require("../models/DocumentationVersion"),
];

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    for (const Model of MODELS) {
      const dropped = await Model.syncIndexes();
      console.log(`[indexes] ${Model.modelName}: synced${dropped.length ? `, dropped ${dropped.join(", ")}` : ""}`);
    }
  } catch (err) {
    console.error("[indexes] failed:", err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
