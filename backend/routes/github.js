const express = require("express");
const crypto = require("crypto");
const { requireAuth } = require("../middleware/auth");
const GitHubIntegration = require("../models/GitHubIntegration");
const { encrypt } = require("../utils/crypto");

const router = express.Router();
const processedDeliveries = new Set();

/** GET /api/integrations/github */
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const doc = await GitHubIntegration.findOne({ userId: req.user._id }).lean();
    if (!doc) return res.json({ connectionStatus: "disconnected", repositories: [], permissions: [] });
    res.json({
      connectionStatus: doc.connectionStatus,
      accountLogin: doc.accountLogin,
      installationId: doc.installationId,
      permissions: doc.permissions,
      repositories: doc.repositories,
      tokenExpiresAt: doc.tokenExpiresAt,
      updatedAt: doc.updatedAt,
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/integrations/github/connect */
router.post("/connect", requireAuth, async (req, res, next) => {
  try {
    const { installationId = "", accountLogin = "", token = "", repositories = [] } = req.body || {};
    const encryptedCredentials = token ? encrypt(token) : "";
    const doc = await GitHubIntegration.findOneAndUpdate(
      { userId: req.user._id },
      {
        installationId: String(installationId),
        accountLogin: String(accountLogin),
        ...(encryptedCredentials ? { encryptedCredentials } : {}),
        permissions: ["metadata:read", "contents:read"],
        connectionStatus: "connected",
        repositories: Array.isArray(repositories) ? repositories : [],
      },
      { upsert: true, new: true }
    );
    res.json({
      connectionStatus: doc.connectionStatus,
      accountLogin: doc.accountLogin,
      installationId: doc.installationId,
      repositories: doc.repositories,
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/integrations/github/callback */
router.get("/callback", requireAuth, async (req, res) => {
  const { installation_id: installationId } = req.query;
  res.json({ ok: true, installationId: installationId || null });
});

/** GET /api/integrations/github/repositories */
router.get("/repositories", requireAuth, async (req, res, next) => {
  try {
    const doc = await GitHubIntegration.findOne({ userId: req.user._id }).lean();
    res.json(doc?.repositories || []);
  } catch (err) {
    next(err);
  }
});

/** POST /api/integrations/github/disconnect */
router.post("/disconnect", requireAuth, async (req, res, next) => {
  try {
    await GitHubIntegration.findOneAndUpdate(
      { userId: req.user._id },
      { connectionStatus: "disconnected", encryptedCredentials: "", repositories: [] }
    );
    res.json({ connectionStatus: "disconnected" });
  } catch (err) {
    next(err);
  }
});

/** Verify GitHub webhook HMAC-SHA256 signature */
function verifyGitHubSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** POST /api/webhooks/github */
router.post("/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  const secret = process.env.GITHUB_WEBHOOK_SECRET || "";
  const sig = req.headers["x-hub-signature-256"];
  const delivery = req.headers["x-github-delivery"];
  const event = req.headers["x-github-event"];

  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
  if (!verifyGitHubSignature(raw, sig, secret)) {
    return res.status(401).json({ message: "Invalid webhook signature." });
  }
  if (delivery && processedDeliveries.has(delivery)) {
    return res.status(200).json({ duplicate: true });
  }
  if (delivery) {
    processedDeliveries.add(delivery);
    if (processedDeliveries.size > 5000) processedDeliveries.clear();
  }
  res.status(202).json({ received: true, event: event || "unknown" });
});

module.exports = { router, verifyGitHubSignature };
