"use strict";
/** Pure Mermaid builders over stored analysis facts. Nothing is inferred beyond those facts. */
const MAX_EDGES = 80;
const MAX_MODELS = 30;
const text = (s) => String(s).replace(/["<>`{}|\[\]\n\r]/g, " ").slice(0, 90);
const word = (s) => String(s).replace(/\W/g, "_").slice(0, 60) || "_";

function flow(pairs, direction = "LR") {
  const ids = new Map();
  const node = (label) => {
    if (!ids.has(label)) ids.set(label, `n${ids.size}`);
    return `${ids.get(label)}["${text(label)}"]`;
  };
  return [`flowchart ${direction}`, ...pairs.map(([a, b]) => `  ${node(a)} --> ${node(b)}`)].join("\n");
}

const result = (pairs, total, sources, extra = {}) =>
  pairs.length
    ? {
        mermaid: flow(pairs, extra.direction || "LR"),
        shown: pairs.length,
        total,
        sources: [...new Set(sources)].slice(0, 100),
        ...extra,
      }
    : null;

function detectCircularDependencies(files) {
  const adj = new Map();
  for (const f of files) {
    const deps = [];
    for (const i of f.imports || []) {
      if (i.kind === "internal" && i.resolved) deps.push(i.resolved);
    }
    adj.set(f.path, deps);
  }
  const visited = new Set();
  const stack = new Set();
  const cycles = [];
  const dfs = (node, trail) => {
    if (cycles.length >= 20) return;
    visited.add(node);
    stack.add(node);
    for (const next of adj.get(node) || []) {
      if (!visited.has(next)) {
        dfs(next, [...trail, next]);
      } else if (stack.has(next)) {
        const idx = trail.indexOf(next);
        if (idx !== -1) cycles.push(trail.slice(idx).concat(next));
      }
    }
    stack.delete(node);
  };
  for (const f of files) {
    if (!visited.has(f.path)) dfs(f.path, [f.path]);
  }
  return cycles;
}

function dependencyGraph(files) {
  const edges = new Map();
  for (const f of files) {
    for (const i of f.imports || []) {
      if (i.kind === "internal" && i.resolved) {
        edges.set(`${f.path}\n${i.resolved}`, [f.path, i.resolved]);
      }
    }
  }
  const all = [...edges.values()];
  const shown = all.slice(0, MAX_EDGES);
  const circularDependencies = detectCircularDependencies(files);
  return result(shown, all.length, shown.flat(), { circularDependencies });
}

function systemArchitecture({ files = [], symbols = [] }) {
  const hasFrontend = files.some((f) => /\.(jsx|tsx)$/i.test(f.path) || /(^|\/)(pages|components|src)\//i.test(f.path));
  const hasBackend = files.some((f) => /(^|\/)(routes|controllers|server\.js|app\.js)/i.test(f.path));
  const hasAuth = files.some((f) => /auth/i.test(f.path));
  const hasServices = files.some((f) => /(^|\/)services\//i.test(f.path));
  const hasDb = symbols.some((s) => s.type === "model") || files.some((f) => /(^|\/)models\//i.test(f.path));
  const hasAi = files.some((f) => (f.imports || []).some((i) => /@google\/genai|openai|anthropic|gemini/i.test(i.source || "")));

  const pairs = [];
  const sources = [];
  if (hasFrontend && hasBackend) pairs.push(["Frontend Application", "Backend API"]);
  if (hasBackend && hasAuth) pairs.push(["Backend API", "Authentication"]);
  if (hasBackend && hasServices) pairs.push(["Backend API", "Business Services"]);
  if (hasServices && hasDb) pairs.push(["Business Services", "Database"]);
  else if (hasBackend && hasDb) pairs.push(["Backend API", "Database"]);
  if (hasServices && hasAi) pairs.push(["Business Services", "External AI Service"]);
  else if (hasBackend && hasAi) pairs.push(["Backend API", "External AI Service"]);

  for (const f of files) {
    if (/(server|app|auth|models|services|pages)\//i.test(f.path) || /(server|app)\.js$/i.test(f.path)) {
      sources.push(f.path);
    }
  }
  return result(pairs, pairs.length, sources, { direction: "TD" });
}

function frontendArchitecture({ files = [] }) {
  const feFiles = files.filter((f) =>
    /\.(jsx|tsx|vue|svelte)$/i.test(f.path) || /(^|\/)(pages|components|hooks|context|layouts|api)\//i.test(f.path)
  );
  const feSet = new Set(feFiles.map((f) => f.path));
  const pairs = [];
  for (const f of feFiles) {
    for (const i of f.imports || []) {
      if (i.kind === "internal" && i.resolved && feSet.has(i.resolved)) {
        pairs.push([f.path, i.resolved]);
      }
    }
  }
  const shown = pairs.slice(0, MAX_EDGES);
  return result(shown, pairs.length, shown.flat());
}

function backendArchitecture({ files = [] }) {
  const beFiles = files.filter((f) =>
    /(^|\/)(routes|controllers|middleware|services|models|config|workers)\//i.test(f.path) || /(server|app)\.js$/i.test(f.path)
  );
  const beSet = new Set(beFiles.map((f) => f.path));
  const pairs = [];
  for (const f of beFiles) {
    for (const i of f.imports || []) {
      if (i.kind === "internal" && i.resolved && beSet.has(i.resolved)) {
        pairs.push([f.path, i.resolved]);
      }
    }
  }
  const shown = pairs.slice(0, MAX_EDGES);
  return result(shown, pairs.length, shown.flat());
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
    for (const f of fields) {
      if (f.ref && names.has(f.ref)) {
        lines.push(`  ${word(m.name)} ${f.array || f.isArray ? "}o--o{" : "}o--||"} ${word(f.ref)} : "${text(f.name)}"`);
      }
    }
  }
  return { mermaid: lines.join("\n"), shown: shown.length, total: models.length, sources: [...new Set(shown.map((m) => m.file))] };
}

function validateDiagram(diagram, { files = [] } = {}) {
  if (!diagram || !diagram.mermaid) {
    return { validationStatus: "insufficient", validationErrors: ["Insufficient source information to generate this relationship."] };
  }
  const errors = [];
  const fileSet = new Set(files.map((f) => f.path));
  const firstLine = diagram.mermaid.trim().split("\n")[0] || "";
  if (!/^(flowchart|graph|erDiagram|sequenceDiagram)\b/.test(firstLine)) {
    errors.push("Invalid Mermaid diagram header.");
  }
  for (const src of diagram.sources || []) {
    if (src && !fileSet.has(src)) {
      errors.push(`Referenced source file not found in analysis: ${src}`);
    }
  }
  return {
    validationStatus: errors.length === 0 ? "valid" : "partial",
    validationErrors: errors,
  };
}

function buildDiagrams({ files = [], symbols = [] }) {
  const routes = symbols.filter((s) => s.type === "route");
  const models = symbols.filter((s) => s.type === "model");
  const raw = {
    system: systemArchitecture({ files, symbols }),
    frontend: frontendArchitecture({ files }),
    backend: backendArchitecture({ files }),
    api: apiFlow(routes),
    database: erDiagram(models),
    dependencies: dependencyGraph(files),
  };
  const validation = {};
  for (const [k, d] of Object.entries(raw)) {
    validation[k] = validateDiagram(d, { files });
  }
  return { ...raw, validation };
}

module.exports = { buildDiagrams, validateDiagram, detectCircularDependencies };
