import React, { useEffect, useState } from "react";
import { ErrorState, Badge } from "./ui.jsx";
import { fmtBytes } from "../lib/format.js";
import { SKIP_REASONS } from "../lib/projects.js";
import { listFiles } from "../api/repository.js";

const PAGE = 50;

/** Browsable list of the files found in the latest import. Metadata only; no source code is shown here. */
export default function ProjectFiles({ projectId, languages = [], refreshKey }) {
  const [language, setLanguage] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);

  useEffect(() => {
    let alive = true;
    setError(null);
    listFiles(projectId, { language, q, page, limit: PAGE })
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [projectId, language, q, page, refreshKey]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const control = "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600";

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-3">
        <input aria-label="Search files" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by path" className={`${control} flex-1 min-w-[10rem]`} />
        <select aria-label="Filter by language" value={language} onChange={(e) => { setLanguage(e.target.value); setPage(1); }} className={control}>
          <option value="">All languages</option>
          {languages.map((l) => <option key={l.name} value={l.name}>{l.name}</option>)}
        </select>
      </div>

      {error ? <ErrorState message={error} /> : !data ? <p className="text-sm text-slate-400" aria-busy="true">Loading files…</p> : data.files.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400 py-4">No files match.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400 uppercase tracking-wide"><th className="py-2 pr-3 font-medium">Path</th><th className="py-2 pr-3 font-medium">Language</th><th className="py-2 pr-3 font-medium text-right">Size</th><th className="py-2 font-medium">Note</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.files.map((f) => (
                <tr key={f.path}>
                  <td className="py-2 pr-3 font-mono text-xs text-slate-800 dark:text-slate-200 break-all">{f.path}</td>
                  <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">{f.language || "Unknown"}</td>
                  <td className="py-2 pr-3 text-right text-slate-500 whitespace-nowrap">{fmtBytes(f.sizeBytes)}</td>
                  <td className="py-2">{f.skipReason ? <Badge tone={f.sensitive ? "amber" : "slate"}>{SKIP_REASONS[f.skipReason] || f.skipReason}</Badge> : f.analysable ? <Badge tone="teal">Analysable</Badge> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > PAGE && (
        <div className="flex items-center justify-between mt-3 text-sm text-slate-500">
          <span>{data.total} files</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">Previous</button>
            <span>Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
