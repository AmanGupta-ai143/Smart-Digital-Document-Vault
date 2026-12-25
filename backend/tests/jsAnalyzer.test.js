const { analyzeFile } = require("../analyzers/jsAnalyzer");

const sym = (facts, name) => facts.symbols.find((s) => s.name === name);

describe("functions", () => {
  const src = `
/** Adds two numbers together. Extra text. @param a first */
function add(a, b = 2, ...rest) { return helper(a) + b; }
const mul = async (x, { y, z }) => x * y;
export const exported = function named(p) {};
function helper(n) { return n; }
function nested() { function inner() {} return inner; }
`;
  const f = analyzeFile("lib/math.js", src);

  test("finds top-level functions with parameters, async flag and line numbers", () => {
    expect(sym(f, "add")).toMatchObject({ type: "function", line: 3, async: false });
    expect(sym(f, "add").params).toEqual([{ name: "a" }, { name: "b", hasDefault: true }, { name: "rest", rest: true }]);
    expect(sym(f, "mul")).toMatchObject({ type: "function", async: true });
    expect(sym(f, "mul").params[1].name).toBe("{ y, z }");
  });

  test("uses the JSDoc summary as the purpose, and only the summary", () => {
    expect(sym(f, "add").doc).toBe("Adds two numbers together. Extra text.");
    expect(sym(f, "helper").doc).toBeNull();
  });

  test("records what a function calls, and ignores nested inner functions as symbols", () => {
    expect(sym(f, "add").calls).toEqual(["helper"]);
    expect(f.symbols.map((s) => s.name)).not.toContain("inner");
  });

  test("marks ES exports", () => {
    expect(sym(f, "exported").exported).toBe(true);
    expect(sym(f, "add").exported).toBe(false);
  });

  test("reads TypeScript signatures", () => {
    const t = analyzeFile("a.ts", "export function f(a: string, b?: number): Promise<void> { return Promise.resolve(); }");
    expect(sym(t, "f").params).toEqual([{ name: "a", type: "string" }, { name: "b", optional: true, type: "number" }]);
    expect(sym(t, "f").returns).toBe("Promise<void>");
  });
});

describe("classes", () => {
  const f = analyzeFile("a.ts", `
export class Repo extends Base implements Store {
  static count = 0;
  name: string;
  constructor(private db: Db) { super(); }
  async find(id) {}
  static create() {}
  get size() { return 1; }
}`);
  test("lists inheritance, properties and methods", () => {
    const c = sym(f, "Repo");
    expect(c).toMatchObject({ type: "class", extends: "Base", implements: ["Store"], exported: true });
    expect(c.properties.map((p) => p.name)).toEqual(["count", "name"]);
    expect(c.members.map((m) => `${m.kind}:${m.name}`)).toEqual(["constructor:constructor", "method:find", "method:create", "get:size"]);
    expect(c.members.find((m) => m.name === "find").async).toBe(true);
    expect(c.members.find((m) => m.name === "create").static).toBe(true);
  });
});

describe("React components", () => {
  const src = `
import React, { useState, useEffect } from "react";
import Child from "./Child";
function Counter({ start = 0, label, ...rest }) {
  const [count, setCount] = useState(start);
  useEffect(() => {}, []);
  return <div><Child value={count} /><Other /><span>{label}</span></div>;
}
const Memo = React.memo(function Memo(props) { return <p>{props.title}</p>; });
const notComponent = () => 5;
function lower() { return <b/>; }
export default Counter;
class Old extends React.Component { render() { return <Child />; } }
`;
  const f = analyzeFile("ui/Counter.jsx", src);

  test("detects components, props, hooks, state and rendered children", () => {
    const c = sym(f, "Counter");
    expect(c.type).toBe("component");
    expect(c.props.map((p) => p.name)).toEqual(["start", "label", "rest"]);
    expect(c.props[0].hasDefault).toBe(true);
    expect(c.hooks.sort()).toEqual(["useEffect", "useState"]);
    expect(c.state).toEqual(["count"]);
    expect(c.renders.sort()).toEqual(["Child", "Other"]);
    expect(c.exported).toBe(true);
  });

  test("handles memo wrappers and reads props.x access", () => {
    expect(sym(f, "Memo")).toMatchObject({ type: "component", wrapper: "memo" });
    expect(sym(f, "Memo").props).toEqual([{ name: "title" }]);
  });

  test("does not treat plain functions or lower-case functions as components", () => {
    expect(sym(f, "notComponent").type).toBe("function");
    expect(sym(f, "lower").type).toBe("function");
  });

  test("detects class components", () => {
    expect(sym(f, "Old")).toMatchObject({ type: "component", classComponent: true, renders: ["Child"] });
  });
});

describe("imports, exports, environment", () => {
  const f = analyzeFile("server.js", `
import fs from "fs";
import { a, b as c } from "./lib";
import * as all from "pkg";
const express = require("express");
const { x, y: z } = require("../utils");
const lazy = () => import("./lazy");
const viaMember = require("./m").thing;
const port = process.env.PORT || process.env["FALLBACK"];
const k = import.meta.env.VITE_API_URL;
module.exports = { start, stop };
exports.extra = 1;
`);
  const imp = (source) => f.imports.find((i) => i.source === source);

  test("collects ES imports, require calls and dynamic imports", () => {
    expect(imp("fs")).toMatchObject({ kind: "import", names: ["default"] });
    expect(imp("./lib").names).toEqual(["a", "b"]);
    expect(imp("pkg").names).toEqual(["*"]);
    expect(imp("express")).toMatchObject({ kind: "require" });
    expect(imp("../utils").names).toEqual(["x", "y"]);
    expect(imp("./lazy").kind).toBe("dynamic");
    expect(imp("./m").names).toEqual(["thing"]);
  });

  test("collects environment variable names, never values", () => {
    expect([...f.envVars].sort()).toEqual(["FALLBACK", "PORT", "VITE_API_URL"]);
  });

  test("collects CommonJS exports", () => {
    expect([...f.exportedNames].sort()).toEqual(["extra", "start", "stop"]);
  });
});

describe("Express routes", () => {
  const f = analyzeFile("routes/items.js", `
const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { body, query } = require("express-validator");
const ctrl = require("../controllers/items");
const router = express.Router();
const cache = new Map();

router.use(requireAuth);
router.get("/", ctrl.list);
router.post("/", [body("name").trim().notEmpty(), body("qty").isInt()], validate, async (req, res) => {});
router.route("/:id").get(ctrl.one).patch(ctrl.update).delete(ctrl.remove);
router.get(["/a", "/b"], handler);
cache.get("key");
axios.get("/not-a-route", { params: {} });
router.get("setting");
module.exports = router;
`);

  test("finds routes with method, path, middleware, validators and handler", () => {
    const post = f.routes.find((r) => r.method === "POST");
    expect(post).toMatchObject({ path: "/", middleware: ["validate"], handler: "(inline function)" });
    expect(post.validators).toEqual(["body:name", "body:qty"]);
    expect(f.routes.find((r) => r.method === "GET" && r.path === "/").handler).toBe("ctrl.list");
  });

  test("handles router.route() chains and path arrays", () => {
    const chained = f.routes.filter((r) => r.path === "/:id").map((r) => `${r.method}:${r.handler}`).sort();
    expect(chained).toEqual(["DELETE:ctrl.remove", "GET:ctrl.one", "PATCH:ctrl.update"]);
    expect(f.routes.filter((r) => ["/a", "/b"].includes(r.path))).toHaveLength(2);
  });

  test("does not mistake Map.get, axios.get or settings getters for routes", () => {
    expect(f.routes.map((r) => r.path)).not.toContain("key");
    expect(f.routes.map((r) => r.path)).not.toContain("/not-a-route");
    expect(f.routes.map((r) => r.path)).not.toContain("setting");
  });

  test("records router-level middleware with its position", () => {
    expect(f.routerUses).toEqual([expect.objectContaining({ routerVar: "router", middleware: ["requireAuth"], line: 9 })]);
  });

  test("records mounts of other routers", () => {
    const app = analyzeFile("server.js", `
const express = require("express"); const app = express();
const authRoutes = require("./routes/auth"); const { named } = require("./mw");
app.use("/api/auth", authRoutes);
app.use("/api/x", named, require("./routes/x"));
app.use(named);
app.listen(3000);
`);
    expect(app.mounts.map((m) => `${m.prefix}->${m.target}`)).toEqual(["/api/auth->./routes/auth", "/api/x->./routes/x"]);
    expect(app.mounts[1].middleware).toEqual(["named"]);
    expect(app.routerUses[0].middleware).toEqual(["named"]);
    expect(app.listens).toBe(true);
  });
});

describe("Mongoose models", () => {
  const f = analyzeFile("models/User.js", `
const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true },
  name: { type: String, required: [true, "Name needed"], maxlength: 80 },
  role: { type: String, enum: ["a", "b"], default: "a", select: false },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "Account" },
  tags: [String],
  items: [{ type: mongoose.Schema.Types.ObjectId, ref: "Item" }],
  address: { city: String, geo: { lat: Number } },
  plain: Boolean,
}, { timestamps: true });
schema.index({ email: 1 }, { unique: true });
schema.pre("save", function () {});
schema.methods.check = function () {};
module.exports = mongoose.model("User", schema);
`);
  const model = f.models[0];
  const schema = f.schemas.get(model.schemaVar);
  const field = (p) => schema.fields.find((x) => x.path === p);

  test("finds the model, its schema options, indexes, hooks and methods", () => {
    expect(model.name).toBe("User");
    expect(schema.options).toEqual({ timestamps: true });
    expect(schema.indexes).toEqual([{ fields: { email: 1 }, unique: true }]);
    expect(schema.hooks).toEqual(["pre:save"]);
    expect(schema.methods).toEqual(["methods.check"]);
  });

  test("reads field types and validation options", () => {
    expect(field("email")).toMatchObject({ type: "String", required: true, unique: true, lowercase: true });
    expect(field("name")).toMatchObject({ required: true, maxlength: 80 });
    expect(field("role")).toMatchObject({ enum: ["a", "b"], default: "a", select: false });
    expect(field("plain").type).toBe("Boolean");
  });

  test("reads references, arrays and nested objects", () => {
    expect(field("owner")).toMatchObject({ type: "mongoose.Schema.Types.ObjectId", ref: "Account" });
    expect(field("tags").type).toBe("[String]");
    expect(field("items")).toMatchObject({ ref: "Item" });
    expect(schema.fields.map((x) => x.path)).toEqual(expect.arrayContaining(["address.city", "address.geo.lat"]));
  });
});

describe("robustness", () => {
  test("a file with syntax errors is reported as partial and still yields what could be read", () => {
    const f = analyzeFile("bad.js", "function ok() {}\nfunction broken( {\n");
    expect(f.parseStatus).toBe("partial");
    expect(f.syntaxErrors).toBeGreaterThan(0);
    expect(sym(f, "ok")).toBeTruthy();
  });

  test("empty and comment-only files are fine", () => {
    expect(analyzeFile("e.js", "").symbols).toEqual([]);
    expect(analyzeFile("c.js", "// nothing here\n/* at all */").parseStatus).toBe("parsed");
  });

  test("source text is not copied into the facts", () => {
    const f = analyzeFile("s.js", "const SECRET = 'top-secret-value-123'; function f() { return SECRET; }");
    expect(JSON.stringify([f.symbols, f.imports, [...f.envVars]])).not.toContain("top-secret-value-123");
  });

  test("a huge number of symbols is capped", () => {
    const f = analyzeFile("big.js", Array.from({ length: 800 }, (_, i) => `function f${i}() {}`).join("\n"));
    expect(f.symbols.length).toBe(500);
  });
});
