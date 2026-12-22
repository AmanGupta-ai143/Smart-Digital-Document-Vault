import React, { createContext, useContext, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../context/ToastContext.jsx";
import { useContacts, useReminders } from "../hooks/useContactsReminders.js";
import { useDocuments } from "../hooks/useDocuments.js";
import UploadModal from "../components/UploadModal.jsx";
import AddContactModal from "../components/AddContactModal.jsx";
import AddReminderModal from "../components/AddReminderModal.jsx";
import SearchPanel from "../components/SearchPanel.jsx";
import { PAGE_PATHS } from "../lib/nav.js";

const VaultUIContext = createContext(null);

/** null when the legacy vault is switched off, so shell code can simply check for it. */
export const useVaultUI = () => useContext(VaultUIContext);

/**
 * Owns the legacy vault's shared UI state (upload, search, add-contact and add-reminder modals).
 * It is only mounted when VITE_ENABLE_VAULT is true, so a normal session makes no vault requests.
 */
export function VaultUIProvider({ children }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { addContact } = useContacts();
  const { addReminder } = useReminders();
  const { documents: reminderDocs } = useDocuments({ archived: "false", limit: 100 });

  const [showUpload, setShowUpload] = useState(false);
  const [uploadMode, setUploadMode] = useState("upload");
  const [showAddContact, setShowAddContact] = useState(false);
  const [showAddReminder, setShowAddReminder] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [assistantDoc, setAssistantDoc] = useState(null);

  const setPage = (key) => navigate(PAGE_PATHS[key] || "/");

  const value = useMemo(
    () => ({
      openUpload: (mode) => { setUploadMode(mode === "scan" ? "scan" : "upload"); setShowUpload(true); },
      openSearch: () => setShowSearch(true),
      openAddContact: () => setShowAddContact(true),
      openAddReminder: () => setShowAddReminder(true),
      openDoc: (id) => navigate(`/vault/documents/${id}`),
      assistantDoc,
      setAssistantDoc,
    }),
    [assistantDoc, navigate]
  );

  return (
    <VaultUIContext.Provider value={value}>
      {children}
      {showUpload && (
        <UploadModal
          mode={uploadMode}
          onClose={() => { setShowUpload(false); setUploadMode("upload"); }}
          onComplete={() => { setShowUpload(false); setUploadMode("upload"); showToast("Document uploaded and organized."); navigate("/vault/documents"); }}
        />
      )}
      {showAddContact && (
        <AddContactModal onClose={() => setShowAddContact(false)} onSave={async (form) => { await addContact(form); setShowAddContact(false); showToast("Contact saved."); }} />
      )}
      {showAddReminder && (
        <AddReminderModal documents={reminderDocs} onClose={() => setShowAddReminder(false)} onSave={async (form) => { await addReminder(form); setShowAddReminder(false); showToast("Reminder created."); }} />
      )}
      {showSearch && <SearchPanel onClose={() => setShowSearch(false)} openDoc={value.openDoc} setPage={setPage} />}
    </VaultUIContext.Provider>
  );
}
