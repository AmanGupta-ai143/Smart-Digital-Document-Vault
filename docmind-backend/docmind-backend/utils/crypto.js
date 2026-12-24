"use strict";
const crypto = require("crypto");

function getKey() {
  const raw = process.env.ENCRYPTION_KEY || process.env.JWT_SECRET || "dev-fallback-key-change-in-production";
  return crypto.createHash("sha256").update(String(raw)).digest();
}

function encrypt(plaintext) {
  if (plaintext == null || plaintext === "") return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decrypt(payload) {
  if (!payload || typeof payload !== "string") return "";
  if (!payload.startsWith("enc:v1:")) return payload; // backward-compatible for unencrypted legacy values
  const parts = payload.split(":");
  if (parts.length !== 5) throw new Error("Invalid encrypted payload format.");
  const [, , ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}

function isEncrypted(value) {
  return typeof value === "string" && value.startsWith("enc:v1:");
}

module.exports = { encrypt, decrypt, isEncrypted };
