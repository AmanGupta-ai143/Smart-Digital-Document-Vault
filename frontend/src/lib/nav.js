import {
  LayoutDashboard, FolderGit2, FileCode2, Network, Webhook, BookOpenText, Bot, GitPullRequest, BarChart3,
  Activity as ActivityIcon, ShieldCheck, Settings as SettingsIcon, FileText, Users, Bell,
} from "lucide-react";

// Page keys used across the app (kept from the original app so existing pages keep working) mapped to URLs.
export const PAGE_PATHS = {
  dashboard: "/",
  projects: "/projects",
  explorer: "/projects",
  architecture: "/projects",
  "api-explorer": "/projects",
  docs: "/projects",
  "codebase-assistant": "/projects",
  changes: "/projects",
  analytics: "/analytics",
  github: "/settings/integrations/github",
  activity: "/activity",
  security: "/security",
  settings: "/settings",
  vault: "/vault",
  documents: "/vault/documents",
  assistant: "/vault/assistant",
  contacts: "/vault/contacts",
  reminders: "/vault/reminders",
};

export function pageKeyFromPath(pathname) {
  if (pathname === "/" || pathname === "") return "dashboard";
  if (pathname.startsWith("/vault/documents")) return "documents";
  if (pathname.startsWith("/vault/assistant")) return "assistant";
  if (pathname.startsWith("/vault/contacts")) return "contacts";
  if (pathname.startsWith("/vault/reminders")) return "reminders";
  if (pathname.startsWith("/vault")) return "vault";
  const first = pathname.split("/")[1];
  return PAGE_PATHS[first] ? first : "dashboard";
}

// Items marked `soon` belong to features that are not built yet. They are shown so the product
// structure is visible, but they are not clickable and are labelled honestly.
export const NAV_GROUPS = [
  { label: "Overview", items: [{ key: "dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  { label: "Workspace", items: [{ key: "projects", label: "Projects", icon: FolderGit2 }] },
  {
    label: "Intelligence",
    items: [
      { key: "explorer", label: "Codebase Explorer", icon: FileCode2 },
      { key: "architecture", label: "Architecture", icon: Network },
      { key: "api-explorer", label: "API Explorer", icon: Webhook },
    ],
  },
  { label: "Documentation", items: [{ key: "docs", label: "Documentation", icon: BookOpenText }] },
  { label: "AI Tools", items: [{ key: "codebase-assistant", label: "Codebase Assistant", icon: Bot }] },
  { label: "Changes", items: [{ key: "changes", label: "Change Intelligence", icon: GitPullRequest }] },
  { label: "Analytics", items: [{ key: "analytics", label: "Workspace Analytics", icon: BarChart3 }] },
  {
    label: "Account",
    items: [
      { key: "github", label: "GitHub Integration", icon: GitPullRequest },
      { key: "activity", label: "Activity", icon: ActivityIcon },
      { key: "security", label: "Security Center", icon: ShieldCheck },
      { key: "settings", label: "Settings", icon: SettingsIcon },
    ],
  },
  {
    label: "Vault (legacy)",
    vaultOnly: true,
    items: [
      { key: "vault", label: "Vault Home", icon: LayoutDashboard },
      { key: "documents", label: "My Documents", icon: FileText },
      { key: "assistant", label: "Document Assistant", icon: Bot },
      { key: "contacts", label: "Contacts", icon: Users },
      { key: "reminders", label: "Reminders", icon: Bell },
    ],
  },
];

export function visibleNavGroups(vaultEnabled) {
  return NAV_GROUPS.filter((g) => !g.vaultOnly || vaultEnabled);
}

// Bottom bar on phones: the few destinations that exist today.
export const MOBILE_ITEMS = [
  { key: "dashboard", label: "Home", icon: LayoutDashboard },
  { key: "projects", label: "Projects", icon: FolderGit2 },
  { key: "security", label: "Security", icon: ShieldCheck },
  { key: "settings", label: "Settings", icon: SettingsIcon },
];

export const PAGE_TITLES = {
  dashboard: "Dashboard", projects: "Projects", analytics: "Workspace Analytics", github: "GitHub Integration", activity: "Activity", security: "Security Center", settings: "Settings",
  vault: "Vault", documents: "My Documents", assistant: "Document Assistant", contacts: "Contacts", reminders: "Reminders",
};
