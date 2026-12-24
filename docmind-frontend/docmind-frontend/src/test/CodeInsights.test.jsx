import React from "react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CodeInsights from "../components/CodeInsights.jsx";

vi.mock("../api/code.js", () => ({ listSymbols: vi.fn(), listEndpoints: vi.fn(), listModels: vi.fn(), listDependencies: vi.fn(), getGraph: vi.fn() }));
import * as api from "../api/code.js";

const insights = (over = {}) => ({
  coverage: { parsed: 70, partial: 1, failed: 0, notAnalysed: 15, skipped: 0, analysable: 71, manifests: 2 },
  counts: { functions: 113, classes: 0, components: 48, routes: 59, models: 7, dependencies: 26, internalImports: 187 },
  frameworks: ["Express", "React"], packageManagers: ["npm"],
  entryPoints: [{ path: "server.js", reason: 'package.json "main"' }],
  envVars: ["JWT_SECRET", "PORT"],
  directories: [{ path: "routes", roles: [{ role: "api", files: 10 }] }, { path: "routes/deep/er", roles: [{ role: "api", files: 1 }] }],
  cycles: [["a.js", "b.js"]], cycleCount: 1, undeclaredPackages: [{ name: "mongoose", files: 3 }], unresolvedImports: 0,
  notes: ["Structure is read from the syntax tree; code is never executed.", "Authentication is detected by middleware name."], ...over,
});
const mount = (ins = insights()) => render(<CodeInsights projectId="p1" insights={ins} />);

beforeEach(() => {
  vi.clearAllMocks();
  api.listSymbols.mockResolvedValue({ symbols: [], total: 0 });
  api.listEndpoints.mockResolvedValue({ symbols: [], total: 0 });
  api.listModels.mockResolvedValue({ symbols: [], total: 0 });
  api.listDependencies.mockResolvedValue({ dependencies: [], total: 0 });
});

describe("Code insights: summary", () => {
  test("shows real counts, coverage, frameworks, entry points, env var names, cycles and undeclared packages", () => {
    mount();
    expect(screen.getByText("113")).toBeInTheDocument();
    expect(screen.getByText("API endpoints")).toBeInTheDocument();
    expect(screen.getByTestId("coverage")).toHaveTextContent("70 of 71 analysable files read completely, 1 with syntax errors (partly read)");
    expect(screen.getByText("Express")).toBeInTheDocument();
    expect(screen.getByText("server.js")).toBeInTheDocument();
    expect(screen.getByText("JWT_SECRET")).toBeInTheDocument();
    expect(screen.getByText(/Names only/)).toBeInTheDocument();
    expect(screen.getByText("a.js ↔ b.js")).toBeInTheDocument();
    expect(screen.getByText("mongoose")).toBeInTheDocument();
  });

  test("does not claim full understanding: limitations are listed", async () => {
    mount();
    await userEvent.click(screen.getByText(/does and does not cover/));
    expect(screen.getByText(/code is never executed/)).toBeVisible();
  });

  test("lists only top-level folder roles, and says when there are no cycles", () => {
    mount(insights({ cycles: [], cycleCount: 0 }));
    expect(screen.getByText("routes/")).toBeInTheDocument();
    expect(screen.queryByText("routes/deep/er/")).toBeNull();
    expect(screen.getByText("None found.")).toBeInTheDocument();
  });

  test("renders nothing for an older analysis without insights, and an honest note when analysis failed", () => {
    const { container } = mount(null);
    expect(container).toBeEmptyDOMElement();
    mount({ failed: true, notes: ["Code analysis could not be completed for this import; only the file inventory is available."] });
    expect(screen.getByRole("status")).toHaveTextContent("only the file inventory is available");
  });
});

describe("Code insights: code tab", () => {
  const sym = (over) => ({ _id: Math.random().toString(), type: "function", name: "helper", file: "lib.js", line: 3, exported: true, doc: "Does a thing.", relatedTo: [{ name: "other", file: "o.js" }], details: { params: [{ name: "a" }, { name: "b", hasDefault: true }], returns: null }, ...over });

  test("lists symbols with location and purpose, and expands details on click", async () => {
    api.listSymbols.mockResolvedValue({ symbols: [sym()], total: 1 });
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "Code" }));
    expect(await screen.findByText("helper")).toBeInTheDocument();
    expect(screen.getByText("lib.js:3")).toBeInTheDocument();
    expect(screen.getByText("Does a thing.")).toBeInTheDocument();
    await userEvent.click(screen.getByText("helper"));
    expect(screen.getByText(/a, b = …/)).toBeInTheDocument();
    expect(screen.getByText(/other \(o\.js\)/)).toBeInTheDocument();
  });

  test("filters by type and searches by name through the API", async () => {
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "Code" }));
    await userEvent.selectOptions(await screen.findByLabelText("Filter by symbol type"), "component");
    await waitFor(() => expect(api.listSymbols).toHaveBeenLastCalledWith("p1", expect.objectContaining({ type: "component" })));
    await userEvent.type(screen.getByLabelText("Search symbols"), "App");
    await waitFor(() => expect(api.listSymbols).toHaveBeenLastCalledWith("p1", expect.objectContaining({ q: "App" })));
  });
});

describe("Code insights: API tab", () => {
  const route = (method, fullPath, details = {}) => ({ _id: `${method}${fullPath}`, name: `${method} ${fullPath}`, file: "routes/x.js", line: 5, details: { method, fullPath, auth: "none-detected", mounted: true, handler: "list", middleware: [], validators: [], ...details } });

  test("shows method, full path, handler, validation and honest authentication status", async () => {
    api.listEndpoints.mockResolvedValue({ symbols: [route("GET", "/api/me", { auth: "required", authVia: "requireAuth" }), route("POST", "/api/login", { validators: ["body:email"], middleware: ["authLimiter"] }), route("GET", "/x", { mounted: false })], total: 3 });
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "API" }));
    expect(await screen.findByText("/api/me")).toBeInTheDocument();
    expect(screen.getByText("Auth: requireAuth")).toBeInTheDocument();
    expect(screen.getAllByText("No auth detected").length).toBe(2);
    expect(screen.getByText(/Validates: body:email/)).toBeInTheDocument();
    expect(screen.getByText("Mount not found")).toBeInTheDocument();
    expect(screen.getByText(/detected from middleware names/)).toBeInTheDocument();
  });

  test("filters by method and by authentication", async () => {
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "API" }));
    await userEvent.selectOptions(await screen.findByLabelText("Filter by method"), "POST");
    await waitFor(() => expect(api.listEndpoints).toHaveBeenLastCalledWith("p1", expect.objectContaining({ method: "POST" })));
    await userEvent.selectOptions(screen.getByLabelText("Filter by authentication"), "none-detected");
    await waitFor(() => expect(api.listEndpoints).toHaveBeenLastCalledWith("p1", expect.objectContaining({ auth: "none-detected" })));
  });

  test("explains an empty result", async () => {
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "API" }));
    expect(await screen.findByText(/Only Express routes are detected/)).toBeInTheDocument();
  });
});

describe("Code insights: models and dependencies", () => {
  test("shows each model's fields, rules, references and indexes", async () => {
    api.listModels.mockResolvedValue({ symbols: [{ _id: "m1", name: "Project", file: "models/Project.js", line: 9, details: { schemaResolved: true, refs: ["User"], fields: [{ path: "ownerId", type: "ObjectId", ref: "User", required: true }, { path: "status", type: "String", enum: ["active", "archived"], default: "active" }], indexes: [{ fields: { ownerId: 1, nameKey: 1 }, unique: true }] } }], total: 1 });
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "Data models" }));
    expect(await screen.findByText("Project")).toBeInTheDocument();
    expect(screen.getByText("ObjectId → User")).toBeInTheDocument();
    expect(screen.getByText("required")).toBeInTheDocument();
    expect(screen.getByText(/one of active\/archived/)).toBeInTheDocument();
    expect(screen.getByText(/ownerId \+ nameKey \(unique\)/)).toBeInTheDocument();
  });

  test("says so when a schema is defined elsewhere instead of showing an empty table", async () => {
    api.listModels.mockResolvedValue({ symbols: [{ _id: "m2", name: "Ghost", file: "m.js", line: 1, details: { schemaResolved: false, fields: [] } }], total: 1 });
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "Data models" }));
    expect(await screen.findByText(/defined elsewhere/)).toBeInTheDocument();
  });

  test("lists dependencies with status, reason and a filter for possibly-unused ones", async () => {
    api.listDependencies.mockResolvedValue({ dependencies: [
      { _id: "1", name: "express", version: "^4", depType: "dependencies", manifestPath: "package.json", usedBy: 2, status: "used", reason: null },
      { _id: "2", name: "lodash", version: "^4", depType: "devDependencies", manifestPath: "package.json", usedBy: 0, status: "possibly-unused", reason: "Not imported in any analysed file; it may be used by tooling or configuration." },
    ], total: 2 });
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "Dependencies" }));
    expect(await screen.findByText("express")).toBeInTheDocument();
    expect(screen.getByText("2 files")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Possibly unused")).toBeInTheDocument();
    expect(screen.getByText(/may be used by tooling/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Filter by status"), "possibly-unused");
    await waitFor(() => expect(api.listDependencies).toHaveBeenLastCalledWith("p1", { status: "possibly-unused" }));
  });

  test("shows an error with the server's message when a tab fails to load", async () => {
    api.listModels.mockRejectedValue(new Error("Project not found."));
    mount();
    await userEvent.click(screen.getByRole("tab", { name: "Data models" }));
    expect(await screen.findByText("Project not found.")).toBeInTheDocument();
  });
});
