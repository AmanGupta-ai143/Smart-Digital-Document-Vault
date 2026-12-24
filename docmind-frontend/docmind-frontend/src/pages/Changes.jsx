import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../api/client.js";

export default function Changes() {
  const { projectId } = useParams();
  const [data, setData] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest(`/projects/${projectId}/changes`).then(setData).catch((e) => setError(e.message));
  }, [projectId]);

  async function loadSuggestions(changeId) {
    try {
      const list = await apiRequest(`/projects/${projectId}/changes/${changeId}/suggestions`);
      setSuggestions(list);
    } catch (e) {
      setError(e.message);
    }
  }

  async function review(suggestionId, action) {
    try {
      const updated = await apiRequest(`/projects/${projectId}/changes/suggestions/${suggestionId}/${action}`, { method: "POST" });
      setSuggestions((s) => s.map((item) => (item._id === suggestionId ? updated : item)));
    } catch (e) {
      setError(e.message);
    }
  }

  const changes = (data?.changes || []).filter((c) => {
    if (filter === "all") return true;
    return (c.impactSummary || []).includes(filter);
  });

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-4 text-slate-900 dark:text-slate-100">
      <Link to={`/projects/${projectId}`} className="text-sm underline text-slate-500">← Back to project</Link>
      <h1 className="text-2xl font-semibold">Change Intelligence</h1>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {["all", "api", "database", "security", "architecture"].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 capitalize ${filter === f ? "bg-slate-200 dark:bg-slate-800 font-semibold" : ""}`}
          >
            {f}
          </button>
        ))}
      </div>

      {changes.length === 0 ? (
        <p className="text-sm text-slate-500">No change records yet.</p>
      ) : (
        <div className="space-y-3">
          {changes.map((c) => (
            <div key={c._id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-mono">{c.previousRevision || "initial"} → {c.currentRevision}</span>
                <button onClick={() => loadSuggestions(c._id)} className="text-xs underline text-blue-600">View Suggestions</button>
              </div>
              <p className="text-xs text-slate-500">
                Changed files: {c.changedFiles?.length || 0} · Impacted sections: {(c.impactSummary || []).join(", ") || "none"}
              </p>
            </div>
          ))}
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold">Documentation Update Suggestions</h2>
          {suggestions.map((s) => (
            <div key={s._id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase">{s.sectionType}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{s.reviewStatus}</span>
              </div>
              <p className="text-sm">{s.proposedContent}</p>
              {s.reviewStatus === "pending" && (
                <div className="flex gap-2">
                  <button onClick={() => review(s._id, "approve")} className="px-3 py-1 text-xs rounded bg-emerald-600 text-white">Approve</button>
                  <button onClick={() => review(s._id, "reject")} className="px-3 py-1 text-xs rounded border border-red-400 text-red-600">Reject</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
