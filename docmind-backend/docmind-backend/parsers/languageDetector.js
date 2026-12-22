const path = require("path");

/**
 * File classification by name and extension. Adding a language means adding one row here; the
 * `analysable` set below says which languages have a code analyser today.
 */
const LANGUAGES = {
  JavaScript: [".js", ".mjs", ".cjs", ".jsx"],
  TypeScript: [".ts", ".tsx", ".mts", ".cts"],
  Python: [".py"],
  Java: [".java"],
  C: [".c", ".h"],
  "C++": [".cpp", ".cc", ".cxx", ".hpp", ".hh"],
  Go: [".go"],
  PHP: [".php"],
  Ruby: [".rb"],
  "C#": [".cs"],
  Kotlin: [".kt", ".kts"],
  Swift: [".swift"],
  Rust: [".rs"],
  Vue: [".vue"],
  Svelte: [".svelte"],
  HTML: [".html", ".htm"],
  CSS: [".css", ".scss", ".sass", ".less"],
  Shell: [".sh", ".bash", ".zsh"],
  SQL: [".sql"],
};

const DATA_LANGUAGES = {
  JSON: [".json", ".jsonc"],
  YAML: [".yml", ".yaml"],
  TOML: [".toml"],
  XML: [".xml"],
  Markdown: [".md", ".markdown", ".mdx"],
  Text: [".txt", ".rst"],
  CSV: [".csv", ".tsv"],
};

// Languages that have an analyser today. Extend as parsers are added.
const ANALYSABLE_LANGUAGES = new Set(["JavaScript", "TypeScript"]);

const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff", ".pdf", ".zip", ".gz", ".tar", ".tgz", ".7z", ".rar",
  ".exe", ".dll", ".so", ".dylib", ".class", ".jar", ".war", ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".mp3", ".mp4", ".mov", ".avi", ".webm", ".wav", ".bin", ".o", ".a", ".pyc", ".wasm", ".sqlite", ".db",
]);
const ASSET_EXTENSIONS = new Set([...BINARY_EXTENSIONS, ".svg"]);

const CONFIG_FILENAMES = new Set([
  "package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "tsconfig.json", "jsconfig.json", "dockerfile",
  "docker-compose.yml", "docker-compose.yaml", "makefile", ".gitignore", ".dockerignore", ".editorconfig", ".npmignore",
  "requirements.txt", "pyproject.toml", "pipfile", "go.mod", "go.sum", "pom.xml", "build.gradle", "gemfile", "composer.json",
  "cargo.toml", "vercel.json", "render.yaml", ".env.example", ".env.sample", ".env.template",
]);
const CONFIG_PATTERNS = [/^\.eslintrc/, /^\.prettierrc/, /^\.babelrc/, /^vite\.config\./, /^webpack\.config\./, /^tailwind\.config\./, /^jest\.config\./, /^next\.config\./];
const DOC_FILENAMES = /^(readme|license|licence|changelog|contributing|code_of_conduct|security)(\.|$)/i;

const EXT_TO_LANGUAGE = new Map();
for (const [lang, exts] of Object.entries(LANGUAGES)) exts.forEach((e) => EXT_TO_LANGUAGE.set(e, { language: lang, kind: "source" }));
for (const [lang, exts] of Object.entries(DATA_LANGUAGES)) {
  exts.forEach((e) => EXT_TO_LANGUAGE.set(e, { language: lang, kind: lang === "Markdown" || lang === "Text" ? "docs" : "data" }));
}

// Files that commonly hold secrets. Their contents are never read, hashed or sent to the AI;
// template files such as .env.example are fine because they contain no real values.
const SECRET_TEMPLATE = /^\.env\.(example|sample|template|dist)$/i;
function isSensitive(base) {
  const b = base.toLowerCase();
  if (SECRET_TEMPLATE.test(b)) return false;
  return (
    b === ".env" || b.startsWith(".env.") || b === ".npmrc" || b === ".htpasswd" || b === ".netrc" ||
    /\.(pem|key|p12|pfx|keystore|jks|ppk)$/.test(b) ||
    /^id_(rsa|dsa|ecdsa|ed25519)/.test(b) ||
    /^(service-?account|credentials?|secrets?)[^/]*\.(json|ya?ml)$/.test(b)
  );
}

/** @returns {{ext:string, language:string|null, kind:string, analysable:boolean, sensitive:boolean, binaryByExt:boolean}} */
function detectFile(filePath) {
  const base = path.posix.basename(filePath);
  const lower = base.toLowerCase();
  const ext = path.posix.extname(lower);
  const sensitive = isSensitive(base);
  const binaryByExt = BINARY_EXTENSIONS.has(ext);

  let language = null;
  let kind = "other";

  if (CONFIG_FILENAMES.has(lower) || CONFIG_PATTERNS.some((p) => p.test(lower))) {
    kind = "config";
    language = EXT_TO_LANGUAGE.get(ext)?.language || (lower === "dockerfile" ? "Dockerfile" : lower === "makefile" ? "Makefile" : null);
  } else if (DOC_FILENAMES.test(lower)) {
    kind = "docs";
    language = EXT_TO_LANGUAGE.get(ext)?.language || "Text";
  } else if (EXT_TO_LANGUAGE.has(ext)) {
    ({ language, kind } = EXT_TO_LANGUAGE.get(ext));
  } else if (ASSET_EXTENSIONS.has(ext)) {
    kind = "asset";
  }

  return { ext, language, kind, analysable: ANALYSABLE_LANGUAGES.has(language) && kind === "source", sensitive, binaryByExt };
}

module.exports = { detectFile, ANALYSABLE_LANGUAGES, LANGUAGES };
