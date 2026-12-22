import React, { useCallback, useEffect, useRef, useState } from "react";
import { GitBranch, UploadCloud, X } from "lucide-react";
import { Badge, Modal } from "./ui.jsx";
import ProjectFiles from "./ProjectFiles.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { fmtBytes, fmtDate } from "../lib/format.js";
import { JOB_STAGES, SKIP_REASONS } from "../lib/projects.js";
import { getRepository, uploadZip, getJob, cancelJob, removeRepository } from "../api/repository.js";

const ACTIVE = ["queued", "running"];

const Stat = ({ label, value, hint }) => (
  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3">
    <p className="text-xl font-semibold text-slate-900 dark:text-slate-100">{value}</p>
    <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
    {hint && <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{hint}</p>}
  </div>
);

function Summary({ analysis }) {
  const analysable = analysis.languages.filter((l) => l.analysable).map((l) => l.name);
  const maxFiles = Math.max(1, ...analysis.languages.map((l) => l.files));
  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        <strong>{analysis.supportedFiles}</strong> of <strong>{analysis.totalFiles}</strong> files can be analysed today
        {analysable.length ? ` (${analysable.join(", ")})` : ""}. The rest are listed but not yet understood in depth.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Stat label="Files" value={analysis.totalFiles} />
        <Stat label="Analysable" value={analysis.supportedFiles} />
        <Stat label="Not yet analysable" value={analysis.unsupportedFiles} />
        <Stat label="Ignored" value={analysis.ignoredFiles} hint="node_modules, build output…" />
        <Stat label="Possible secrets" value={analysis.sensitiveFiles} hint="listed, never read" />
        <Stat label="Skipped" value={analysis.skippedCount} />
      </div>

      {analysis.truncated && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">This archive has more files than the limit, so some were left out of the inventory.</p>}
      {analysis.sensitiveFiles > 0 && <p className="text-sm text-slate-500 dark:text-slate-400">Files that often hold secrets (such as .env or private keys) are recorded by name only. Their contents are never read or sent to AI.</p>}

      {analysis.languages.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2">Languages</h3>
          <ul className="space-y-1.5">
            {analysis.languages.map((l) => (
              <li key={l.name} className="flex items-center gap-3 text-sm">
                <span className="w-28 shrink-0 text-slate-700 dark:text-slate-300">{l.name}</span>
                <span className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"><span className="block h-full bg-teal-600 rounded-full" style={{ width: `${Math.max(4, (l.files / maxFiles) * 100)}%` }} /></span>
                <span className="w-20 text-right text-slate-500 shrink-0">{l.files} {l.files === 1 ? "file" : "files"}</span>
                <span className="w-24 shrink-0">{l.analysable ? <Badge tone="teal">Analysable</Badge> : <Badge>Detected only</Badge>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.unrecognisedExtensions.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2">Unrecognised file types</h3>
          <div className="flex flex-wrap gap-1.5">{analysis.unrecognisedExtensions.map((u) => <Badge key={u.ext}>{u.ext} ({u.count})</Badge>)}</div>
        </div>
      )}

      {analysis.skipped.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-slate-900 dark:text-slate-100">Skipped files ({analysis.skippedCount})</summary>
          <ul className="mt-2 space-y-1 text-slate-600 dark:text-slate-400">
            {analysis.skipped.map((s, i) => <li key={`${s.path}-${i}`}><span className="font-mono text-xs break-all">{s.path}</span>: {SKIP_REASONS[s.reason] || s.reason}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Import code into a project (ZIP), follow the background job, and see what was found. */
export default function RepositoryPanel({ projectId, archived, onChange, pollMs = 2000 }) {
  const { showToast } = useToast();
  const fileInput = useRef(null);
  const [state, setState] = useState({ loading: true, error: null, repository: null, analysis: null, job: null });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [filesKey, setFilesKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const d = await getRepository(projectId);
      setState({ loading: false, error: null, ...d });
      return d;
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
      return null;
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const jobId = state.job?._id;
  const jobStatus = state.job?.status;
  const active = ACTIVE.includes(jobStatus);

  // Follow the job until it ends, then reload everything once.
  useEffect(() => {
    if (!active) return undefined;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const job = await getJob(projectId, jobId);
        if (stopped) return;
        if (ACTIVE.includes(job.status)) {
          setState((s) => ({ ...s, job }));
        } else {
          clearInterval(timer);
          await load();
          setFilesKey((k) => k + 1);
          onChange?.();
        }
      } catch { /* a missed poll is fine; try again on the next tick */ }
    }, pollMs);
    return () => { stopped = true; clearInterval(timer); };
  }, [active, jobId, projectId, load, onChange, pollMs]);

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError("");
    if (!/\.zip$/i.test(file.name)) return setUploadError("Choose a .zip file.");
    setUploading(true);
    try {
      const { repository, job } = await uploadZip(projectId, file);
      setState((s) => ({ ...s, repository, job, error: null }));
      onChange?.();
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const cancel = async () => {
    try {
      await cancelJob(projectId, jobId);
      await load();
      onChange?.();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const remove = async () => {
    await removeRepository(projectId);
    setConfirmRemove(false);
    showToast("Imported code removed.");
    await load();
    onChange?.();
  };

  const { repository, analysis, job } = state;
  const stuckQueued = job?.status === "queued" && Date.now() - new Date(job.createdAt).getTime() > 30000;
  const pickLabel = repository ? "Replace ZIP" : "Choose a ZIP file";

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5" aria-labelledby="repo-heading">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="repo-heading" className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100"><GitBranch size={17} className="text-teal-700 dark:text-teal-400" /> Repository</h2>
        <div className="ml-auto flex gap-2">
          {repository && !active && <button onClick={() => setConfirmRemove(true)} className="text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 rounded-lg px-3 py-2">Remove code</button>}
          <input ref={fileInput} type="file" accept=".zip,application/zip" onChange={choose} className="sr-only" aria-label="ZIP file" tabIndex={-1} />
          <button onClick={() => fileInput.current?.click()} disabled={uploading || active || archived} className="flex items-center gap-1.5 text-sm font-medium bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-lg px-3.5 py-2">
            <UploadCloud size={15} /> {uploading ? "Uploading…" : pickLabel}
          </button>
        </div>
      </div>

      {archived && <p className="text-sm text-slate-500">Restore this project to import code.</p>}
      {uploadError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{uploadError}</p>}
      {state.error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      {state.loading && <p className="text-sm text-slate-400" aria-busy="true">Loading…</p>}

      {!state.loading && !repository && !active && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Upload a ZIP of your project. It is scanned in the background and never executed. Folders such as <code>node_modules</code> and <code>.git</code> are ignored. GitHub import is coming later.
        </p>
      )}

      {active && (
        <div aria-live="polite">
          <div className="flex items-center justify-between text-sm mb-1.5">
            <span className="text-slate-700 dark:text-slate-300">{JOB_STAGES[job.progress?.stage] || "Working"}…</span>
            <span className="text-slate-400">{Math.round(job.progress?.percent || 0)}%</span>
          </div>
          <div role="progressbar" aria-valuenow={Math.round(job.progress?.percent || 0)} aria-valuemin={0} aria-valuemax={100} className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-teal-600 transition-all" style={{ width: `${Math.max(3, job.progress?.percent || 0)}%` }} />
          </div>
          {stuckQueued && <p className="text-xs text-amber-700 dark:text-amber-400 mt-2">Still waiting. If this lasts, the background worker service may not be running.</p>}
          <button onClick={cancel} className="mt-3 flex items-center gap-1 text-sm text-slate-500 hover:text-rose-600"><X size={14} /> Cancel import</button>
        </div>
      )}

      {job?.status === "failed" && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">The last import failed: {job.error}</p>}
      {job?.status === "cancelled" && <p className="text-sm text-slate-500">The last import was cancelled.</p>}

      {repository && (
        <p className="text-xs text-slate-400 dark:text-slate-500">
          {repository.archive?.fileName} · {fmtBytes(repository.archive?.sizeBytes)} · revision <code>{repository.revision?.slice(0, 12)}</code>
          {repository.lastImportedAt && ` · imported ${fmtDate(repository.lastImportedAt)}`}
        </p>
      )}

      {analysis && !active && <Summary analysis={analysis} />}
      {analysis && !active && (
        <div>
          <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2">Files</h3>
          <ProjectFiles projectId={projectId} languages={analysis.languages} refreshKey={filesKey} />
        </div>
      )}

      {confirmRemove && (
        <Modal title="Remove imported code?" onClose={() => setConfirmRemove(false)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">The stored archive and the file inventory will be deleted. The project itself stays.</p>
          <div className="flex justify-end gap-2 mt-5">
            <button onClick={() => setConfirmRemove(false)} className="text-sm font-medium border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2">Cancel</button>
            <button onClick={remove} className="text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg px-4 py-2">Remove code</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
