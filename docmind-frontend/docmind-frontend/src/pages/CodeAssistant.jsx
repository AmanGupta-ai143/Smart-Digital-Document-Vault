import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../api/client.js";

const SUGGESTED = ["Where is authentication implemented?", "Where are API routes defined?", "Which files handle database operations?"];

export default function CodeAssistant() {
  const { projectId } = useParams();
  const [chat, setChat] = useState([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(text) {
    const q = text.trim();
    if (q.length < 3 || busy) return;
    setBusy(true);
    setError("");
    try {
      const reply = await apiRequest(`/projects/${projectId}/assistant/ask`, { method: "POST", body: { question: q } });
      setChat((c) => [...c, { q, ...reply }]);
      setQuestion("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const control = "rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm";

  return (
    <div className="space-y-4 max-w-3xl text-slate-900 dark:text-slate-100">
      <Link to={`/projects/${projectId}`} className="text-sm underline">Back to project</Link>
      <h1 className="text-2xl font-semibold">Codebase assistant</h1>
      <div className="flex flex-wrap gap-2">
        {SUGGESTED.map((s) => <button key={s} className={control} disabled={busy} onClick={() => ask(s)}>{s}</button>)}
      </div>
      {chat.map((m, i) => (
        <article key={i} className="space-y-2">
          <h2 className="font-semibold">{m.q}</h2>
          <p className="whitespace-pre-wrap">{m.answer}</p>
          <ul className="text-sm text-slate-500">
            {m.sources.map((s) => <li key={s.id} className="break-all">[{s.id}] {s.file}{s.line ? `, line ${s.line}` : ""} {s.name}</li>)}
          </ul>
        </article>
      ))}
      {busy && <p aria-busy="true">Searching the codebase…</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-2">
        <input aria-label="Your question" className={`${control} flex-1`} value={question} maxLength={500} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask(question)} />
        <button className={control} disabled={busy} onClick={() => ask(question)}>Ask</button>
        <button className={control} disabled={!chat.length} onClick={() => setChat([])}>Clear</button>
      </div>
    </div>
  );
}
