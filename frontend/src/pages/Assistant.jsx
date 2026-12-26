import React, { useState, useRef, useEffect } from "react";
import { Send, Bot } from "lucide-react";
import { useDocuments } from "../hooks/useDocuments.js";
import { askDocuments } from "../api/documents.js";

export default function AIAssistant({ initialDocId, openDoc }) {
  const { documents } = useDocuments({ archived: "false", limit: 100 });
  const [scope, setScope] = useState(initialDocId ? "one" : "all");
  const [scopeDocId, setScopeDocId] = useState(initialDocId || "");
  const [messages, setMessages] = useState([
    { role: "ai", text: "Hi — ask me anything about your documents. I'll only look at the ones in scope below.", sources: [], suggestions: ["Find my expiring documents", "Summarize my recent documents", "What reminders do I have?", "Which documents need my attention?"] },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const docByName = (name) => documents.find((d) => d.fileName === name);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => { if (!scopeDocId && documents[0]) setScopeDocId(documents[0]._id); }, [documents]); // eslint-disable-line

  const send = async (text) => {
    const q = text ?? input;
    if (!q.trim() || sending) return;
    setMessages((m) => [...m, { role: "user", text: q }]);
    setInput("");
    setSending(true);
    try {
      const documentIds = scope === "one" && scopeDocId ? [scopeDocId] : [];
      const result = await askDocuments(q, documentIds);
      setMessages((m) => [...m, { role: "ai", text: result.answer, sources: result.sourceDocuments || [], suggestions: result.followUpQuestions || [] }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "ai", text: `Sorry, I couldn't get an answer: ${err.message}`, sources: [], suggestions: [] }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="p-5 md:p-8 max-w-4xl mx-auto flex flex-col h-[calc(100vh-64px)]">
      <div className="mb-4">
        <h1 className="font-serif text-2xl text-slate-900 dark:text-neutral-100">Ask DocMind AI</h1>
        <p className="text-slate-500 text-sm mt-1 dark:text-neutral-400">Search, understand, and explore your documents using natural language.</p>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs text-slate-500 dark:text-neutral-400">Scope:</span>
        <button onClick={() => setScope("all")} className={`text-xs px-2.5 py-1 rounded-full border ${scope === "all" ? "bg-slate-900 dark:bg-teal-700 text-white border-slate-900 dark:border-teal-700" : "border-slate-200 dark:border-neutral-700 text-slate-600 dark:text-neutral-400"}`}>All Documents</button>
        <select value={scopeDocId} onChange={(e) => { setScopeDocId(e.target.value); setScope("one"); }} className={`text-xs px-2.5 py-1 rounded-full border outline-none ${scope === "one" ? "bg-slate-900 dark:bg-teal-700 text-white border-slate-900 dark:border-teal-700" : "border-slate-200 dark:border-neutral-700 text-slate-600 dark:text-neutral-400"}`}>
          {documents.map((d) => <option key={d._id} value={d._id} className="text-slate-900 dark:text-neutral-100">{d.fileName}</option>)}
        </select>
      </div>

      <div className="flex-1 overflow-y-auto bg-white border border-slate-200 rounded-xl p-5 space-y-5 mb-4 dark:bg-black dark:border-neutral-700">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] ${m.role === "user" ? "bg-teal-700 text-white" : "bg-slate-50 dark:bg-neutral-900 text-slate-800 dark:text-neutral-200"} rounded-2xl px-4 py-3`}>
              <p className="text-sm whitespace-pre-line leading-relaxed">{m.text}</p>
              {m.sources?.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {m.sources.map((s) => {
                    const match = docByName(s);
                    return match && openDoc ? (
                      <button key={s} onClick={() => openDoc(match._id)} className="text-[10px] bg-white/70 hover:bg-white text-teal-800 px-2 py-0.5 rounded-full font-medium underline decoration-dotted dark:text-teal-300">{s}</button>
                    ) : (
                      <span key={s} className="text-[10px] bg-white/70 text-teal-800 px-2 py-0.5 rounded-full font-medium dark:text-teal-300">{s}</span>
                    );
                  })}
                </div>
              )}
              {m.suggestions?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {m.suggestions.map((s) => <button key={s} onClick={() => send(s)} className="text-xs bg-white border border-slate-200 hover:border-teal-400 text-slate-600 px-2.5 py-1 rounded-full dark:bg-black dark:border-neutral-700 dark:text-neutral-400">{s}</button>)}
                </div>
              )}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex justify-start">
            <div className="bg-slate-50 rounded-2xl px-4 py-3 flex items-center gap-2 text-slate-400 text-sm dark:bg-neutral-900/60 dark:text-neutral-500">
              <Bot size={14} className="animate-pulse" /> Thinking…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 dark:bg-black dark:border-neutral-700">
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Ask a question…" className="flex-1 text-sm outline-none py-2 dark:bg-transparent dark:text-neutral-100 dark:placeholder-neutral-500" />
        <button onClick={() => send()} disabled={sending} className="p-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-lg"><Send size={15} /></button>
      </div>
    </div>
  );
}
