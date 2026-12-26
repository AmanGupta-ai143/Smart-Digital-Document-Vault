import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../api/client.js";

const TABS = [
  ["overview", "Overview"],
  ["system", "System Architecture"],
  ["frontend", "Frontend Architecture"],
  ["backend", "Backend Architecture"],
  ["api", "API Flow"],
  ["database", "Database Relationships"],
  ["dependencies", "Dependency Graph"],
  ["status", "Analysis Status"],
];

export default function Architecture() {
  const { projectId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const [svg, setSvg] = useState("");
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [selectedSource, setSelectedSource] = useState("");

  useEffect(() => {
    apiRequest(`/projects/${projectId}/architecture`).then(setData).catch((e) => setError(e.message));
  }, [projectId]);

  const isDiagramTab = !["overview", "status"].includes(tab);
  const diagram = isDiagramTab ? data?.diagrams?.[tab] : null;
  const validation = isDiagramTab ? data?.diagrams?.validation?.[tab] : null;

  useEffect(() => {
    let live = true;
    setSvg("");
    setError("");
    setZoom(1);
    setSelectedSource("");
    if (!diagram?.mermaid) return;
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

  async function regenerate() {
    setRegenerating(true);
    setError("");
    try {
      const res = await apiRequest(`/projects/${projectId}/architecture/generate`, { method: "POST" });
      setData(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setRegenerating(false);
    }
  }

  function downloadSvg() {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    Object.assign(document.createElement("a"), { href: url, download: `${tab}.svg` }).click();
    URL.revokeObjectURL(url);
  }

  function downloadPng() {
    if (!svg) return;
    const img = new Image();
    const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width || 1200;
      canvas.height = img.height || 800;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const pngUrl = URL.createObjectURL(blob);
        Object.assign(document.createElement("a"), { href: pngUrl, download: `${tab}.png` }).click();
        URL.revokeObjectURL(pngUrl);
      });
    };
    img.src = url;
  }

  const button = "px-3 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800";
  const filteredSources = (diagram?.sources || []).filter((s) => !filterText || s.toLowerCase().includes(filterText.toLowerCase()));

  return (
    <div className={`${fullscreen ? "fixed inset-0 z-50 bg-white dark:bg-slate-950 p-6 overflow-auto" : "p-6 max-w-7xl mx-auto"} space-y-4 text-slate-900 dark:text-slate-100`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link to={`/projects/${projectId}`} className="text-sm underline text-slate-500">← Back to project</Link>
          <h1 className="text-2xl font-semibold mt-1">Architecture Intelligence</h1>
          {data?.analysis && (
            <p className="text-sm text-slate-500">
              Revision {String(data.analysis.revision).slice(0, 12)} · Analysed {new Date(data.analysis.completedAt).toLocaleString()}
            </p>
          )}
        </div>
        {data?.analysis && (
          <button className={button} disabled={regenerating} onClick={regenerate}>
            {regenerating ? "Regenerating…" : "Regenerate Diagrams"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {TABS.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} aria-pressed={tab === key} className={`${button} ${tab === key ? "font-semibold bg-slate-200 dark:bg-slate-800" : ""}`}>
            {label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!data && !error && <p aria-busy="true" className="text-sm text-slate-500">Loading architecture…</p>}
      {data && !data.analysis && <p className="text-sm text-slate-500">Import a repository on the project page to see its architecture diagrams.</p>}

      {data?.analysis && tab === "overview" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {["system", "frontend", "backend", "api", "database", "dependencies"].map((k) => {
            const d = data.diagrams?.[k];
            const v = data.diagrams?.validation?.[k];
            return (
              <div key={k} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-medium capitalize">{k}</h2>
                  <span className={`text-xs px-2 py-0.5 rounded ${v?.validationStatus === "valid" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"}`}>
                    {v?.validationStatus || "insufficient"}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{d ? `${d.shown} of ${d.total} items · ${d.sources.length} source files` : "Insufficient source information"}</p>
                <button className={button} onClick={() => setTab(k)}>Open {k}</button>
              </div>
            );
          })}
        </div>
      )}

      {data?.analysis && tab === "status" && (
        <div className="space-y-4">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
            <h2 className="font-medium">Validation &amp; Circular Dependencies</h2>
            <p className="text-sm text-slate-500">
              Circular dependencies detected: {data.diagrams?.dependencies?.circularDependencies?.length || 0}
            </p>
            {(data.diagrams?.dependencies?.circularDependencies || []).map((cycle, idx) => (
              <div key={idx} className="text-xs font-mono bg-amber-50 dark:bg-amber-950/30 p-2 rounded">
                {cycle.join(" → ")}
              </div>
            ))}
          </div>
          <div className="space-y-2">
            {Object.entries(data.diagrams?.validation || {}).map(([k, v]) => (
              <div key={k} className="p-3 rounded border border-slate-200 dark:border-slate-800 text-sm">
                <span className="font-medium capitalize">{k}:</span> {v.validationStatus}
                {v.validationErrors?.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-amber-600 dark:text-amber-400 mt-1">
                    {v.validationErrors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {data?.analysis && isDiagramTab && !diagram && (
        <p className="text-sm text-slate-500">Insufficient source information to generate this relationship.</p>
      )}

      {diagram && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button className={button} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>Zoom out</button>
            <button className={button} onClick={() => setZoom((z) => Math.min(4, z + 0.25))}>Zoom in</button>
            <button className={button} onClick={() => setZoom(1)}>Fit to screen</button>
            <button className={button} onClick={() => setFullscreen((f) => !f)}>{fullscreen ? "Exit full-screen" : "Full-screen"}</button>
            <button className={button} disabled={!svg} onClick={downloadSvg}>Download SVG</button>
            <button className={button} disabled={!svg} onClick={downloadPng}>Download PNG</button>
            <button className={button} onClick={() => navigator.clipboard.writeText(diagram.mermaid)}>Copy Mermaid</button>
          </div>
          {validation?.validationStatus && validation.validationStatus !== "valid" && (
            <p className="text-xs text-amber-600 dark:text-amber-400">Validation: {validation.validationStatus}</p>
          )}
          {diagram.shown < diagram.total && <p className="text-sm text-slate-500">Showing {diagram.shown} of {diagram.total}.</p>}
          <div className="overflow-auto max-h-[65vh] rounded-md border border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-900">
            <div style={{ width: `${zoom * 100}%` }} dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter source files…"
                className="px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <span className="text-xs text-slate-500">{filteredSources.length} source files</span>
            </div>
            <details className="text-sm" open={Boolean(filterText)}>
              <summary className="cursor-pointer">Source references ({filteredSources.length})</summary>
              <ul className="mt-2 space-y-1 max-h-48 overflow-auto">
                {filteredSources.map((s) => (
                  <li key={s}>
                    <button onClick={() => setSelectedSource(s)} className="text-left text-xs font-mono underline break-all hover:text-blue-600">
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
            {selectedSource && (
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 text-xs">
                Selected module: <span className="font-mono font-semibold">{selectedSource}</span> —{" "}
                <Link to={`/projects/${projectId}`} className="underline text-blue-600">Open in project explorer</Link>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
