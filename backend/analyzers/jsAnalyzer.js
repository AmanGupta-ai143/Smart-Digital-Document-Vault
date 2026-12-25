"use strict";

function analyzeFile(filePath, content = "") {
  const symbols = [];
  const imports = [];
  const lines = String(content).split(/\r?\n/);

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const importMatch = line.match(/(?:import\s+.*?\s+from\s+|require\()\s*['"]([^'"]+)['"]/);
    if (importMatch) {
      const source = importMatch[1];
      imports.push({ source, kind: source.startsWith(".") ? "internal" : "external" });
    }
    const fnMatch = line.match(/(?:function\s+|const\s+|let\s+)([a-zA-Z0-9_]+)\s*(?:=\s*(?:async\s*)?\(|\()/);
    if (fnMatch) {
      symbols.push({ type: "function", name: fnMatch[1], file: filePath, line: lineNum, details: {} });
    }
  });

  return { path: filePath, symbols, imports };
}

module.exports = { analyzeFile };
