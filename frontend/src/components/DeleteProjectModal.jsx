import React, { useState } from "react";
import { Modal } from "./ui.jsx";

export default function DeleteProjectModal({ project, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Delete project?" onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        <strong>{project.name}</strong> will be permanently deleted. This cannot be undone. Consider archiving it instead if you may need it again.
      </p>
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400 mt-3">{error}</p>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="text-sm font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2">Cancel</button>
        <button onClick={confirm} disabled={busy} className="text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg px-4 py-2">{busy ? "Deleting…" : "Delete project"}</button>
      </div>
    </Modal>
  );
}
