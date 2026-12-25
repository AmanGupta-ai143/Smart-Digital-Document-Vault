const mongoose = require("mongoose");

const activityLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: {
      type: String,
      enum: [
        "document_uploaded",
        "document_categorized",
        "document_deleted",
        "document_restored",
        "document_shared",
        "contact_added",
        "contact_updated",
        "contact_deleted",
        "reminder_created",
        "reminder_completed",
        "login",
        "logout",
        "device_removed",
        "password_changed",
        "2fa_enabled",
        "2fa_disabled",
        "project_created",
        "project_updated",
        "project_archived",
        "project_restored",
        "project_deleted",
        "repository_uploaded",
        "repository_removed",
        "docs_generated",
        "docs_edited",
        "docs_verified",
      ],
      required: true,
    },
    description: { type: String, required: true },
    relatedDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: "Document" },
    relatedContactId: { type: mongoose.Schema.Types.ObjectId, ref: "Contact" },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
    metadata: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

activityLogSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("ActivityLog", activityLogSchema);
