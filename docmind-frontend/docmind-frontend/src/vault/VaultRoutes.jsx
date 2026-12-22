import React from "react";
import { Routes, Route, useNavigate, useParams } from "react-router-dom";
import { useVaultUI } from "./VaultUI.jsx";
import { PAGE_PATHS } from "../lib/nav.js";
import VaultHome from "../pages/Dashboard.jsx";
import MyDocuments from "../pages/Documents.jsx";
import DocumentDetail from "../pages/DocumentDetail.jsx";
import AIAssistant from "../pages/Assistant.jsx";
import Contacts from "../pages/Contacts.jsx";
import Reminders from "../pages/Reminders.jsx";

function useSetPage() {
  const navigate = useNavigate();
  return (key) => navigate(PAGE_PATHS[key] || "/");
}

function DetailRoute() {
  const { docId } = useParams();
  const navigate = useNavigate();
  const setPage = useSetPage();
  const ui = useVaultUI();
  return <DocumentDetail docId={docId} onBack={() => navigate("/vault/documents")} setPage={setPage} setAssistantDoc={ui.setAssistantDoc} />;
}

/** The frozen legacy vault, mounted under /vault only when VITE_ENABLE_VAULT is true. */
export default function VaultRoutes() {
  const ui = useVaultUI();
  const setPage = useSetPage();
  return (
    <Routes>
      <Route index element={<VaultHome setPage={setPage} openDoc={ui.openDoc} openUpload={ui.openUpload} />} />
      <Route path="documents" element={<MyDocuments openDoc={ui.openDoc} openUpload={() => ui.openUpload("upload")} setPage={setPage} setAssistantDoc={ui.setAssistantDoc} />} />
      <Route path="documents/:docId" element={<DetailRoute />} />
      <Route path="assistant" element={<AIAssistant initialDocId={ui.assistantDoc} openDoc={ui.openDoc} />} />
      <Route path="contacts" element={<Contacts openAddContact={ui.openAddContact} />} />
      <Route path="reminders" element={<Reminders openAddReminder={ui.openAddReminder} openDoc={ui.openDoc} />} />
    </Routes>
  );
}
