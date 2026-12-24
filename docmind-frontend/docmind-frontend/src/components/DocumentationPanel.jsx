import React, { useCallback, useEffect, useState } from "react";
import { BookOpenText, Download, Pencil, Eye, ShieldCheck, History, X, Sparkles } from "lucide-react";
import { Badge, ErrorState } from "./ui.jsx";
import Markdown from "./Markdown.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { fmtDate } from "../lib/format.js";
import { DOC_LABELS, CONTENT_STATUS } from "../lib/projects.js";
import { listDocs, getDoc, generateDocs, saveDoc, verifyDoc, acceptProposal, discardProposal, listVersions, getVersion, getOpenApi } from "../api/docs.js";
import { getJob, cancelJob } from "../api/repository.js";

const ACTIVE = ["queued", "running"];
const btn = "text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg px-3 py-1.5 disabled:opacity-50";
const primaryBtn = "text-sm font-medium bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-lg px-3.5 py-2";

function download(filename, text, mime = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function StatusBadges({ item }) {
  if (!item.contentStatus) return <Badge>Not generated</Badge>;
  const s = CONTENT_STATUS[item.contentStatus];
  return (
    <span className="flex flex-wrap gap-1.5">
      <Badge tone={s.tone}>{s.label}</Badge>
      {item.outdated && <Badge tone="amber">Outdated</Badge>}
      {item.proposal && <Badge tone="teal">New draft available</Badge>}
    </span>
  );
}

function Versions({ projectId, type, refreshKey }) {
  const [versions, setVersions] = useState(null);
  const [shown, setShown] = useState(null);
  useEffect(() => { listVersions(projectId, type).then(setVersions).catch(() => setVersions([])); }, [projectId, type, refreshKey]);
  if (!versions) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5 w-fit"><History size={14} /> Version history ({versions.length})</summary>
      <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
        {versions.map((v) => (
          <li key={v.version} className="py-1.5 flex items-center gap-3">
            <span className="w-10 text-slate-500">v{v.version}</span>
            <span className="flex-1 text-slate-600 dark:text-slate-400">{v.author === "ai" ? "AI" : "You"}: {v.summary || CONTENT_STATUS[v.contentStatus]?.label} · {fmtDate(v.createdAt)}</span>
            <button onClick={async () => setShown(await getVersion(projectId, type, v.version))} className="text-xs font-medium text-teal-700 dark:text-teal-400">View</button>
          </li>
        ))}
      </ul>
      {shown && (
        <div className="mt-3 border border-slate-200 dark:border-slate-700 rounded-xl p-4" aria-label={`Version ${shown.version}`}>
          <div className="flex items-center justify-between mb-2"><span className="text-xs text-slate-500">Version {shown.version} (read-only)</span><button onClick={() => setShown(null)} aria-label="Close version" className="text-slate-400"><X size={14} /></button></div>
          <Markdown>{shown.content}</Markdown>
        </div>
      )}
    </details>
  );
}

function DocViewer({ projectId, type, onChanged, onClose }) {
  const { showToast } = useToast();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("preview");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [showProposal, setShowProposal] = useState(false);
  const [vKey, setVKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setDoc(null); setError(null); setMode("preview"); setShowProposal(false);
    getDoc(projectId, type).then((d) => alive && setDoc(d)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [projectId, type]);

  const apply = async (fn, message) => {
    setBusy(true);
    try {
      const next = await fn();
      setDoc(next); setVKey((k) => k + 1); setMode("preview"); setShowProposal(false);
      if (message) showToast(message);
      onChanged?.();
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const openApi = async () => {
    try { download("openapi.json", JSON.stringify(await getOpenApi(projectId), null, 2), "application/json"); } catch (e) { showToast(e.message, "error"); }
  };

  if (error) return <ErrorState message={error} />;
  if (!doc) return <p className="text-sm text-slate-400" aria-busy="true">Loading…</p>;

  return (
    <article className="border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4" aria-label={doc.title}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium text-slate-900 dark:text-slate-100">{doc.title}</h3>
        <StatusBadges item={doc} />
        <button onClick={onClose} aria-label="Close document" className="ml-auto text-slate-400 hover:text-slate-700"><X size={16} /></button>
      </div>
      <p className="text-xs text-slate-400 dark:text-slate-500">
        Describes revision <code>{doc.sourceRevision.slice(0, 12)}</code> · version {doc.version}
        {doc.model && ` · written by ${doc.model}`}{doc.editedAt && ` · edited ${fmtDate(doc.editedAt)}`}{doc.verifiedAt && ` · verified ${fmtDate(doc.verifiedAt)}`}
      </p>

      {doc.outdated && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">The code has changed since this was written. Regenerate it to bring it up to date.</p>}

      {doc.proposal && (
        <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/30 p-4 space-y-2">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">A new AI draft is waiting. Your text has not been changed.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setShowProposal((v) => !v)} className={btn}>{showProposal ? "Hide draft" : "Preview draft"}</button>
            <button disabled={busy} onClick={() => apply(() => acceptProposal(projectId, type), "Draft accepted.")} className={primaryBtn}>Replace my text with the draft</button>
            <button disabled={busy} onClick={() => apply(() => discardProposal(projectId, type), "Draft discarded.")} className={btn}>Discard draft</button>
          </div>
          {showProposal && <div className="border-t border-teal-200 dark:border-teal-900 pt-3"><Markdown>{doc.proposal.content}</Markdown></div>}
        </div>
      )}

      {doc.warnings.length > 0 && (
        <div role="note" className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-3">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-300 mb-1">Check before relying on this</p>
          <ul className="list-disc pl-5 text-xs text-amber-800 dark:text-amber-300 space-y-0.5">{doc.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Document view" className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
          <button role="tab" aria-selected={mode === "preview"} onClick={() => setMode("preview")} className={`flex items-center gap-1 text-sm px-3 py-1 rounded-md ${mode === "preview" ? "bg-white dark:bg-slate-700 shadow-sm" : "text-slate-500"}`}><Eye size={13} /> Preview</button>
          <button role="tab" aria-selected={mode === "edit"} onClick={() => { setDraft(doc.content); setMode("edit"); }} className={`flex items-center gap-1 text-sm px-3 py-1 rounded-md ${mode === "edit" ? "bg-white dark:bg-slate-700 shadow-sm" : "text-slate-500"}`}><Pencil size={13} /> Edit</button>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {doc.contentStatus !== "verified" && <button disabled={busy} onClick={() => apply(() => verifyDoc(projectId, type), "Marked as verified.")} className={btn}><ShieldCheck size={13} className="inline mr-1" />Mark as verified</button>}
          <button onClick={() => download(`${type}.md`, doc.content)} className={btn}><Download size={13} className="inline mr-1" />Download .md</button>
          {type === "api" && <button onClick={openApi} className={btn}><Download size={13} className="inline mr-1" />OpenAPI JSON</button>}
        </div>
      </div>

      {mode === "preview" ? (
        <div data-testid="doc-preview"><Markdown>{doc.content}</Markdown></div>
      ) : (
        <div className="space-y-2">
          <textarea aria-label="Document text (Markdown)" value={draft} onChange={(e) => setDraft(e.target.value)} rows={20} className="w-full font-mono text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-teal-600" />
          <div className="flex gap-2">
            <button disabled={busy || !draft.trim()} onClick={() => apply(() => saveDoc(projectId, type, draft), "Saved. This document is now marked as edited by you.")} className={primaryBtn}>Save changes</button>
            <button onClick={() => setMode("preview")} className={btn}>Cancel</button>
          </div>
        </div>
      )}

      {doc.sources.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-slate-900 dark:text-slate-100">Sources ({doc.sources.length} files)</summary>
          <ul className="mt-2 space-y-0.5">{doc.sources.map((s) => <li key={s} className="font-mono text-xs text-slate-500 break-all">{s}</li>)}</ul>
        </details>
      )}
      <Versions projectId={projectId} type={type} refreshKey={vKey} />
    </article>
  );
}

/** Generate, read, edit and review the AI-written documentation of a project. */
export default function DocumentationPanel({ projectId, archived, onChange, pollMs = 2000 }) {
  const { showToast } = useToast();
  const [state, setState] = useState({ loading: true, error: null, types: [], canGenerate: false, aiConfigured: true, job: null });
  const [open, setOpen] = useState(null);
  const [starting, setStarting] = useState(false);
  const [listKey, setListKey] = useState(0);
  const [finished, setFinished] = useState(null); // the job that just ended, so its failures stay visible after the list refreshes

  const load = useCallback(async () => {
    try {
      const d = await listDocs(projectId);
      setState({ loading: false, error: null, ...d });
      return d;
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
      return null;
    }
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const job = state.job;
  const active = !!job && ACTIVE.includes(job.status);

  useEffect(() => {
    if (!active) return undefined;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const next = await getJob(projectId, job._id);
        if (stopped) return;
        if (ACTIVE.includes(next.status)) setState((s) => ({ ...s, job: next }));
        else { clearInterval(timer); setFinished(next); await load(); setListKey((k) => k + 1); onChange?.(); }
      } catch { /* try again on the next tick */ }
    }, pollMs);
    return () => { stopped = true; clearInterval(timer); };
  }, [active, job?._id, projectId, load, onChange, pollMs]);

  const start = async (types) => {
    setStarting(true);
    try {
      const j = await generateDocs(projectId, types);
      setFinished(null);
      setState((s) => ({ ...s, job: j }));
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setStarting(false);
    }
  };

  const cancel = async () => { try { await cancelJob(projectId, job._id); await load(); } catch (e) { showToast(e.message, "error"); } };

  const blocked = archived ? "Restore this project to generate documentation." : !state.canGenerate ? "Import and analyse code first." : !state.aiConfigured ? "AI is not configured on this server." : null;
  const stage = job?.progress?.stage || "queued";
  const stageLabel = stage.startsWith("writing:") ? `Writing: ${DOC_LABELS[stage.slice(8)] || stage.slice(8)}` : "Waiting for the worker";
  const done = finished || (job && !ACTIVE.includes(job.status) ? job : null);
  const failed = done?.status === "completed" ? done.result?.failed || [] : [];

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5" aria-labelledby="docs-heading">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="docs-heading" className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100"><BookOpenText size={17} className="text-teal-700 dark:text-teal-400" /> Documentation</h2>
        <button onClick={() => start()} disabled={!!blocked || active || starting} className={`ml-auto flex items-center gap-1.5 ${primaryBtn}`}><Sparkles size={15} /> {state.types.some((t) => t.contentStatus) ? "Regenerate all" : "Generate all"}</button>
      </div>

      {blocked && <p className="text-sm text-slate-500 dark:text-slate-400">{blocked}</p>}
      {state.error && <ErrorState message={state.error} onRetry={load} />}
      {!blocked && <p className="text-xs text-slate-400 dark:text-slate-500">Tables and lists come straight from the code analysis. AI writes the explanations from those facts only; your own edits are never overwritten.</p>}

      {active && (
        <div aria-live="polite">
          <div className="flex items-center justify-between text-sm mb-1.5"><span className="text-slate-700 dark:text-slate-300">{stageLabel}…</span><span className="text-slate-400">{Math.round(job.progress?.percent || 0)}%</span></div>
          <div role="progressbar" aria-valuenow={Math.round(job.progress?.percent || 0)} aria-valuemin={0} aria-valuemax={100} className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"><div className="h-full bg-teal-600 transition-all" style={{ width: `${Math.max(3, job.progress?.percent || 0)}%` }} /></div>
          <button onClick={cancel} className="mt-3 flex items-center gap-1 text-sm text-slate-500 hover:text-rose-600"><X size={14} /> Cancel</button>
        </div>
      )}
      {job?.status === "failed" && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">The last run failed: {job.error}</p>}
      {failed.length > 0 && (
        <div role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          <p>Some documents could not be written:</p>
          <ul className="list-disc pl-5">{failed.map((f) => <li key={f.type}>{DOC_LABELS[f.type]}: {f.error}</li>)}</ul>
        </div>
      )}

      {!state.loading && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {state.types.map((t) => (
            <li key={t.type} className="py-3 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{DOC_LABELS[t.type]}</p>
                <StatusBadges item={t} />
              </div>
              <div className="flex gap-2">
                {t.contentStatus && <button onClick={() => setOpen(open === t.type ? null : t.type)} aria-expanded={open === t.type} aria-label={`${open === t.type ? "Close" : "Open"} ${DOC_LABELS[t.type]}`} className={btn}>{open === t.type ? "Close" : "Open"}</button>}
                <button onClick={() => start([t.type])} disabled={!!blocked || active || starting} aria-label={`${t.contentStatus ? "Regenerate" : "Generate"} ${DOC_LABELS[t.type]}`} className={btn}>{t.contentStatus ? "Regenerate" : "Generate"}</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {open && <DocViewer key={`${open}-${listKey}`} projectId={projectId} type={open} onChanged={() => { load(); onChange?.(); }} onClose={() => setOpen(null)} />}
    </section>
  );
}
