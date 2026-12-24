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
    result: j.result ? { generated: j.result.generated || [], failed: j.result.failed || [], totalFiles: j.result.totalFiles } : null,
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
    insights: a.insights ? { ...a.insights, readme: undefined } : null, // the README excerpt stays on the server
    completedAt: a.completedAt,
  };
}

function filePublic(doc) {
  const f = plain(doc);
  return {
    path: f.path, language: f.language, kind: f.kind, sizeBytes: f.sizeBytes, lines: f.lines, analysable: f.analysable,
    sensitive: f.sensitive, isBinary: f.isBinary, contentScanned: f.contentScanned, skipReason: f.skipReason || null,
    parseStatus: f.parseStatus || "not_analysed", symbolCount: f.symbolCount || 0, imports: f.imports, exports: f.exports, envVars: f.envVars,
  };
}

/** A generated document. `proposal` is a newer AI draft waiting for approval; `outdated` means the code changed since. */
function docPublic(doc, { outdated = false, withContent = true } = {}) {
  const d = plain(doc);
  return {
    type: d.type, title: d.title, contentStatus: d.contentStatus, version: d.version, outdated,
    sourceRevision: d.sourceRevision, model: d.model || null, sources: d.sources || [], warnings: d.warnings || [],
    generatedAt: d.generatedAt, editedAt: d.editedAt, verifiedAt: d.verifiedAt, updatedAt: d.updatedAt,
    ...(withContent ? { content: d.content } : {}),
    proposal: d.proposal?.content ? { ...(withContent ? { content: d.proposal.content } : {}), sources: d.proposal.sources || [], warnings: d.proposal.warnings || [], sourceRevision: d.proposal.sourceRevision, generatedAt: d.proposal.generatedAt } : null,
  };
}

function versionPublic(doc, { withContent = false } = {}) {
  const v = plain(doc);
  return { version: v.version, contentStatus: v.contentStatus, author: v.author, summary: v.summary || null, sourceRevision: v.sourceRevision, createdAt: v.createdAt, ...(withContent ? { content: v.content } : {}) };
}

function symbolPublic(doc) {
  const s = plain(doc);
  return { _id: s._id, type: s.type, name: s.name, file: s.file, line: s.line, endLine: s.endLine, exported: !!s.exported, doc: s.doc || null, relatedTo: s.relatedTo || [], details: s.details || {} };
}

function dependencyPublic(doc) {
  const d = plain(doc);
  return { _id: d._id, manifestPath: d.manifestPath, name: d.name, version: d.version, depType: d.depType, usedBy: d.usedBy, status: d.status, reason: d.reason || null };
}

module.exports = { repositoryPublic, jobPublic, analysisPublic, filePublic, symbolPublic, dependencyPublic, docPublic, versionPublic };
