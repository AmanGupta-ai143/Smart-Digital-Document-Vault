"use strict";

function detectChanges({ previousFiles = [], currentFiles = [], previousSymbols = [], currentSymbols = [] }) {
  const prevMap = new Map(previousFiles.map((f) => [f.path, f]));
  const currMap = new Map(currentFiles.map((f) => [f.path, f]));
  const changedFiles = [];

  for (const [p, f] of currMap.entries()) {
    if (!prevMap.has(p)) {
      changedFiles.push({ path: p, status: "added" });
    } else if (prevMap.get(p).hash && f.hash && prevMap.get(p).hash !== f.hash) {
      changedFiles.push({ path: p, status: "modified" });
    }
  }
  for (const p of prevMap.keys()) {
    if (!currMap.has(p)) changedFiles.push({ path: p, status: "deleted" });
  }

  const prevSymSet = new Set(previousSymbols.map((s) => `${s.file}:${s.name}`));
  const currSymSet = new Set(currentSymbols.map((s) => `${s.file}:${s.name}`));
  const changedSymbols = [];
  for (const s of currSymSet) if (!prevSymSet.has(s)) changedSymbols.push(s);
  for (const s of prevSymSet) if (!currSymSet.has(s)) changedSymbols.push(s);

  return { changedFiles, changedSymbols };
}

function analyzeImpact({ changedFiles = [] }) {
  const sections = new Set();
  const affectedModules = new Set();
  for (const f of changedFiles) {
    const p = f.path.toLowerCase();
    affectedModules.add(f.path.split("/").slice(0, 2).join("/"));
    if (/route|api|endpoint|controller/.test(p)) sections.add("api");
    if (/model|schema|db|migration/.test(p)) sections.add("database");
    if (/auth|security|middleware|token/.test(p)) sections.add("security");
    if (/server|app|index|main|package\.json/.test(p)) sections.add("architecture");
    if (/readme|install|setup|env/.test(p)) sections.add("installation");
  }
  if (changedFiles.length > 0 && sections.size === 0) sections.add("overview");
  return {
    impactSummary: [...sections],
    affectedModules: [...affectedModules],
  };
}

module.exports = { detectChanges, analyzeImpact };
