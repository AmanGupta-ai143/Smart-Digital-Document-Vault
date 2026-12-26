import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../api/client.js";

const SUGGESTED = [
  "Where is authentication implemented?",
  "Explain the application's folder structure.",
  "Which files handle database operations?",
  "Where are API routes defined?",
  "How does user registration work?",
  "Which modules use the Gemini API?",
];

export default function CodeAssistant() {
  const { projectId } = useParams();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [chat, setChat] = useState([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest(`/projects/${projectId}/assistant/conversations`)
      .then((list) => {
        setConversations(list);
        if (list.length > 0) {
          setActiveId(list[0]._id);
          setChat(toPairs(list[0].messages || []));
        }
      })
      .catch(() => {});
  }, [projectId]);

  function toPairs(msgs) {
    const pairs = [];
    for (let i = 0; i < msgs.length; i++) {
      if (msgs[i].role === "user") {
        const next = msgs[i + 1]?.role === "assistant" ? msgs[i + 1] : null;
        pairs.push({
          q: msgs[i].content,
          answer: next?.content || "",
          sources: next?.sources || [],
          confidence: next?.confidence || "none",
          retrievalCount: next?.retrievalCount || 0,
        });
        if (next) i++;
      }
    }
    return pairs;
  }

  async function newConversation() {
    try {
      const conv = await apiRequest(`/projects/${projectId}/assistant/conversations`, {
        method: "POST",
        body: { title: "New Conversation" },
      });
      setConversations((c) => [conv, ...c]);
      setActiveId(conv._id);
      setChat([]);
    } catch (e) {
      setError(e.message);
    }
  }

  async function deleteConversation(id) {
    try {
      await apiRequest(`/projects/${projectId}/assistant/conversations/${id}`, { method: "DELETE" });
      const remaining = conversations.filter((c) => c._id !== id);
      setConversations(remaining);
      if (activeId === id) {
        setActiveId(remaining[0]?._id || null);
        setChat(remaining[0] ? toPairs(remaining[0].messages || []) : []);
      }
    } catch (e) {
      setError(e.message);
    }
  }

  async function clearMessages() {
    if (activeId) {
      await apiRequest(`/projects/${projectId}/assistant/conversations/${activeId}`, {
        method: "PATCH",
        body: { clearMessages: true },
      }).catch(() => {});
    }
    setChat([]);
  }

  async function ask(text) {
    const q = text.trim();
    if (q.length < 3 || busy) return;
    setBusy(true);
    setError("");
    try {
      const reply = await apiRequest(`/projects/${projectId}/assistant/ask`, {
        method: "POST",
        body: { question: q, conversationId: activeId },
      });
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
    <div className="p-6 max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-6 text-slate-900 dark:text-slate-100">
      <aside className="space-y-3 md:col-span-1">
        <Link to={`/projects/${projectId}`} className="text-sm underline text-slate-500">← Back to project</Link>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm">Conversations</h2>
          <button onClick={newConversation} className="text-xs px-2 py-1 rounded border border-slate-300 dark:border-slate-700">+ New</button>
        </div>
        <ul className="space-y-1">
          {conversations.map((c) => (
            <li key={c._id} className={`flex items-center justify-between text-xs p-2 rounded cursor-pointer ${activeId === c._id ? "bg-slate-200 dark:bg-slate-800 font-medium" : "hover:bg-slate-100 dark:hover:bg-slate-900"}`}>
              <button className="truncate text-left flex-1" onClick={() => { setActiveId(c._id); setChat(toPairs(c.messages || [])); }}>
                {c.title}
              </button>
              <button aria-label="Delete conversation" onClick={() => deleteConversation(c._id)} className="ml-2 text-slate-400 hover:text-red-500">×</button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="space-y-4 md:col-span-3">
        <h1 className="text-2xl font-semibold">Codebase Assistant</h1>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED.map((s) => (
            <button key={s} className={control} disabled={busy} onClick={() => ask(s)}>{s}</button>
          ))}
        </div>

        <div className="space-y-4">
          {chat.map((m, i) => (
            <article key={i} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-sm">{m.q}</h2>
                {m.confidence && m.confidence !== "none" && (
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    Confidence: {m.confidence} · {m.retrievalCount} retrieved
                  </span>
                )}
              </div>
              <p className="whitespace-pre-wrap text-sm">{m.answer}</p>
              {m.sources?.length > 0 && (
                <ul className="text-xs text-slate-500 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {m.sources.map((s) => (
                    <li key={s.id} className="break-all">
                      <Link to={`/projects/${projectId}`} className="underline hover:text-blue-600">
                        [{s.id}] {s.file}{s.line ? `, line ${s.line}` : ""} {s.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>

        {busy && <p aria-busy="true" className="text-sm text-slate-500">Searching the codebase…</p>}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex gap-2">
          <input
            aria-label="Your question"
            placeholder="Ask about files, routes, models, or architecture…"
            className={`${control} flex-1`}
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ask(question)}
          />
          <button className={control} disabled={busy} onClick={() => ask(question)}>Ask</button>
          <button className={control} disabled={!chat.length} onClick={clearMessages}>Clear</button>
        </div>
      </main>
    </div>
  );
}
