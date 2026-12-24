import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../api/client.js";

const TABS = [["dependencies", "Module dependencies"], ["api", "API flow"], ["database", "Database"]];

export default function Architecture() {
  const { projectId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("dependencies");
  const [svg, setSvg] = useState("");
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    apiRequest(`/projects/${projectId}/architecture`).then(setData).catch((e) => setError(e.message));
  }, [projectId]);

  const diagram = data?.diagrams?.[tab];
  useEffect(() => {
    let live = true;
    setSvg("");
    setError("");
    setZoom(1);
    if (!diagram) return;
    import("mermaid")
      .then(async ({ default: mermaid }) => {
        const dark = document.documentElement.classList.contains("dark");
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "neutral" });
        const out = await mermaid.render(`arch-${tab}-${Date.now()}`, diagram.mermaid);
        if (live) setSvg(out.svg);
      })
      .catch(() => live && setError("This diagram could not be drawn. You can still copy its source."));
    return () => { live = false; };
  }, [diagram, tab]);

  function download() {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    Object.assign(document.createElement("a"), { href: url, download: `${tab}.svg` }).click();
    URL.revokeObjectURL(url);
  }

  const button = "px-3 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 disabled:opacity-40";

  return (
    <div className="space-y-4 text-slate-900 dark:text-slate-100">
      <Link to={`/projects/${projectId}`} className="text-sm underline">Back to project</Link>
      <h1 className="text-2xl font-semibold">Architecture</h1>
      {data?.analysis && (
        <p className="text-sm text-slate-500">
          Revision {String(data.analysis.revision).slice(0, 12)}, analysed {new Date(data.analysis.completedAt).toLocaleString()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} aria-pressed={tab === key} className={`${button} ${tab === key ? "font-semibold bg-slate-200 dark:bg-slate-800" : ""}`}>{label}</button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p aria-busy="true">Loading diagrams…</p>}
      {data && !data.analysis && <p>Import a repository on the project page to see its diagrams.</p>}
      {data?.analysis && !diagram && <p>Insufficient source information to generate this relationship.</p>}
      {diagram && (
        <>
          <div className="flex flex-wrap gap-2">
            <button className={button} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>Zoom out</button>
            <button className={button} onClick={() => setZoom((z) => Math.min(4, z + 0.25))}>Zoom in</button>
            <button className={button} disabled={!svg} onClick={download}>Download SVG</button>
            <button className={button} onClick={() => navigator.clipboard.writeText(diagram.mermaid)}>Copy Mermaid source</button>
          </div>
          {diagram.shown < diagram.total && <p className="text-sm">Showing {diagram.shown} of {diagram.total}.</p>}
          <div className="overflow-auto max-h-[70vh] rounded-md border border-slate-200 dark:border-slate-800 p-3">
            <div style={{ width: `${zoom * 100}%` }} dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
          <details className="text-sm">
            <summary>Source files ({diagram.sources.length})</summary>
            <ul>{diagram.sources.map((s) => <li key={s} className="break-all">{s}</li>)}</ul>
          </details>
        </>
      )}
    </div>
  );
}
