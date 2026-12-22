const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

/**
 * Access tokens carry type "access" and the id of the device session they belong to.
 * The auth middleware accepts nothing else, so other signed tokens (such as the
 * short-lived two-factor "pending" token) can never be used as a login.
 */
function signAccessToken(userId, deviceId) {
  return jwt.sign({ sub: userId, deviceId, type: "access" }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "30m",
  });
}

// The pending token is signed with a key derived from JWT_SECRET, so a pending token
// fails signature verification even if some code path forgot to check its type.
function pendingSecret() {
  return crypto.createHmac("sha256", process.env.JWT_SECRET).update("2fa-pending").digest("hex");
}

function signPendingToken(payload) {
  return jwt.sign({ ...payload, type: "2fa_pending" }, pendingSecret(), { expiresIn: "10m" });
}

function verifyPendingToken(token) {
  const payload = jwt.verify(token, pendingSecret());
  if (payload.type !== "2fa_pending") throw new Error("Wrong token type.");
  return payload;
}

function generateRefreshToken() {
  const raw = crypto.randomBytes(48).toString("hex");
  return raw;
}

async function hashRefreshToken(raw) {
  return bcrypt.hash(raw, 10);
}

async function compareRefreshToken(raw, hash) {
  return bcrypt.compare(raw, hash);
}

module.exports = {
  signAccessToken,
  signPendingToken,
  verifyPendingToken,
  generateRefreshToken,
  hashRefreshToken,
  compareRefreshToken,
};
