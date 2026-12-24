import React, { useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext.jsx";

import Landing from "./pages/Landing.jsx";
import LoginPage from "./pages/Login.jsx";
import SignupPage from "./pages/Signup.jsx";
import SharedView from "./pages/SharedView.jsx";
import Home from "./pages/Home.jsx";
import Projects from "./pages/Projects.jsx";
import ProjectOverview from "./pages/ProjectOverview.jsx";
import Architecture from "./pages/Architecture.jsx";
import CodeAssistant from "./pages/CodeAssistant.jsx";
import Changes from "./pages/Changes.jsx";
import DocumentationHistory from "./pages/DocumentationHistory.jsx";
import GitHubIntegration from "./pages/GitHubIntegration.jsx";
import Analytics from "./pages/Analytics.jsx";
import ActivityPage from "./pages/Activity.jsx";
import SecurityCenter from "./pages/Security.jsx";
import Settings from "./pages/Settings.jsx";

import { Sidebar, TopBar, MobileNav, MobileDrawer } from "./components/Shell.jsx";
import EmailVerificationBanner from "./components/EmailVerificationBanner.jsx";
import NotificationsPanel from "./components/NotificationsPanel.jsx";
import Onboarding from "./components/Onboarding.jsx";
import { Spinner } from "./components/ui.jsx";
import { getStorage } from "./api/resources.js";

import { VAULT_ENABLED } from "./lib/features.js";
import { PAGE_PATHS, pageKeyFromPath } from "./lib/nav.js";
import { VaultUIProvider } from "./vault/VaultUI.jsx";
import VaultRoutes from "./vault/VaultRoutes.jsx";

function SharedRoute() {
  const { token } = useParams();
  return <SharedView token={token} />;
}

function GuestRoutes() {
  const navigate = useNavigate();
  return (
    <Routes>
      <Route path="/" element={<Landing onGetStarted={() => navigate("/signup")} onLogin={() => navigate("/login")} />} />
      <Route path="/login" element={<LoginPage onGoSignup={() => navigate("/signup")} onBack={() => navigate("/")} />} />
      <Route path="/signup" element={<SignupPage onGoLogin={() => navigate("/login")} onBack={() => navigate("/")} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function AuthedApp() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const page = pageKeyFromPath(pathname);
  const projectMatch = pathname.match(/^\/projects\/([^/]+)/);
  const activeProjectId = projectMatch?.[1];
  const setPage = (key) => {
    if (activeProjectId) {
      if (key === "architecture") return navigate(`/projects/${activeProjectId}/architecture`);
      if (key === "codebase-assistant") return navigate(`/projects/${activeProjectId}/assistant`);
      if (key === "changes") return navigate(`/projects/${activeProjectId}/changes`);
      if (key === "docs") return navigate(`/projects/${activeProjectId}/documentation/history`);
      if (key === "explorer" || key === "api-explorer") return navigate(`/projects/${activeProjectId}`);
    }
    navigate(PAGE_PATHS[key] || "/");
  };

  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [notifRefreshKey, setNotifRefreshKey] = useState(0);
  const [storagePct, setStoragePct] = useState(null);

  useEffect(() => {
    if (!VAULT_ENABLED) return;
    getStorage()
      .then((s) => setStoragePct(s.limitBytes ? Math.min(100, Math.round((s.usedBytes / s.limitBytes) * 100)) : 0))
      .catch(() => {});
  }, []);

  const layout = (
    <div className="min-h-screen bg-stone-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 flex">
      <Sidebar page={page} setPage={setPage} collapsed={collapsed} setCollapsed={setCollapsed} onLogout={logout} user={user} storagePct={storagePct} />

      <div className="flex-1 min-w-0 pb-16 md:pb-0">
        <TopBar user={user} page={page} setPage={setPage} onLogout={logout} onNotifOpen={() => setShowNotif(true)} onMenuOpen={() => setDrawer(true)} notifRefreshKey={notifRefreshKey} />
        <EmailVerificationBanner />

        <Routes>
          <Route path="/" element={<Home setPage={setPage} />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:projectId" element={<ProjectOverview />} />
          <Route path="/projects/:projectId/architecture" element={<Architecture />} />
          <Route path="/projects/:projectId/assistant" element={<CodeAssistant />} />
          <Route path="/projects/:projectId/changes" element={<Changes />} />
          <Route path="/projects/:projectId/documentation/history" element={<DocumentationHistory />} />
          <Route path="/settings/integrations/github" element={<GitHubIntegration />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/security" element={<SecurityCenter />} />
          <Route path="/settings" element={<Settings setPage={setPage} />} />
          <Route path="/vault/*" element={VAULT_ENABLED ? <VaultRoutes /> : <Navigate to="/" replace />} />
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/signup" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>

      <MobileNav page={page} setPage={setPage} />

      {user && !user.preferences?.hasSeenOnboarding && <Onboarding onFinish={() => {}} onAction={() => setPage("security")} />}

      {showNotif && <NotificationsPanel onClose={() => { setShowNotif(false); setNotifRefreshKey((k) => k + 1); }} />}
      {drawer && <MobileDrawer page={page} setPage={setPage} onClose={() => setDrawer(false)} onLogout={logout} user={user} />}
    </div>
  );

  return VAULT_ENABLED ? <VaultUIProvider>{layout}</VaultUIProvider> : layout;
}

function Main() {
  const { status } = useAuth();
  if (status === "loading") {
    return <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-slate-950"><Spinner label="Loading DocMind AI…" /></div>;
  }
  return status === "guest" ? <GuestRoutes /> : <AuthedApp />;
}

// Share links look like  https://your-site/#/share/<token>  and need no login (unchanged from before).
export default function App() {
  return (
    <Routes>
      <Route path="/share/:token" element={<SharedRoute />} />
      <Route path="*" element={<Main />} />
    </Routes>
  );
}
