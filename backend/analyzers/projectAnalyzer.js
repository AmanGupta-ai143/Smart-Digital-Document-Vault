"use strict";
const path = require("path").posix;
const { builtinModules } = require("module");
const { analyzeFile } = require("./jsAnalyzer");

/**
 * Project-level analysis: runs the file analyser over every analysable file, then connects the results
 * (resolved imports, route prefixes, dependencies, import cycles). Pure function of its input; no I/O.
 */
const BUILTINS = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
const RESOLVE_EXT = [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".json"];
const AUTH_MIDDLEWARE = /^(requireAuth|requireAuthentication|authenticate\w*|authMiddleware|isAuthenticated|ensureAuth\w*|protect|verifyToken|verifyJWT|jwtAuth|checkAuth|passport\.authenticate)(\(\))?$/i;
const MAX_CYCLES = 20;

const FRAMEWORKS = {
  express: "Express", react: "React", "react-dom": "React", vite: "Vite", mongoose: "Mongoose", tailwindcss: "Tailwind CSS", next: "Next.js",
  vue: "Vue", "@angular/core": "Angular", svelte: "Svelte", fastify: "Fastify", koa: "Koa", "@nestjs/core": "NestJS", jest: "Jest", vitest: "Vitest",
  mocha: "Mocha", typescript: "TypeScript", webpack: "Webpack", "react-router-dom": "React Router", "@google/genai": "Google Gemini SDK",
};
const PACKAGE_MANAGERS = { "package-lock.json": "npm", "yarn.lock": "Yarn", "pnpm-lock.yaml": "pnpm", "requirements.txt": "pip", "pom.xml": "Maven", "go.mod": "Go modules", Gemfile: "Bundler", "composer.json": "Composer", "Cargo.toml": "Cargo" };

function packageName(source) {
  if (source.startsWith("@")) return source.split("/").slice(0, 2).join("/");
  return source.split("/")[0];
}

function resolveInternal(fromFile, source, fileSet) {
  const base = path.normalize(path.join(path.dirname(fromFile), source));
  const candidates = [base, ...RESOLVE_EXT.map((e) => base + e), ...RESOLVE_EXT.map((e) => path.join(base, `index${e}`))];
  return candidates.find((c) => fileSet.has(c)) || null;
}

const joinPath = (...parts) => {
  const joined = `/${parts.filter(Boolean).join("/")}`.replace(/\/{2,}/g, "/");
  return joined.length > 1 ? joined.replace(/\/$/, "") : joined;
};

function nearestManifest(file, manifests) {
  let best = null;
  for (const m of manifests) {
    const dir = path.dirname(m.path);
    if ((dir === "." || file.startsWith(`${dir}/`)) && (!best || dir.length > path.dirname(best.path).length)) best = m;
  }
  return best;
}

const SECRETISH_LINE = /[\w-]*(secret|token|passw(or)?d|api[_-]?key|private[_-]?key|access[_-]?key|auth[_-]?key)[\w-]*\s*[:=]\s*\S+/i;

/** First README.md closest to the root, cleaned and capped. Used only as untrusted context for documentation. */
function readmeExcerpt(files, contents) {
  const candidates = files.filter((f) => /^readme\.(md|markdown)$/i.test(path.basename(f.path)) && contents.has(f.path)).sort((a, b) => a.path.split("/").length - b.path.split("/").length);
  if (!candidates.length) return null;
  const text = contents.get(candidates[0].path)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .split("\n")
    .filter((line) => !SECRETISH_LINE.test(line))
    .join("\n")
    .trim();
  return text ? { path: candidates[0].path, text: text.slice(0, 6000) } : null;
}

const isTestFile = (p) => /(^|\/)(tests?|__tests__)\//.test(p) || /\.(test|spec)\.[jt]sx?$/.test(p);

/**
 * @param {{files: object[], contents: Map<string,string>, checkpoint?: ()=>Promise<void>}} input
 */
async function analyzeProject({ files, contents, checkpoint }) {
  const fileSet = new Set(files.map((f) => f.path));
  const facts = new Map();
  const status = { parsed: 0, partial: 0, failed: 0, notAnalysed: 0, skipped: 0 };
  const fileResults = new Map();

  let n = 0;
  for (const f of files) {
    const res = { parseStatus: "not_analysed", syntaxErrors: 0, imports: [], exports: [], envVars: [], symbolCount: 0 };
    fileResults.set(f.path, res);
    if (!f.analysable) { status.notAnalysed++; continue; }
    const text = contents.get(f.path);
    if (text === undefined) { res.parseStatus = "skipped"; status.skipped++; continue; }
    try {
      const fx = analyzeFile(f.path, text);
      facts.set(f.path, fx);
      res.parseStatus = fx.parseStatus;
      res.syntaxErrors = fx.syntaxErrors;
      status[fx.parseStatus]++;
    } catch {
      res.parseStatus = "failed";
      status.failed++;
    }
    if (checkpoint && ++n % 40 === 0) await checkpoint();
  }

  // ---- imports: classify and resolve ----
  const manifests = [];
  for (const f of files) {
    if (path.basename(f.path) !== "package.json" || !contents.has(f.path)) continue;
    try { manifests.push({ path: f.path, json: JSON.parse(contents.get(f.path)) }); } catch { /* an unreadable manifest is reported through coverage below */ }
  }

  const edges = []; // internal file -> file
  const packageUsers = new Map(); // manifest path -> Map(package -> Set(files))
  const unresolvedInternal = [];
  const declaredFor = (file) => {
    const names = new Set();
    for (const m of manifests) {
      const dir = path.dirname(m.path);
      if (dir === "." || file.startsWith(`${dir}/`)) ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].forEach((k) => Object.keys(m.json[k] || {}).forEach((d) => names.add(d)));
    }
    return names;
  };
  const undeclared = new Map(); // package -> Set(files)

  for (const [file, fx] of facts) {
    const res = fileResults.get(file);
    const manifest = nearestManifest(file, manifests);
    const declared = declaredFor(file);
    for (const imp of fx.imports) {
      let kind;
      let resolved = null;
      if (imp.source.startsWith(".") || imp.source.startsWith("/")) {
        kind = "internal";
        resolved = imp.source.startsWith(".") ? resolveInternal(file, imp.source, fileSet) : null;
        if (resolved) edges.push({ from: file, to: resolved });
        else unresolvedInternal.push({ file, source: imp.source });
      } else if (BUILTINS.has(imp.source) || BUILTINS.has(packageName(imp.source))) {
        kind = "builtin";
      } else {
        kind = "package";
        const pkg = packageName(imp.source);
        if (manifest) {
          if (!packageUsers.has(manifest.path)) packageUsers.set(manifest.path, new Map());
          const users = packageUsers.get(manifest.path);
          if (!users.has(pkg)) users.set(pkg, new Set());
          users.get(pkg).add(file);
        }
        if (!declared.has(pkg) && !/^[@~#]\//.test(imp.source) && !imp.source.startsWith("@/")) {
          if (!undeclared.has(pkg)) undeclared.set(pkg, new Set());
          undeclared.get(pkg).add(file);
        }
      }
      res.imports.push({ source: imp.source, kind, resolved, names: imp.names, via: imp.kind });
    }
    res.imports = res.imports.slice(0, 80);
    res.exports = [...fx.exportedNames].slice(0, 60);
    res.envVars = [...fx.envVars].slice(0, 30);
  }

  // ---- symbols ----
  const symbols = [];
  const symbolIndex = new Map(); // file -> Map(name -> symbol)
  for (const [file, fx] of facts) {
    const byName = new Map();
    for (const s of fx.symbols) { symbols.push(s); byName.set(s.name, s); }
    symbolIndex.set(file, byName);
  }
  const importTarget = (file, localName) => {
    const b = facts.get(file)?.bindings.get(localName);
    if (!b || !b.source.startsWith(".")) return null;
    const resolved = resolveInternal(file, b.source, fileSet);
    return resolved ? { file: resolved, name: b.imported === "default" ? facts.get(resolved)?.defaultExport || "default" : b.imported } : null;
  };
  for (const s of symbols) {
    if (s.type === "function") {
      const rel = [];
      for (const callee of s.calls || []) {
        const local = symbolIndex.get(s.file)?.get(callee);
        if (local && local !== s) rel.push({ name: callee, file: s.file });
        else { const t = importTarget(s.file, callee); if (t && symbolIndex.get(t.file)?.has(t.name)) rel.push({ name: t.name, file: t.file }); }
      }
      s.relatedTo = rel.slice(0, 30);
    } else if (s.type === "component") {
      const rel = [];
      for (const tag of s.renders || []) {
        const local = symbolIndex.get(s.file)?.get(tag);
        if (local) rel.push({ name: tag, file: s.file });
        else { const t = importTarget(s.file, tag); if (t) rel.push({ name: t.name === "default" ? tag : t.name, file: t.file }); }
      }
      s.relatedTo = rel;
    }
  }

  // ---- mongoose models ----
  const modelFiles = new Set();
  for (const [file, fx] of facts) {
    for (const m of fx.models) {
      const schema = m.schemaVar ? fx.schemas.get(m.schemaVar) : null;
      modelFiles.add(file);
      symbols.push({
        type: "model", name: m.name, file, line: m.line, endLine: m.endLine, exported: true, doc: null,
        schemaResolved: !!schema, fields: schema?.fields.slice(0, 200) || [], indexes: schema?.indexes || [], options: schema?.options || {},
        hooks: schema?.hooks || [], methods: schema?.methods || [], refs: [...new Set((schema?.fields || []).filter((x) => x.ref).map((x) => x.ref))],
      });
    }
  }

  // ---- express routes: connect mounts ----
  const routerFiles = new Set([...facts].filter(([, fx]) => fx.routes.some((r) => fx.routerVars.has(r.routerVar))).map(([file]) => file));
  const inbound = new Map(); // router file -> [{ from, prefix, middleware }]
  for (const [file, fx] of facts) {
    for (const m of fx.mounts) {
      const target = resolveInternal(file, m.target, fileSet);
      if (!target) continue;
      if (routerFiles.has(target)) {
        if (!inbound.has(target)) inbound.set(target, []);
        inbound.get(target).push({ from: file, prefix: m.prefix, middleware: m.middleware });
      } else if (m.middleware.length === 0 && !m.prefix) {
        fx.routerUses.push({ routerVar: m.routerVar, path: null, middleware: [m.targetName || "?"], line: m.line, pos: m.pos }); // it was middleware, not a router
      }
    }
  }
  const prefixesFor = (file, seen = new Set()) => {
    if (seen.has(file)) return [{ prefix: "", via: [], mounted: false }];
    const ins = inbound.get(file);
    if (!ins) return [{ prefix: "", via: [], mounted: false }];
    const out = [];
    for (const i of ins) {
      const parentFx = facts.get(i.from);
      const parentUses = (parentFx?.routerUses || []).filter((u) => u.routerVar && u.pos < (parentFx.mounts.find((m) => m.target && resolveInternal(i.from, m.target, fileSet) === file)?.pos ?? Infinity)).flatMap((u) => u.middleware);
      for (const up of prefixesFor(i.from, new Set([...seen, file]))) {
        out.push({ prefix: joinPath(up.prefix, i.prefix), via: [...up.via, ...parentUses, ...i.middleware], mounted: true });
      }
    }
    return out.length ? out : [{ prefix: "", via: [], mounted: false }];
  };

  for (const [file, fx] of facts) {
    const bases = prefixesFor(file);
    for (const r of fx.routes) {
      const isApp = fx.appVars.has(r.routerVar);
      const useBefore = fx.routerUses.filter((u) => u.routerVar === r.routerVar && u.pos < r.pos).flatMap((u) => u.middleware);
      for (const b of isApp ? [{ prefix: "", via: [], mounted: true }] : bases) {
        const chain = [...b.via, ...useBefore, ...r.middleware];
        const authVia = chain.find((m) => AUTH_MIDDLEWARE.test(m));
        symbols.push({
          type: "route", name: `${r.method} ${joinPath(b.prefix, r.path)}`, file, line: r.line, endLine: r.line, exported: false, doc: null,
          method: r.method, path: r.path, fullPath: joinPath(b.prefix, r.path), mounted: b.mounted, middleware: chain, validators: r.validators,
          handler: r.handler, auth: authVia ? "required" : "none-detected", authVia: authVia || null,
        });
      }
    }
  }

  // Symbols per file, counting routes and models as well as functions, classes and components.
  for (const s of symbols) { const r = fileResults.get(s.file); if (r) r.symbolCount += 1; }

  // ---- dependencies ----
  const dependencies = [];
  for (const m of manifests) {
    const scripts = Object.values(m.json.scripts || {}).join(" ");
    const users = packageUsers.get(m.path) || new Map();
    for (const [depType, key] of [["dependencies", "dependencies"], ["devDependencies", "devDependencies"], ["optionalDependencies", "optionalDependencies"]]) {
      for (const [name, version] of Object.entries(m.json[key] || {})) {
        const usedBy = users.get(name)?.size || 0;
        let used = usedBy > 0;
        let reason = used ? null : "Not imported in any analysed file; it may be used by tooling or configuration.";
        if (!used && new RegExp(`(^|[\\s/])${name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(\\s|$)`).test(scripts)) { used = true; reason = "Run by a package script."; }
        if (!used && name.startsWith("@types/") && users.has(name.slice(7).replace("__", "/"))) { used = true; reason = "Type definitions for a package that is used."; }
        dependencies.push({ manifestPath: m.path, name, version: String(version), depType, usedBy, status: used ? "used" : "possibly-unused", reason: used && usedBy === 0 ? reason : used ? null : reason });
      }
    }
  }

  // ---- import cycles (Tarjan) ----
  const adj = new Map();
  for (const { from, to } of edges) { if (!adj.has(from)) adj.set(from, new Set()); adj.get(from).add(to); }
  let index = 0;
  const idx = new Map(); const low = new Map(); const stack = []; const onStack = new Set(); const cycles = [];
  const strong = (v) => {
    idx.set(v, index); low.set(v, index); index++; stack.push(v); onStack.add(v);
    for (const w of adj.get(v) || []) {
      if (!idx.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const comp = [];
      let w;
      do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1 || adj.get(v)?.has(v)) cycles.push(comp.sort());
    }
  };
  for (const v of adj.keys()) if (!idx.has(v)) strong(v);

  // ---- project-level insights ----
  const declaredAll = new Set(manifests.flatMap((m) => ["dependencies", "devDependencies"].flatMap((k) => Object.keys(m.json[k] || {}))));
  const frameworks = [...new Set([...declaredAll].map((d) => FRAMEWORKS[d]).filter(Boolean))];
  const packageManagers = [...new Set(files.map((f) => PACKAGE_MANAGERS[path.basename(f.path)]).filter(Boolean))];

  const entryPoints = [];
  const addEntry = (p, reason) => { if (fileSet.has(p) && !entryPoints.some((e) => e.path === p)) entryPoints.push({ path: p, reason }); };
  for (const m of manifests) {
    const dir = path.dirname(m.path);
    const rel = (p) => path.normalize(dir === "." ? p : path.join(dir, p));
    if (m.json.main) addEntry(rel(m.json.main), 'package.json "main"');
    for (const key of ["start", "dev"]) {
      const hit = /\bnode\s+(?:--?\S+\s+)*(\S+\.(?:c|m)?js)\b/.exec(m.json.scripts?.[key] || "");
      if (hit) addEntry(rel(hit[1]), `package.json script "${key}"`);
    }
  }
  for (const [file, fx] of facts) if (fx.listens && fx.appVars.size) addEntry(file, "starts an Express server");
  for (const f of files) if (/(^|\/)src\/main\.(jsx?|tsx?)$/.test(f.path)) addEntry(f.path, "conventional front-end entry");

  const roles = new Map();
  const addRole = (file, role) => { if (!roles.has(file)) roles.set(file, new Set()); roles.get(file).add(role); };
  for (const s of symbols) { if (s.type === "component") addRole(s.file, "frontend"); if (s.type === "route") addRole(s.file, "api"); if (s.type === "model") addRole(s.file, "database"); }
  for (const f of files) { if (isTestFile(f.path)) addRole(f.path, "testing"); else if (f.kind === "docs") addRole(f.path, "documentation"); else if (f.kind === "config") addRole(f.path, "configuration"); }
  const dirRoles = new Map();
  for (const [file, rs] of roles) {
    const parts = path.dirname(file).split("/").filter((p) => p !== ".");
    for (let depth = 1; depth <= Math.min(parts.length, 3); depth++) {
      const dir = parts.slice(0, depth).join("/");
      if (!dirRoles.has(dir)) dirRoles.set(dir, new Map());
      for (const r of rs) dirRoles.get(dir).set(r, (dirRoles.get(dir).get(r) || 0) + 1);
    }
  }
  const directories = [...dirRoles].map(([dir, m]) => ({ path: dir, roles: [...m].map(([role, count]) => ({ role, files: count })) })).sort((a, b) => a.path.localeCompare(b.path)).slice(0, 80);

  const envVars = [...new Set([...facts.values()].flatMap((fx) => [...fx.envVars]))].sort();
  const count = (t) => symbols.filter((s) => s.type === t).length;

  return {
    fileResults,
    symbols,
    dependencies,
    insights: {
      coverage: { ...status, analysable: files.filter((f) => f.analysable).length, manifests: manifests.length },
      counts: { functions: count("function"), classes: count("class"), components: count("component"), routes: count("route"), models: count("model"), dependencies: dependencies.length, internalImports: edges.length },
      frameworks, packageManagers, entryPoints, envVars, directories,
      manifests: manifests.map((m) => ({
        path: m.path, name: m.json.name || null, version: m.json.version || null, description: m.json.description ? String(m.json.description).slice(0, 300) : null,
        main: m.json.main || null, engines: m.json.engines || null, scripts: Object.fromEntries(Object.entries(m.json.scripts || {}).slice(0, 30).map(([k, v]) => [k, String(v).slice(0, 200)])),
      })),
      readme: readmeExcerpt(files, contents),
      cycles: cycles.slice(0, MAX_CYCLES), cycleCount: cycles.length,
      undeclaredPackages: [...undeclared].map(([name, fs]) => ({ name, files: fs.size })).sort((a, b) => b.files - a.files).slice(0, 30),
      unresolvedImports: unresolvedInternal.length,
      notes: [
        "Structure is read from the syntax tree; code is never executed.",
        "Routes are detected for Express (router.get/post/..., router.route, app.use mounts). Other frameworks are not analysed.",
        "Authentication is detected by middleware name; custom-named checks may be reported as 'none detected'.",
        "Database models are detected for Mongoose schemas.",
        "Relationships between functions are name-based and can miss dynamic calls.",
      ],
    },
  };
}

module.exports = { analyzeProject, AUTH_MIDDLEWARE };
