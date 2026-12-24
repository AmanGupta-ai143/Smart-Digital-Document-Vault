"use strict";
/** Pure Mermaid builders over stored analysis facts. Nothing is inferred beyond those facts. */
const MAX_EDGES = 80;
const MAX_MODELS = 30;
const text = (s) => String(s).replace(/["<>`{}|\[\]\n\r]/g, " ").slice(0, 90);
const word = (s) => String(s).replace(/\W/g, "_").slice(0, 60) || "_";

function flow(pairs) {
  const ids = new Map();
  const node = (label) => {
    if (!ids.has(label)) ids.set(label, `n${ids.size}`);
    return `${ids.get(label)}["${text(label)}"]`;
  };
  return ["flowchart LR", ...pairs.map(([a, b]) => `  ${node(a)} --> ${node(b)}`)].join("\n");
}

const result = (pairs, total, sources) =>
  pairs.length ? { mermaid: flow(pairs), shown: pairs.length, total, sources: [...new Set(sources)].slice(0, 100) } : null;

function dependencyGraph(files) {
  const edges = new Map();
  for (const f of files)
    for (const i of f.imports || [])
      if (i.kind === "internal" && i.resolved) edges.set(`${f.path}\n${i.resolved}`, [f.path, i.resolved]);
  const all = [...edges.values()];
  const shown = all.slice(0, MAX_EDGES);
  return result(shown, all.length, shown.flat());
}

function apiFlow(routes) {
  const shown = routes.slice(0, 40);
  const pairs = [];
  for (const r of shown) {
    const d = r.details || {};
    const chain = [r.name, ...(d.middleware || []), ...(d.handler ? [`${d.handler} (${r.file})`] : [r.file])];
    for (let i = 1; i < chain.length; i++) pairs.push([chain[i - 1], chain[i]]);
  }
  const out = result(pairs, routes.length, shown.map((r) => r.file));
  return out && { ...out, shown: shown.length };
}

function erDiagram(models) {
  if (!models.length) return null;
  const shown = models.slice(0, MAX_MODELS);
  const names = new Set(shown.map((m) => m.name));
  const lines = ["erDiagram"];
  for (const m of shown) {
    const fields = m.details?.fields || [];
    lines.push(`  ${word(m.name)} {`);
    for (const f of fields.slice(0, 25)) if (f.name) lines.push(`    ${word(f.type || "unknown")} ${word(f.name)}`);
    lines.push("  }");
    for (const f of fields)
      if (f.ref && names.has(f.ref)) lines.push(`  ${word(m.name)} ${f.array || f.isArray ? "}o--o{" : "}o--||"} ${word(f.ref)} : "${text(f.name)}"`);
  }
  return { mermaid: lines.join("\n"), shown: shown.length, total: models.length, sources: [...new Set(shown.map((m) => m.file))] };
}

function buildDiagrams({ files = [], symbols = [] }) {
  return {
    dependencies: dependencyGraph(files),
    api: apiFlow(symbols.filter((s) => s.type === "route")),
    database: erDiagram(symbols.filter((s) => s.type === "model")),
  };
}
module.exports = { buildDiagrams };
