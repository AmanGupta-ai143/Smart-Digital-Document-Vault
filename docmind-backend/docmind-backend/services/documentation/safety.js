"use strict";
/**
 * Guards between the AI and the saved documentation: AI output is untrusted. It is length-limited,
 * stripped of links, images and HTML, scrubbed for anything that looks like a credential, and every file
 * or endpoint it names is checked against what was actually found in the code.
 */
const SECRET_PATTERNS = [
  /AKIA[0-9A-Z]{16}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  /mongodb(\+srv)?:\/\/[^\s:@/]+:[^\s@/]+@\S+/gi,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\b[a-f0-9]{40,}\b/gi,
];

function scrubSecrets(text) {
  let found = 0;
  let out = text;
  for (const p of SECRET_PATTERNS) out = out.replace(p, () => { found += 1; return "[redacted]"; });
  return { text: out, found };
}

const DANGEROUS_TAG = /<\s*\/?\s*(script|iframe|object|embed|style|link|meta|form|input|button|svg|img|a|video|audio|base)\b/gi;

/** Plain-text cleaning for a string the AI wrote: caps its length, drops HTML, images and unlisted links. */
function cleanProse(value, max, allowedText = "") {
  if (typeof value !== "string") return "";
  let s = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
  s = s.replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, ""); // images can be used to leak data to a remote server
  s = s.replace(/\[([^\]]+)\]\((?:https?:|javascript:|data:|mailto:)(?:[^()]|\([^()]*\))*\)/gi, "$1");
  s = s.replace(/https?:\/\/[^\s)>\]]+/gi, (url) => (allowedText.includes(url) ? url : "[link removed]"));
  s = s.replace(DANGEROUS_TAG, (m) => m.replace("<", "&lt;"));
  return s.slice(0, max);
}

const cleanList = (value, maxItems, maxLen, allowedText) =>
  (Array.isArray(value) ? value : []).map((v) => cleanProse(v, maxLen, allowedText)).filter(Boolean).slice(0, maxItems);

/** Keeps only keys that really exist (the AI may not invent endpoints, models or files). */
function cleanKeyed(value, validKeys, maxLen, allowedText) {
  const out = {};
  let dropped = 0;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (!validKeys.has(k)) { dropped += 1; continue; }
      const text = cleanProse(v, maxLen, allowedText);
      if (text) out[k] = text;
    }
  }
  return { values: out, dropped };
}

const FILE_LIKE = /(^|\/)[\w.@-]+\.(js|jsx|ts|tsx|mjs|cjs|json|md|css|html|yml|yaml|py|java|go|rb|php|cs|c|cpp|h)$|\//;
const ENDPOINT_LIKE = /^(GET|POST|PUT|PATCH|DELETE|ALL|OPTIONS|HEAD) \/\S*$/;

/** Files and endpoints named in backticks that do not exist in the analysed code. */
function findUnverifiedReferences(markdown, { filePaths, endpointKeys }) {
  const unknownFiles = new Set();
  const unknownEndpoints = new Set();
  const dirs = new Set();
  for (const p of filePaths) { const parts = p.split("/"); for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/")); }

  for (const m of markdown.matchAll(/`([^`\n]{2,120})`/g)) {
    const token = m[1].trim();
    if (ENDPOINT_LIKE.test(token)) { if (!endpointKeys.has(token)) unknownEndpoints.add(token); continue; }
    if (/\s/.test(token) || /^https?:/.test(token) || token.startsWith("/api") || token.startsWith("@") || !FILE_LIKE.test(token)) continue;
    const bare = token.replace(/^\.?\//, "").replace(/\/$/, "");
    if (!filePaths.has(bare) && !dirs.has(bare) && ![...filePaths].some((p) => p.endsWith(`/${bare}`))) unknownFiles.add(token);
  }
  return { unknownFiles: [...unknownFiles].slice(0, 20), unknownEndpoints: [...unknownEndpoints].slice(0, 20) };
}

module.exports = { scrubSecrets, cleanProse, cleanList, cleanKeyed, findUnverifiedReferences };
