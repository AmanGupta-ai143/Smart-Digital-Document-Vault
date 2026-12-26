/** Turns a scan result into the summary fields stored on an Analysis. All numbers are counted, never estimated. */
function summarise({ files, skipped, stats }) {
  const byLanguage = new Map();
  const unrecognised = new Map();
  const kinds = {};
  let totalBytes = 0;

  for (const f of files) {
    totalBytes += f.sizeBytes || 0;
    kinds[f.kind] = (kinds[f.kind] || 0) + 1;
    if (f.language) {
      const row = byLanguage.get(f.language) || { name: f.language, files: 0, bytes: 0, lines: 0, analysable: false };
      row.files += 1;
      row.bytes += f.sizeBytes || 0;
      row.lines += f.lines || 0;
      row.analysable = row.analysable || f.analysable;
      byLanguage.set(f.language, row);
    } else if (f.kind === "other" && !f.isBinary) {
      const ext = f.ext || "(no extension)";
      unrecognised.set(ext, (unrecognised.get(ext) || 0) + 1);
    }
  }

  const supportedFiles = files.filter((f) => f.analysable).length;
  return {
    totalFiles: files.length,
    supportedFiles,
    unsupportedFiles: files.length - supportedFiles,
    ignoredFiles: stats.ignoredFiles,
    sensitiveFiles: files.filter((f) => f.sensitive).length,
    unreadFiles: files.filter((f) => !f.contentScanned && !f.sensitive).length,
    skippedCount: stats.skippedCount,
    truncated: stats.truncated,
    totalBytes,
    languages: [...byLanguage.values()].sort((a, b) => b.files - a.files),
    unrecognisedExtensions: [...unrecognised.entries()].map(([ext, count]) => ({ ext, count })).sort((a, b) => b.count - a.count).slice(0, 20),
    kinds,
    skipped,
  };
}

module.exports = { summarise };
