const { analyzeProject } = require("../analyzers/projectAnalyzer");
const { detectFile } = require("../parsers/languageDetector");
const { buildContext } = require("../services/documentation/context");
const { toSymbolRow } = require("../workers/repositoryWorker");

/** A small but realistic project: Express API with auth, a Mongoose model, a React component, tests and scripts. */
const SAMPLE = {
  "package.json": JSON.stringify({ name: "shop", description: "A small shop API", main: "server.js", engines: { node: ">=18" }, scripts: { start: "node server.js", dev: "nodemon server.js", test: "jest" }, dependencies: { express: "^4.18.0", mongoose: "^8.0.0", lodash: "^4.0.0" }, devDependencies: { jest: "^29.0.0", nodemon: "^3.0.0" } }),
  "package-lock.json": "{}",
  "README.md": "# Shop\n\nA tiny online shop API.\n\nSECRET_KEY=abc123\n",
  "server.js": `const express = require("express");\nconst app = express();\nconst { requireAuth } = require("./middleware/auth");\napp.use("/api/auth", require("./routes/auth"));\napp.use("/api/items", requireAuth, require("./routes/items"));\napp.listen(process.env.PORT);\n`,
  "middleware/auth.js": `/** Checks the bearer token. */\nexports.requireAuth = function requireAuth(req, res, next) { next(); };\n`,
  "routes/auth.js": `const router = require("express").Router();\nconst { body } = require("express-validator");\n/** Signs a user in. */\nfunction login(req, res) { res.json({}); }\nrouter.post("/login", [body("email").isEmail(), body("password").notEmpty()], login);\nmodule.exports = router;\n`,
  "routes/items.js": `const router = require("express").Router();\nconst Item = require("../models/Item");\nrouter.get("/", list);\nrouter.get("/:id", one);\nasync function list(req, res) { res.json(await Item.find()); }\nasync function one(req, res) { res.json(await Item.findById(req.params.id)); }\nmodule.exports = router;\n`,
  "models/Item.js": `const mongoose = require("mongoose");\nconst schema = new mongoose.Schema({ name: { type: String, required: true, trim: true }, owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, price: Number }, { timestamps: true });\nschema.index({ owner: 1, name: 1 }, { unique: true });\nmodule.exports = mongoose.model("Item", schema);\n`,
  "models/User.js": `const mongoose = require("mongoose");\nmodule.exports = mongoose.model("User", new mongoose.Schema({ email: { type: String, unique: true } }));\n`,
  "client/src/App.jsx": `import React, { useState } from "react";\nimport Cart from "./Cart";\nexport default function App({ title }) { const [n, setN] = useState(0); return <Cart count={n} />; }\n`,
  "client/src/Cart.jsx": `export default function Cart({ count }) { return <p>{count}</p>; }\n`,
  "tests/items.test.js": `test("x", () => {});\n`,
  "vercel.json": "{}",
};

/** Runs the real analyser on a { path: text } project and returns what the documentation generators read. */
async function sampleContext(map = SAMPLE, overrides = {}) {
  const files = Object.keys(map).map((p) => ({ path: p, ...detectFile(p), sizeBytes: map[p].length, contentScanned: true }));
  const analysis = await analyzeProject({ files, contents: new Map(Object.entries(map)) });
  const ids = { ownerId: "64a000000000000000000001", projectId: "64b000000000000000000001", analysisId: "64c000000000000000000001" };
  const fileRows = files.map((f) => ({ ...f, ...(analysis.fileResults.get(f.path) || {}) }));
  const symbolRows = analysis.symbols.map((s, i) => ({ _id: `s${i}`, ...toSymbolRow(s, ids) }));
  return buildContext({
    project: { _id: ids.projectId, ownerId: ids.ownerId, name: "Shop" },
    repository: { revision: "abcdef1234567890abcdef" },
    analysis: { _id: ids.analysisId, ownerId: ids.ownerId, projectId: ids.projectId, insights: analysis.insights, languages: [{ name: "JavaScript", files: 9, lines: 80, analysable: true }, { name: "JSON", files: 2, lines: 4 }] },
    files: fileRows, symbols: symbolRows, dependencies: analysis.dependencies, ...overrides,
  });
}

/** A fake AI whose answers are chosen by the task in the prompt. `overrides` replaces any answer. */
function fakeAi(overrides = {}) {
  const calls = [];
  const answers = {
    "Write the project overview": { introduction: "Shop is a small online shop API.", purpose: "Lets customers browse items.", mainFunctionalities: ["Sign in", "Browse items"], targetUsers: ["Shop owners"], architectureSummary: "An Express API backed by MongoDB.", sources: ["server.js", "does/not/exist.js"] },
    "Write the installation guide": { prerequisites: ["Node.js"], steps: [{ title: "Install packages", command: "npm install", explanation: "Installs dependencies." }, { title: "Start the server", command: "npm start", explanation: "Runs the API." }], envDescriptions: { PORT: "Port the server listens on." }, productionNotes: "Run behind a process manager.", sources: ["package.json"] },
    "Describe the architecture": { frontend: "A React client in `client/src`.", backend: "An Express server started from `server.js`.", database: "MongoDB through Mongoose models.", api: "REST endpoints under /api.", authentication: "Routes use the requireAuth middleware.", integrations: "", dataFlow: "Requests pass middleware, then handlers, then models.", sources: ["server.js"] },
    "For each endpoint": { descriptions: { "POST /api/auth/login": "Signs a user in.", "GET /api/items": "Lists items.", "GET /nope": "Invented." } },
    "For each data model": { descriptions: { Item: "Stores items for sale.", User: "Stores users.", Ghost: "Invented." } },
    "For each file": { files: { "routes/auth.js": "Handles sign-in.", "invented.js": "Nope." } },
    "Write a short development workflow": { workflow: "Run `npm run dev` while editing; tests run with `npm test`.", testing: "Jest tests live in `tests`.", sources: ["package.json"] },
    ...overrides,
  };
  return {
    calls,
    generateJson: jest.fn(async ({ system, prompt }) => {
      calls.push({ system, prompt });
      const key = Object.keys(answers).find((k) => prompt.includes(k));
      const value = key ? answers[key] : {};
      if (value instanceof Error) throw value;
      return { data: value, usage: { input: 100, output: 50 }, model: "fake-model" };
    }),
  };
}

module.exports = { SAMPLE, sampleContext, fakeAi };
