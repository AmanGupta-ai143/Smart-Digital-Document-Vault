const crypto = require("crypto");
const yauzl = require("yauzl");
const defaults = require("../config/limits");
const { detectFile } = require("../parsers/languageDetector");

/**
 * Reads a ZIP archive entirely in memory and builds a file inventory.
 *
 * Safety rules (the archive is untrusted input):
 *  - nothing is ever written to disk and nothing is executed, so path traversal and symlinks
 *    cannot reach the server's filesystem; unsafe entries are simply skipped;
 *  - entry count, per-file size, total decompressed bytes and compression ratio are all capped;
 *  - encrypted entries and likely secret files (.env, keys) are never read.
 */
class ArchiveError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "ArchiveError";
    this.code = code;
    this.userMessage = message;
    this.retryable = false;
  }
}

const IGNORED_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg", "dist", "build", "out", ".next", ".nuxt", "coverage", ".cache",
  "__pycache__", ".venv", "venv", ".idea", ".vscode", "target", "vendor", "obj", "pods", ".gradle", ".tox",
]);

function parsePath(name, maxLength) {
  if (name.includes("\0") || name.includes("\\") || name.length > maxLength) return null;
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return null;
  const segments = [];
  for (const seg of name.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") return null;
    segments.push(seg);
  }
  return segments.length ? segments : null;
}

function readEntry(zip, entry, maxBytes) {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (err, stream) => {
      if (err) return reject(err);
      const hash = crypto.createHash("sha256");
      let bytes = 0;
      let seenForSniff = 0;
      let binary = false;
      let newlines = 0;
      let lastByte = 10;

      stream.on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes > maxBytes) return stream.destroy(new Error("entry larger than allowed"));
        hash.update(chunk);
        if (seenForSniff < 8000) {
          const head = chunk.subarray(0, 8000 - seenForSniff);
          if (head.includes(0)) binary = true;
          seenForSniff += head.length;
        }
        for (let i = chunk.indexOf(10); i !== -1; i = chunk.indexOf(10, i + 1)) newlines++;
        lastByte = chunk[chunk.length - 1];
      });
      stream.on("error", reject);
      stream.on("end", () => resolve({ bytes, sha256: hash.digest("hex"), isBinary: binary, lines: bytes === 0 ? 0 : newlines + (lastByte === 10 ? 0 : 1) }));
    });
  });
}

/** If every file sits under one top-level folder (typical for downloaded repos), drop that folder. */
function stripCommonRoot(files) {
  if (files.length === 0) return;
  const first = files[0].path.split("/")[0];
  if (files.every((f) => f.path.includes("/") && f.path.split("/")[0] === first)) {
    files.forEach((f) => { f.path = f.path.slice(first.length + 1); });
  }
}

/**
 * @param {Buffer} buffer the ZIP file
 * @param {{limits?:object, onProgress?:(fraction:number)=>void, shouldCancel?:()=>Promise<boolean>}} opts
 * @returns {Promise<{files:object[], skipped:{path:string,reason:string}[], stats:object}>}
 */
function scanArchive(buffer, opts = {}) {
  const L = { ...defaults, ...(opts.limits || {}) };

  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true, strictFileNames: false, decodeStrings: false }, (err, zip) => {
      if (err) return reject(new ArchiveError("That file is not a valid ZIP archive.", "invalid_zip"));
      if (zip.entryCount === 0) return reject(new ArchiveError("The ZIP archive is empty.", "empty"));
      if (zip.entryCount > L.MAX_ENTRIES) return reject(new ArchiveError(`The archive has more than ${L.MAX_ENTRIES} entries.`, "too_many_entries"));

      const files = [];
      const skipped = [];
      const stats = { entries: 0, directories: 0, ignoredFiles: 0, skippedCount: 0, declaredBytes: 0, readBytes: 0, truncated: false };
      let settled = false;

      const fail = (e) => {
        if (settled) return;
        settled = true;
        try { zip.close(); } catch { /* already closed */ }
        reject(e);
      };
      const skip = (p, reason) => {
        stats.skippedCount++;
        if (skipped.length < L.MAX_SKIPPED_LISTED) skipped.push({ path: String(p).slice(0, 200), reason });
      };

      async function handle(entry) {
        // Names are decoded here, not by yauzl, because yauzl rejects the whole archive for one unsafe
        // name; we would rather skip that entry and still import the rest.
        const name = Buffer.isBuffer(entry.fileName) ? entry.fileName.toString("utf8") : entry.fileName;
        stats.entries++;
        if (opts.shouldCancel && stats.entries % 100 === 0 && (await opts.shouldCancel())) throw new ArchiveError("Import cancelled.", "cancelled");
        if (opts.onProgress && stats.entries % 50 === 0) opts.onProgress(stats.entries / zip.entryCount);

        if (name.endsWith("/")) { stats.directories++; return; }

        stats.declaredBytes += entry.uncompressedSize;
        if (stats.declaredBytes > L.MAX_DECLARED_BYTES) throw new ArchiveError("The archive claims to be larger than allowed once extracted.", "too_large");

        const segments = parsePath(name, L.MAX_PATH_LENGTH);
        if (!segments) return skip(name, "invalid_path");
        if (entry.isEncrypted()) return skip(segments.join("/"), "encrypted");
        if (((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000) return skip(segments.join("/"), "symlink");
        if (segments.slice(0, -1).some((s) => IGNORED_DIRS.has(s.toLowerCase()))) { stats.ignoredFiles++; return; }

        const rel = segments.join("/");
        if (files.length >= L.MAX_FILES_STORED) { stats.truncated = true; return skip(rel, "file_limit"); }

        const info = detectFile(rel);
        const record = {
          path: rel, ext: info.ext, language: info.language, kind: info.kind, analysable: info.analysable, sensitive: info.sensitive,
          sizeBytes: entry.uncompressedSize, sha256: null, isBinary: info.binaryByExt, lines: null, contentScanned: false, skipReason: null,
        };

        const unreadable = (reason) => { record.skipReason = reason; files.push(record); };
        if (info.sensitive) return unreadable("sensitive");
        if (entry.uncompressedSize > L.MAX_FILE_BYTES) return unreadable("too_large");
        if (entry.compressedSize > 0 && entry.uncompressedSize > 1024 * 1024 && entry.uncompressedSize / entry.compressedSize > L.MAX_COMPRESSION_RATIO) return unreadable("suspicious_compression_ratio");
        if (stats.readBytes + entry.uncompressedSize > L.MAX_TOTAL_READ_BYTES) throw new ArchiveError("The archive is too large to analyse once extracted.", "too_large");

        try {
          const r = await readEntry(zip, entry, L.MAX_FILE_BYTES);
          stats.readBytes += r.bytes;
          record.sha256 = r.sha256;
          record.isBinary = record.isBinary || r.isBinary;
          record.lines = record.isBinary ? null : r.lines;
          record.sizeBytes = r.bytes;
          record.contentScanned = true;
          files.push(record);
        } catch {
          unreadable("read_error");
        }
      }

      zip.on("error", () => fail(new ArchiveError("The ZIP archive could not be read.", "invalid_zip")));
      zip.on("entry", (entry) => {
        handle(entry).then(() => { if (!settled) zip.readEntry(); }, fail);
      });
      zip.on("end", () => {
        if (settled) return;
        settled = true;
        stripCommonRoot(files);
        resolve({ files, skipped, stats });
      });
      zip.readEntry();
    });
  });
}

module.exports = { scanArchive, ArchiveError, IGNORED_DIRS };
