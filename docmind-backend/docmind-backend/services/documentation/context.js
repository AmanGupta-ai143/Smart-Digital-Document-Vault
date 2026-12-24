"use strict";
const CodeFile = require("../../models/CodeFile");
const CodeSymbol = require("../../models/CodeSymbol");
const Dependency = require("../../models/Dependency");

const isTest = (p) => /(^|\/)(tests?|__tests__)\//.test(p) || /\.(test|spec)\.[jt]sx?$/.test(p);
const isCi = (p) => /(^|\/)\.github\/workflows\//.test(p) || /(^|\/)(\.gitlab-ci\.yml|Dockerfile|docker-compose\.ya?ml|render\.yaml|vercel\.json)$/.test(p);

/** Everything the generators know about a project: facts read from the code, never source text. */
async function loadContext({ project, repository, analysis }) {
  const filter = { ownerId: analysis.ownerId, projectId: analysis.projectId, analysisId: analysis._id };
  const [files, symbols, dependencies] = await Promise.all([CodeFile.find(filter).lean(), CodeSymbol.find(filter).lean(), Dependency.find(filter).lean()]);
  return buildContext({ project, repository, analysis, files, symbols, dependencies });
}

/** Pure part of loadContext: arranges stored rows into what the generators read. */
function buildContext({ project, repository, analysis, files, symbols, dependencies }) {

  const routes = symbols.filter((s) => s.type === "route").map((s) => ({ key: s.name, file: s.file, line: s.line, ...s.details }));
  const models = symbols.filter((s) => s.type === "model").map((s) => ({ name: s.name, file: s.file, line: s.line, ...s.details }));
  const code = symbols.filter((s) => ["function", "class", "component"].includes(s.type));

  // Folder-to-folder import counts, for the architecture section.
  const folder = (p) => p.split("/").slice(0, Math.min(2, Math.max(1, p.split("/").length - 1))).join("/") || ".";
  const folderEdges = new Map();
  for (const f of files) for (const i of f.imports || []) {
    if (i.kind !== "internal" || !i.resolved) continue;
    const a = folder(f.path); const b = folder(i.resolved);
    if (a !== b) folderEdges.set(`${a} -> ${b}`, (folderEdges.get(`${a} -> ${b}`) || 0) + 1);
  }

  return {
    project, revision: repository.revision, analysisId: analysis._id,
    insights: analysis.insights || {}, languages: analysis.languages || [],
    files, filePaths: new Set(files.map((f) => f.path)),
    routes, endpointKeys: new Set(routes.map((r) => r.key)), models, code, dependencies,
    testFiles: files.filter((f) => isTest(f.path)).map((f) => f.path),
    configFiles: files.filter((f) => f.kind === "config" && !f.sensitive).map((f) => f.path),
    ciFiles: files.filter((f) => isCi(f.path)).map((f) => f.path),
    folderEdges: [...folderEdges].map(([edge, count]) => ({ edge, count })).sort((x, y) => y.count - x.count).slice(0, 30),
  };
}

module.exports = { loadContext, buildContext };
