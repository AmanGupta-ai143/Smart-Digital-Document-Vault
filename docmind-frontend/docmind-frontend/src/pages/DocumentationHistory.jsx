import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../api/client.js";

export default function DocumentationHistory() {
  const { projectId } = useParams();
  const [versions, setVersions] = useState([]);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [diff, setDiff] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest(`/projects/${projectId}/documentation/history`).then(setVersions).catch((e) => setError(e.message));
  }, [projectId]);

  async function compare() {
    if (!fromId || !toId) return;
    const v = versions.find((x) => x._id === fromId);
    if (!v) return;
    try {
      const res = await apiRequest(`/documentation/${v.documentationId}/versions/compare?from=${fromId}&to=${toId}`);
      setDiff(res);
    } catch (e) {
      setError(e.message);
    }
  }

  async function restore(v) {
    if (!window.confirm(`Restore version ${v.versionNumber}? This will create a new version.`)) return;
    try {
      const created = await apiRequest(`/documentation/${v.documentationId}/versions/${v._id}/restore`, { method: "POST" });
      setVersions((list) => [created, ...list]);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-4 text-slate-900 dark:text-slate-100">
      <Link to={`/projects/${projectId}`} className="text-sm underline text-slate-500">← Back to project</Link>
      <h1 className="text-2xl font-semibold">Documentation Version History</h1>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {versions.length >= 2 && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded border border-slate-200 dark:border-slate-800">
          <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="px-2 py-1 text-sm rounded border border-slate-300 dark:border-slate-700 bg-transparent">
            <option value="">From version…</option>
            {versions.map((v) => <option key={v._id} value={v._id}>v{v.versionNumber} ({v.sourceType})</option>)}
          </select>
          <select value={toId} onChange={(e) => setToId(e.target.value)} className="px-2 py-1 text-sm rounded border border-slate-300 dark:border-slate-700 bg-transparent">
            <option value="">To version…</option>
            {versions.map((v) => <option key={v._id} value={v._id}>v{v.versionNumber} ({v.sourceType})</option>)}
          </select>
          <button onClick={compare} className="px-3 py-1 text-sm rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">Compare</button>
        </div>
      )}

      {diff && (
        <div className="p-3 rounded border border-slate-200 dark:border-slate-800 font-mono text-xs max-h-64 overflow-auto">
          {diff.diff.map((d, i) => (
            <div key={i} className={d.type === "added" ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300" : d.type === "removed" ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300" : ""}>
              {d.type === "added" ? "+ " : d.type === "removed" ? "- " : "  "}{d.line}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {versions.map((v) => (
          <div key={v._id} className="p-3 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between text-sm">
            <div>
              <span className="font-semibold">v{v.versionNumber}</span> · {v.sourceType} · {v.verificationStatus || "draft"}
              <div className="text-xs text-slate-500">{new Date(v.createdAt).toLocaleString()}</div>
            </div>
            <button onClick={() => restore(v)} className="px-3 py-1 text-xs rounded border border-slate-300 dark:border-slate-700">Restore</button>
          </div>
        ))}
      </div>
    </div>
  );
}
