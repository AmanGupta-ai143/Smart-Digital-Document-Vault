import React from "react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

let authState;
vi.mock("../context/AuthContext.jsx", () => ({ useAuth: () => authState }));
vi.mock("../api/resources.js", () => ({
  listActivity: vi.fn().mockResolvedValue({ logs: [{ _id: "1", description: "Signed in successfully.", createdAt: "2026-12-21T10:00:00Z" }] }),
  listNotifications: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }),
  getStorage: vi.fn().mockResolvedValue({ usedBytes: 0, limitBytes: 100 }),
  updatePreferences: vi.fn(),
}));
vi.mock("../api/projects.js", () => ({
  listProjects: vi.fn().mockResolvedValue({ projects: [], total: 0, page: 1, limit: 50 }),
}));
vi.mock("../pages/SharedView.jsx", () => ({ default: ({ token }) => <div>SHARED VIEW {token}</div> }));
vi.mock("../pages/Security.jsx", () => ({ default: () => <div>SECURITY PAGE</div> }));
vi.mock("../pages/Settings.jsx", () => ({ default: () => <div>SETTINGS PAGE</div> }));
vi.mock("../pages/Activity.jsx", () => ({ default: () => <div>ACTIVITY PAGE</div> }));
vi.mock("../components/EmailVerificationBanner.jsx", () => ({ default: () => null }));
vi.mock("../vault/VaultUI.jsx", () => ({
  VaultUIProvider: ({ children }) => <>{children}</>,
  useVaultUI: () => (globalThis.__vaultOn ? { openSearch() {}, openUpload() {} } : null),
}));
vi.mock("../vault/VaultRoutes.jsx", () => ({ default: () => <div>VAULT ROUTES</div> }));

const user = { name: "Aman Gupta", email: "a@b.c", emailVerified: true, twoFactorEnabled: false, preferences: { hasSeenOnboarding: true } };
const guest = { status: "guest", user: null, login: vi.fn(), completeTwoFactorLogin: vi.fn(), loginWithPasskey: vi.fn(), signup: vi.fn(), logout: vi.fn(), error: null };
const authed = { ...guest, status: "authenticated", user };

async function renderApp(path, { vault = false } = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_VAULT", vault ? "true" : "false");
  globalThis.__vaultOn = vault;
  const { default: App } = await import("../App.jsx");
  const { ToastProvider } = await import("../context/ToastContext.jsx");
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
    </ToastProvider>
  );
}

beforeEach(() => { authState = guest; });

describe("guest routing", () => {
  test("landing page at /", async () => {
    await renderApp("/");
    expect(await screen.findByText("Documentation that understands your code.")).toBeInTheDocument();
  });

  test("protected paths fall back to the landing page", async () => {
    await renderApp("/projects");
    expect(await screen.findByText("Documentation that understands your code.")).toBeInTheDocument();
  });

  test("login page at /login", async () => {
    await renderApp("/login");
    expect(await screen.findByText("Log in to your DocMind AI workspace.")).toBeInTheDocument();
  });

  test("share links still work without logging in", async () => {
    await renderApp("/share/abc123def");
    expect(await screen.findByText("SHARED VIEW abc123def")).toBeInTheDocument();
  });
});

describe("signed-in routing", () => {
  beforeEach(() => { authState = authed; });

  test("home shows a welcome and real account steps", async () => {
    await renderApp("/");
    expect(await screen.findByText("Welcome, Aman")).toBeInTheDocument();
    expect(screen.getByText("Turn on two-factor sign-in")).toBeInTheDocument();
    expect(await screen.findByText("Signed in successfully.")).toBeInTheDocument();
  });

  test("navigating to Projects shows its empty state", async () => {
    await renderApp("/");
    const nav = within(await screen.findByRole("navigation", { name: "Main navigation" }));
    await userEvent.click(nav.getByRole("button", { name: "Projects" }));
    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
  });

  test("unbuilt features are labelled Soon and cannot be clicked", async () => {
    await renderApp("/");
    const nav = within(await screen.findByRole("navigation", { name: "Main navigation" }));
    expect(nav.getByText("Codebase Explorer")).toBeInTheDocument();
    expect(nav.queryByRole("button", { name: /Codebase Explorer/ })).toBeNull();
    expect(nav.getAllByText("Soon").length).toBeGreaterThan(0);
  });

  test("signed-in users are redirected away from /login", async () => {
    await renderApp("/login");
    expect(await screen.findByText("Welcome, Aman")).toBeInTheDocument();
  });

  test("vault is hidden by default: no nav entry and its URLs redirect home", async () => {
    await renderApp("/vault/documents");
    expect(await screen.findByText("Welcome, Aman")).toBeInTheDocument();
    expect(screen.queryByText("My Documents")).toBeNull();
    expect(screen.queryByText("VAULT ROUTES")).toBeNull();
  });

  test("vault shows up when the flag is on", async () => {
    await renderApp("/vault", { vault: true });
    expect(await screen.findByText("VAULT ROUTES")).toBeInTheDocument();
    const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
    expect(nav.getByRole("button", { name: "My Documents" })).toBeInTheDocument();
  });
});
