const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    confidence: { type: String, enum: ["high", "medium", "low", "none"], default: "none" },
    retrievalCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const assistantConversationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    title: { type: String, default: "New Conversation", trim: true, maxlength: 120 },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true }
);

assistantConversationSchema.index({ userId: 1, projectId: 1, updatedAt: -1 });

module.exports = mongoose.model("AssistantConversation", assistantConversationSchema);
