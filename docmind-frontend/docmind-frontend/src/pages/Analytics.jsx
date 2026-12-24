import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client.js";

export default function Analytics() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest("/analytics/overview").then(setData).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-4 text-slate-900 dark:text-slate-100">
      <h1 className="text-2xl font-semibold">Workspace Analytics</h1>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-500">Loading analytics…</p>}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {[
            ["Total Projects", data.totalProjects],
            ["Analyzed Files", data.totalFiles],
            ["Extracted Symbols", data.totalSymbols],
            ["Documentation Sections", data.totalDocs],
            ["Pending Suggestions", data.pendingSuggestions],
            ["Failed Jobs", data.failedJobs],
          ].map(([label, value]) => (
            <div key={label} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{label}</div>
              <div className="text-2xl font-semibold mt-1">{value}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
