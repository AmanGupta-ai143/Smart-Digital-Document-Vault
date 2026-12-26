import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, Archive, RotateCcw, Trash2, ScanSearch, BookOpenText } from "lucide-react";
import { Badge, ErrorState } from "../components/ui.jsx";
import ProjectFormModal from "../components/ProjectFormModal.jsx";
import DeleteProjectModal from "../components/DeleteProjectModal.jsx";
import RepositoryPanel from "../components/RepositoryPanel.jsx";
// Loaded on demand: it brings the Markdown renderer, which most pages do not need.
const DocumentationPanel = lazy(() => import("../components/DocumentationPanel.jsx"));
import { useToast } from "../context/ToastContext.jsx";
import { fmtDate } from "../lib/format.js";
import { ANALYSIS, DOCS } from "../lib/projects.js";
import { getProject, updateProject, archiveProject, restoreProject, deleteProject } from "../api/projects.js";

const Panel = ({ icon: Icon, title, children }) => (
  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
    <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 mb-3"><Icon size={17} className="text-teal-700 dark:text-teal-400" /> {title}</h2>
    {children}
  </section>
);

export default function ProjectOverview() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [project, setProject] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getProject(projectId).then(setProject).catch((e) => setError(e.message));
  }, [projectId]);
  useEffect(load, [load]);

  if (error) {
    return (
      <main className="p-4 md:p-8 max-w-4xl mx-auto">
        <ErrorState message={error} onRetry={load} />
        <div className="text-center"><button onClick={() => navigate("/projects")} className="text-sm font-medium text-teal-700 dark:text-teal-400">← Back to projects</button></div>
      </main>
    );
  }
  if (!project) return <main className="p-8 max-w-4xl mx-auto" aria-busy="true"><div className="h-6 w-1/3 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" /></main>;

  const archived = project.status === "archived";
  const btn = "flex items-center gap-1.5 text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg px-3 py-2";

  const toggleArchive = async () => {
    try {
      setProject(archived ? await restoreProject(project._id) : await archiveProject(project._id));
      showToast(archived ? "Project restored." : "Project archived.");
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  return (
    <main className="p-4 md:p-8 max-w-5xl mx-auto space-y-6">
      <button onClick={() => navigate("/projects")} className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"><ArrowLeft size={15} /> Projects</button>

      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-2xl text-slate-900 dark:text-slate-100 break-words">{project.name}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{project.description || "No description"}</p>
          {archived && <div className="mt-2"><Badge tone="amber">Archived</Badge></div>}
        </div>
        <div className="flex gap-2">
          <button onClick={() => setEditing(true)} className={btn}><Pencil size={14} /> Edit</button>
          <button onClick={toggleArchive} className={btn}>{archived ? <><RotateCcw size={14} /> Restore</> : <><Archive size={14} /> Archive</>}</button>
          <button onClick={() => setDeleting(true)} className={`${btn} hover:text-rose-600`} aria-label="Delete project"><Trash2 size={14} /></button>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Panel icon={ScanSearch} title="Analysis">
          <Badge tone={ANALYSIS[project.analysisStatus]?.tone}>{ANALYSIS[project.analysisStatus]?.label}</Badge>
          {project.techStack?.languages?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">{project.techStack.languages.map((l) => <Badge key={l} tone="teal">{l}</Badge>)}</div>
          )}
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">{project.lastAnalysedAt ? `Last analysed ${fmtDate(project.lastAnalysedAt)}` : "Languages are detected after code is imported."}</p>
        </Panel>
        <Panel icon={BookOpenText} title="Documentation">
          <Badge tone={DOCS[project.documentationStatus]?.tone}>{DOCS[project.documentationStatus]?.label}</Badge>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">Generate it in the Documentation section below.</p>
        </Panel>
      </div>

      <Link to={`/projects/${project._id}/architecture`} className="inline-block text-sm underline">View architecture diagrams</Link>
      <Link to={`/projects/${project._id}/assistant`} className="inline-block text-sm underline ml-4">Ask about this code</Link>
      <RepositoryPanel projectId={project._id} archived={archived} onChange={load} />
      <Suspense fallback={<p className="text-sm text-slate-400" aria-busy="true">Loading documentation…</p>}>
        <DocumentationPanel projectId={project._id} archived={archived} onChange={load} />
      </Suspense>

      <dl className="text-sm grid grid-cols-2 gap-y-2 max-w-md text-slate-600 dark:text-slate-400">
        <dt>Created</dt><dd className="text-slate-900 dark:text-slate-100">{fmtDate(project.createdAt)}</dd>
        <dt>Last updated</dt><dd className="text-slate-900 dark:text-slate-100">{fmtDate(project.updatedAt)}</dd>
      </dl>

      {editing && (
        <ProjectFormModal project={project} onClose={() => setEditing(false)} onSave={async (v) => { setProject(await updateProject(project._id, v)); setEditing(false); showToast("Project updated."); }} />
      )}
      {deleting && (
        <DeleteProjectModal project={project} onClose={() => setDeleting(false)} onConfirm={async () => { await deleteProject(project._id); showToast("Project deleted."); navigate("/projects"); }} />
      )}
    </main>
  );
}
