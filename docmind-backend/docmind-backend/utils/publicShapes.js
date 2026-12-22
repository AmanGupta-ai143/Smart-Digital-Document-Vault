/** What the API returns for imported-repository records. Owner ids and storage keys are never exposed. */
const plain = (d) => (d && typeof d.toObject === "function" ? d.toObject() : d);

function repositoryPublic(doc) {
  const r = plain(doc);
  if (!r) return null;
  return {
    _id: r._id,
    provider: r.provider,
    revision: r.revision,
    archive: { fileName: r.archive?.fileName, sizeBytes: r.archive?.sizeBytes },
    lastImportedAt: r.lastImportedAt,
    createdAt: r.createdAt,
  };
}

function jobPublic(doc) {
  const j = plain(doc);
  if (!j) return null;
  return {
    _id: j._id,
    type: j.type,
    status: j.status,
    progress: j.progress,
    error: j.error || null,
    attempts: j.attempts,
    cancelRequested: !!j.cancelRequested,
    createdAt: j.createdAt,
    startedAt: j.startedAt,
    finishedAt: j.finishedAt,
  };
}

function analysisPublic(doc) {
  const a = plain(doc);
  if (!a) return null;
  const kinds = a.kinds instanceof Map ? Object.fromEntries(a.kinds) : a.kinds || {};
  return {
    _id: a._id,
    revision: a.revision,
    totalFiles: a.totalFiles,
    supportedFiles: a.supportedFiles,
    unsupportedFiles: a.unsupportedFiles,
    ignoredFiles: a.ignoredFiles,
    sensitiveFiles: a.sensitiveFiles,
    unreadFiles: a.unreadFiles,
    skippedCount: a.skippedCount,
    truncated: !!a.truncated,
    totalBytes: a.totalBytes,
    languages: a.languages,
    unrecognisedExtensions: a.unrecognisedExtensions,
    kinds,
    skipped: a.skipped,
    completedAt: a.completedAt,
  };
}

function filePublic(doc) {
  const f = plain(doc);
  return {
    path: f.path, language: f.language, kind: f.kind, sizeBytes: f.sizeBytes, lines: f.lines, analysable: f.analysable,
    sensitive: f.sensitive, isBinary: f.isBinary, contentScanned: f.contentScanned, skipReason: f.skipReason || null,
  };
}

module.exports = { repositoryPublic, jobPublic, analysisPublic, filePublic };
