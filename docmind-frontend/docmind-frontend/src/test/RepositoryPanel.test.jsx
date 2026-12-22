import React from "react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "../context/ToastContext.jsx";
import RepositoryPanel from "../components/RepositoryPanel.jsx";

vi.mock("../api/repository.js", () => ({
  getRepository: vi.fn(), uploadZip: vi.fn(), getJob: vi.fn(), cancelJob: vi.fn(), removeRepository: vi.fn(), listFiles: vi.fn(),
}));
import * as api from "../api/repository.js";

const repo = { _id: "r1", revision: "abcdef1234567890", archive: { fileName: "shop.zip", sizeBytes: 2048 }, lastImportedAt: "2026-12-22T10:00:00Z" };
const analysis = (over = {}) => ({
  _id: "a1", totalFiles: 10, supportedFiles: 6, unsupportedFiles: 4, ignoredFiles: 120, sensitiveFiles: 1, unreadFiles: 1, skippedCount: 2, truncated: false,
  languages: [{ name: "JavaScript", files: 5, lines: 300, analysable: true }, { name: "TypeScript", files: 1, lines: 20, analysable: true }, { name: "Python", files: 2, lines: 40, analysable: false }],
  unrecognisedExtensions: [{ ext: ".xyz", count: 2 }], kinds: {}, skipped: [{ path: "../x", reason: "invalid_path" }, { path: "link", reason: "symlink" }], ...over,
});
const job = (status, over = {}) => ({ _id: "j1", status, progress: { stage: "queued", percent: 0 }, createdAt: new Date().toISOString(), error: null, ...over });
const files = { files: [{ path: "src/a.js", language: "JavaScript", kind: "source", sizeBytes: 10, analysable: true, sensitive: false, skipReason: null }, { path: ".env", language: null, kind: "other", sizeBytes: 5, analysable: false, sensitive: true, skipReason: "sensitive" }], total: 2 };

const mountPanel = (props = {}) => render(<ToastProvider><RepositoryPanel projectId="p1" pollMs={15} {...props} /></ToastProvider>);
const zipFile = (name = "code.zip") => new File(["PK"], name, { type: "application/zip" });

beforeEach(() => {
  vi.clearAllMocks();
  api.getRepository.mockResolvedValue({ repository: null, analysis: null, job: null });
  api.listFiles.mockResolvedValue(files);
});

describe("Repository panel", () => {
  test("invites the user to import when nothing has been imported", async () => {
    mountPanel();
    expect(await screen.findByText(/Upload a ZIP of your project/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Choose a ZIP file/ })).toBeEnabled();
  });

  test("rejects a non-ZIP file without calling the server", async () => {
    mountPanel();
    await screen.findByText(/Upload a ZIP/);
    await userEvent.upload(screen.getByLabelText("ZIP file"), new File(["x"], "notes.txt"), { applyAccept: false });
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a .zip file.");
    expect(api.uploadZip).not.toHaveBeenCalled();
  });

  test("shows the server's reason when an upload is refused", async () => {
    api.uploadZip.mockRejectedValue(new Error("ZIP files can be up to 25 MB."));
    mountPanel();
    await screen.findByText(/Upload a ZIP/);
    await userEvent.upload(screen.getByLabelText("ZIP file"), zipFile());
    expect(await screen.findByRole("alert")).toHaveTextContent("up to 25 MB");
  });

  test("uploads, follows the background job, then shows what was found", async () => {
    api.uploadZip.mockResolvedValue({ repository: repo, job: job("queued") });
    api.getJob.mockResolvedValueOnce(job("running", { progress: { stage: "scanning", percent: 45 } })).mockResolvedValue(job("completed"));
    api.getRepository.mockResolvedValueOnce({ repository: null, analysis: null, job: null }).mockResolvedValue({ repository: repo, analysis: analysis(), job: job("completed") });
    const onChange = vi.fn();
    mountPanel({ onChange });

    await screen.findByText(/Upload a ZIP/);
    await userEvent.upload(screen.getByLabelText("ZIP file"), zipFile());
    expect(api.uploadZip).toHaveBeenCalledWith("p1", expect.any(File));
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    expect(await screen.findByText(/Scanning files/)).toBeInTheDocument();

    expect(await screen.findByText(/can be analysed today/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull());
    expect(screen.getByText("shop.zip", { exact: false })).toBeInTheDocument();
    expect(onChange).toHaveBeenCalled();
  });

  test("a completed import shows honest coverage, languages, secrets notice and skipped files", async () => {
    api.getRepository.mockResolvedValue({ repository: repo, analysis: analysis(), job: job("completed") });
    mountPanel();
    expect(await screen.findByText(/can be analysed today/)).toHaveTextContent("6 of 10 files can be analysed today (JavaScript, TypeScript)");
    expect(screen.getAllByText("Analysable").length).toBeGreaterThan(0);
    expect(screen.getByText("Detected only")).toBeInTheDocument(); // Python has no analyser yet
    expect(screen.getByText(/Their contents are never read/)).toBeInTheDocument();
    expect(screen.getByText(".xyz (2)")).toBeInTheDocument();
    expect(screen.getByText(/Skipped files \(2\)/)).toBeInTheDocument();
    expect(screen.getByText(/Unsafe file path, skipped/)).toBeInTheDocument();
    expect(screen.queryByText(/more files than the limit/)).toBeNull();
  });

  test("warns when the inventory was truncated", async () => {
    api.getRepository.mockResolvedValue({ repository: repo, analysis: analysis({ truncated: true }), job: job("completed") });
    mountPanel();
    expect(await screen.findByRole("status")).toHaveTextContent("more files than the limit");
  });

  test("lists files with a note for unreadable ones and filters by language", async () => {
    api.getRepository.mockResolvedValue({ repository: repo, analysis: analysis(), job: job("completed") });
    mountPanel();
    expect(await screen.findByText("src/a.js")).toBeInTheDocument();
    expect(screen.getByText("Possible secret, not read")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Filter by language"), "Python");
    await waitFor(() => expect(api.listFiles).toHaveBeenLastCalledWith("p1", expect.objectContaining({ language: "Python" })));
  });

  test("a failed import explains why and allows trying again", async () => {
    api.getRepository.mockResolvedValue({ repository: repo, analysis: null, job: job("failed", { error: "The ZIP archive is empty." }) });
    mountPanel();
    expect(await screen.findByRole("alert")).toHaveTextContent("The last import failed: The ZIP archive is empty.");
    expect(screen.getByRole("button", { name: /Replace ZIP/ })).toBeEnabled();
  });

  test("an import can be cancelled while it runs", async () => {
    api.getRepository.mockResolvedValueOnce({ repository: repo, analysis: null, job: job("running", { progress: { stage: "scanning", percent: 20 } }) })
      .mockResolvedValue({ repository: repo, analysis: null, job: job("cancelled") });
    api.getJob.mockResolvedValue(job("running", { progress: { stage: "scanning", percent: 20 } }));
    api.cancelJob.mockResolvedValue({});
    mountPanel();
    await userEvent.click(await screen.findByRole("button", { name: /Cancel import/ }));
    expect(api.cancelJob).toHaveBeenCalledWith("p1", "j1");
    expect(await screen.findByText(/was cancelled/)).toBeInTheDocument();
  });

  test("the upload button is disabled while an import is running", async () => {
    api.getRepository.mockResolvedValue({ repository: repo, analysis: null, job: job("running") });
    api.getJob.mockResolvedValue(job("running"));
    mountPanel();
    await screen.findByRole("progressbar");
    expect(screen.getByRole("button", { name: /Replace ZIP/ })).toBeDisabled();
  });

  test("hints that the worker may be down when a job stays queued", async () => {
    api.getRepository.mockResolvedValue({ repository: repo, analysis: null, job: job("queued", { createdAt: new Date(Date.now() - 60000).toISOString() }) });
    api.getJob.mockResolvedValue(job("queued"));
    mountPanel();
    expect(await screen.findByText(/background worker service may not be running/)).toBeInTheDocument();
  });

  test("removing imported code needs confirmation", async () => {
    api.getRepository.mockResolvedValueOnce({ repository: repo, analysis: analysis(), job: job("completed") })
      .mockResolvedValue({ repository: null, analysis: null, job: null });
    api.removeRepository.mockResolvedValue({});
    mountPanel();
    await userEvent.click(await screen.findByRole("button", { name: "Remove code" }));
    expect(api.removeRepository).not.toHaveBeenCalled();
    const dialog = screen.getByText("Remove imported code?").closest("div").parentElement;
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove code" }));
    expect(api.removeRepository).toHaveBeenCalledWith("p1");
    expect(await screen.findByText(/Upload a ZIP of your project/)).toBeInTheDocument();
  });

  test("an archived project cannot receive code", async () => {
    mountPanel({ archived: true });
    await screen.findByText(/Restore this project to import code/);
    expect(screen.getByRole("button", { name: /Choose a ZIP file/ })).toBeDisabled();
  });
});
