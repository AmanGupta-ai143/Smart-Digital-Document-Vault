import React, { useState } from "react";
import { Modal } from "./ui.jsx";
import { NAME_MAX, DESCRIPTION_MAX } from "../lib/projects.js";

/** Create or edit a project. `project` present means edit. onSave must throw on failure. */
export default function ProjectFormModal({ project, onClose, onSave }) {
  const [name, setName] = useState(project?.name || "");
  const [description, setDescription] = useState(project?.description || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("Give your project a name.");
    if (trimmed.length > NAME_MAX) return setError(`Name must be ${NAME_MAX} characters or fewer.`);
    setSaving(true);
    setError("");
    try {
      await onSave({ name: trimmed, description: description.trim() });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const field = "w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600";

  return (
    <Modal title={project ? "Edit project" : "New project"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="project-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name</label>
          <input id="project-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX + 20} autoFocus className={field} placeholder="e.g. Billing API" />
        </div>
        <div>
          <label htmlFor="project-description" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description <span className="text-slate-400 font-normal">(optional)</span></label>
          <textarea id="project-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={field} placeholder="What does this project do?" />
          <p className="text-xs text-slate-400 mt-1">{description.length}/{DESCRIPTION_MAX}</p>
        </div>
        {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="text-sm font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2">Cancel</button>
          <button type="submit" disabled={saving} className="text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg px-4 py-2">{saving ? "Saving…" : project ? "Save changes" : "Create project"}</button>
        </div>
      </form>
    </Modal>
  );
}
