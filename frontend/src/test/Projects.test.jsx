import React from "react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ToastProvider } from "../context/ToastContext.jsx";
import Projects from "../pages/Projects.jsx";
import ProjectOverview from "../pages/ProjectOverview.jsx";

vi.mock("../api/projects.js", () => ({
  listProjects: vi.fn(),
  getProject: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  archiveProject: vi.fn(),
  restoreProject: vi.fn(),
  deleteProject: vi.fn(),
}));
vi.mock("../api/repository.js", () => ({
  getRepository: vi.fn().mockResolvedValue({ repository: null, analysis: null, job: null }),
  uploadZip: vi.fn(), getJob: vi.fn(), cancelJob: vi.fn(), removeRepository: vi.fn(),
  listFiles: vi.fn().mockResolvedValue({ files: [], total: 0 }),
}));
vi.mock("../api/docs.js", () => ({ listDocs: vi.fn().mockResolvedValue({ types: [], canGenerate: false, aiConfigured: true, job: null }) }));
import * as api from "../api/projects.js";

const proj = (over = {}) => ({
  _id: "p1", name: "Billing API", description: "Payments service", status: "active",
  analysisStatus: "not_analysed", documentationStatus: "none", updatedAt: "2026-12-20T00:00:00Z", createdAt: "2026-12-01T00:00:00Z", ...over,
});

function renderAt(path) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:projectId" element={<ProjectOverview />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

beforeEach(() => { vi.clearAllMocks(); });

describe("Projects page", () => {
  test("shows an empty state with a create action when there are no projects", async () => {
    api.listProjects.mockResolvedValue({ projects: [] });
    renderAt("/projects");
    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create your first project" })).toBeInTheDocument();
  });

  test("shows an error with retry when loading fails", async () => {
    api.listProjects.mockRejectedValueOnce(new Error("Network down")).mockResolvedValueOnce({ projects: [] });
    renderAt("/projects");
    expect(await screen.findByText("Network down")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
  });

  test("lists projects with real status labels", async () => {
    api.listProjects.mockResolvedValue({ projects: [proj(), proj({ _id: "p2", name: "Web app", description: "", analysisStatus: "completed", documentationStatus: "outdated" })] });
    renderAt("/projects");
    expect(await screen.findByText("Billing API")).toBeInTheDocument();
    expect(screen.getByText("Not analysed")).toBeInTheDocument();
    expect(screen.getByText("Analysed")).toBeInTheDocument();
    expect(screen.getByText("Documentation outdated")).toBeInTheDocument();
  });

  test("asks the API for archived projects when the Archived tab is chosen", async () => {
    api.listProjects.mockResolvedValue({ projects: [] });
    renderAt("/projects");
    await screen.findByText("No projects yet");
    await userEvent.click(screen.getByRole("tab", { name: "Archived" }));
    await waitFor(() => expect(api.listProjects).toHaveBeenLastCalledWith({ status: "archived", q: "" }));
    expect(await screen.findByText("No archived projects")).toBeInTheDocument();
  });

  test("creates a project and opens it", async () => {
    api.listProjects.mockResolvedValue({ projects: [] });
    api.createProject.mockResolvedValue(proj({ _id: "new1", name: "Fresh" }));
    api.getProject.mockResolvedValue(proj({ _id: "new1", name: "Fresh" }));
    renderAt("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "New project" }));
    await userEvent.type(screen.getByLabelText("Name"), "  Fresh ");
    await userEvent.type(screen.getByLabelText(/Description/), "A test");
    await userEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(api.createProject).toHaveBeenCalledWith({ name: "Fresh", description: "A test" });
    expect(await screen.findByRole("heading", { name: "Fresh" })).toBeInTheDocument();
  });

  test("blocks an empty name before calling the API", async () => {
    api.listProjects.mockResolvedValue({ projects: [] });
    renderAt("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "New project" }));
    await userEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Give your project a name.");
    expect(api.createProject).not.toHaveBeenCalled();
  });

  test("shows the server's message when the name is already used", async () => {
    api.listProjects.mockResolvedValue({ projects: [] });
    api.createProject.mockRejectedValue(new Error("You already have a project with that name."));
    renderAt("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "New project" }));
    await userEvent.type(screen.getByLabelText("Name"), "Dup");
    await userEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already have a project");
  });

  test("archives a project from its card", async () => {
    api.listProjects.mockResolvedValueOnce({ projects: [proj()] }).mockResolvedValue({ projects: [] });
    api.archiveProject.mockResolvedValue(proj({ status: "archived" }));
    renderAt("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "Archive Billing API" }));
    expect(api.archiveProject).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
  });

  test("delete needs confirmation and only then calls the API", async () => {
    api.listProjects.mockResolvedValueOnce({ projects: [proj()] }).mockResolvedValue({ projects: [] });
    api.deleteProject.mockResolvedValue({});
    renderAt("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "Delete Billing API" }));
    expect(api.deleteProject).not.toHaveBeenCalled();
    const dialog = screen.getByText("Delete project?").closest("div").parentElement;
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete project" }));
    expect(api.deleteProject).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
  });
});

describe("Project overview", () => {
  test("shows honest placeholders for analysis and documentation, and an import prompt", async () => {
    api.getProject.mockResolvedValue(proj());
    renderAt("/projects/p1");
    expect(await screen.findByRole("heading", { name: "Billing API" })).toBeInTheDocument();
    expect(await screen.findByText(/Upload a ZIP of your project/)).toBeInTheDocument();
    expect(screen.getByText("Not analysed")).toBeInTheDocument();
    expect(screen.getByText("No documentation")).toBeInTheDocument();
  });

  test("a project that is not found (or not yours) shows an error", async () => {
    api.getProject.mockRejectedValue(new Error("Project not found."));
    renderAt("/projects/zzz");
    expect(await screen.findByText("Project not found.")).toBeInTheDocument();
  });

  test("renames from the overview", async () => {
    api.getProject.mockResolvedValue(proj());
    api.updateProject.mockResolvedValue(proj({ name: "Billing v2" }));
    renderAt("/projects/p1");
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const input = screen.getByLabelText("Name");
    await userEvent.clear(input);
    await userEvent.type(input, "Billing v2");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(api.updateProject).toHaveBeenCalledWith("p1", { name: "Billing v2", description: "Payments service" });
    expect(await screen.findByRole("heading", { name: "Billing v2" })).toBeInTheDocument();
  });
});
