import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FolderGit2, Plus, Search, Pencil, Archive, RotateCcw, Trash2 } from "lucide-react";
import { Badge, EmptyState, ErrorState } from "../components/ui.jsx";
import ProjectFormModal from "../components/ProjectFormModal.jsx";
import DeleteProjectModal from "../components/DeleteProjectModal.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { fmtDate } from "../lib/format.js";
import { ANALYSIS, DOCS } from "../lib/projects.js";
import { listProjects, createProject, updateProject, archiveProject, restoreProject, deleteProject } from "../api/projects.js";

function SkeletonCards() {
  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true" aria-label="Loading projects">
      {[0, 1, 2].map((i) => (
        <div key={i} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 animate-pulse">
          <div className="h-4 w-1/2 bg-slate-200 dark:bg-slate-700 rounded mb-3" />
          <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded mb-2" />
          <div className="h-3 w-2/3 bg-slate-100 dark:bg-slate-800 rounded mb-5" />
          <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
        </div>
      ))}
    </div>
  );
}

const iconBtn = "p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600";

export default function Projects() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState("active");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState(null);
  const [formFor, setFormFor] = useState(null); // null | "new" | project
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(() => {
    setProjects(null);
    setError(null);
    listProjects({ status: tab, q: debounced })
      .then((d) => setProjects(d.projects))
      .catch((e) => setError(e.message));
  }, [tab, debounced]);

  useEffect(load, [load]);

  const save = async (values) => {
    if (formFor === "new") {
      const created = await createProject(values);
      setFormFor(null);
      showToast("Project created.");
      navigate(`/projects/${created._id}`);
    } else {
      await updateProject(formFor._id, values);
      setFormFor(null);
      showToast("Project updated.");
      load();
    }
  };

  const toggleArchive = async (p) => {
    try {
      if (p.status === "archived") await restoreProject(p._id);
      else await archiveProject(p._id);
      showToast(p.status === "archived" ? "Project restored." : "Project archived.");
      load();
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  const confirmDelete = async () => {
    await deleteProject(deleting._id);
    setDeleting(null);
    showToast("Project deleted.");
    load();
  };

  return (
    <main className="p-4 md:p-8 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div role="tablist" aria-label="Project status" className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-1">
          {[["active", "Active"], ["archived", "Archived"]].map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`text-sm font-medium px-4 py-1.5 rounded-md ${tab === key ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm" : "text-slate-500 dark:text-slate-400"}`}>{label}</button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[12rem] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search projects" placeholder="Search projects" className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600" />
        </div>
        <button onClick={() => setFormFor("new")} className="ml-auto flex items-center gap-1.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-4 py-2 rounded-lg">
          <Plus size={16} /> New project
        </button>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : projects === null ? (
        <SkeletonCards />
      ) : projects.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          {debounced ? (
            <EmptyState icon={Search} title="No matching projects" subtitle="Try a different name." />
          ) : tab === "archived" ? (
            <EmptyState icon={Archive} title="No archived projects" subtitle="Projects you archive are kept here and can be restored." />
          ) : (
            <EmptyState icon={FolderGit2} title="No projects yet" subtitle="Create a project to start. Repository import and analysis arrive in the next release." actionLabel="Create your first project" onAction={() => setFormFor("new")} />
          )}
        </div>
      ) : (
        <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((p) => (
            <li key={p._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col">
              <button onClick={() => navigate(`/projects/${p._id}`)} className="text-left p-5 flex-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 rounded-t-2xl">
                <h3 className="font-medium text-slate-900 dark:text-slate-100 truncate">{p.name}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 min-h-[2.5rem]">{p.description || "No description"}</p>
                <div className="flex flex-wrap gap-1.5 mt-4">
                  <Badge tone={ANALYSIS[p.analysisStatus]?.tone}>{ANALYSIS[p.analysisStatus]?.label}</Badge>
                  <Badge tone={DOCS[p.documentationStatus]?.tone}>{DOCS[p.documentationStatus]?.label}</Badge>
                </div>
              </button>
              <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 px-3 py-2">
                <span className="text-xs text-slate-400 dark:text-slate-500 pl-2">Updated {fmtDate(p.updatedAt)}</span>
                <div className="flex">
                  <button onClick={() => setFormFor(p)} aria-label={`Edit ${p.name}`} className={iconBtn}><Pencil size={15} /></button>
                  <button onClick={() => toggleArchive(p)} aria-label={`${p.status === "archived" ? "Restore" : "Archive"} ${p.name}`} className={iconBtn}>{p.status === "archived" ? <RotateCcw size={15} /> : <Archive size={15} />}</button>
                  <button onClick={() => setDeleting(p)} aria-label={`Delete ${p.name}`} className={iconBtn}><Trash2 size={15} /></button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {formFor && <ProjectFormModal project={formFor === "new" ? null : formFor} onClose={() => setFormFor(null)} onSave={save} />}
      {deleting && <DeleteProjectModal project={deleting} onClose={() => setDeleting(null)} onConfirm={confirmDelete} />}
    </main>
  );
}
