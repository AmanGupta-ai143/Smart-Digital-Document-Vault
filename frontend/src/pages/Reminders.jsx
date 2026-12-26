import React, { useEffect, useState } from "react";
import { Bell, Plus, Sparkles, Clock, FileText, Trash2, CheckCircle2 } from "lucide-react";
import { fmtDate, daysUntil } from "../lib/format.js";
import { EmptyState, Spinner, ErrorState } from "../components/ui.jsx";
import { useReminders } from "../hooks/useContactsReminders.js";
import { useToast } from "../context/ToastContext.jsx";
import * as api from "../api/resources.js";

function bucketOf(r) {
  if (r.status !== "upcoming") return r.status; // "completed" | "dismissed"
  const d = daysUntil(r.date);
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  return "upcoming";
}

const TABS = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
];

export default function Reminders({ openAddReminder, openDoc }) {
  const { reminders, loading, error, reload, completeReminder, removeReminder } = useReminders();
  const { showToast } = useToast();
  const [tab, setTab] = useState("upcoming");
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => { api.listAiDetectedDates().then(setSuggestions).catch(() => {}); }, [reminders]);

  const createFromSuggestion = async (s) => {
    try {
      await api.createReminder({ title: `${s.label} — ${s.fileName}`, date: s.date, priority: "high", documentId: s.documentId, dateIndex: s.dateIndex, source: "ai_detected" });
      showToast("Reminder created.");
      reload();
      setSuggestions((sg) => sg.filter((x) => x.documentId !== s.documentId || x.dateIndex !== s.dateIndex));
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const counts = TABS.reduce((acc, t) => ({ ...acc, [t.key]: 0 }), {});
  reminders.forEach((r) => { const b = bucketOf(r); if (counts[b] !== undefined) counts[b] += 1; });

  const filtered = reminders.filter((r) => bucketOf(r) === tab).sort((a, b) => (a.date < b.date ? -1 : 1));

  return (
    <div className="p-5 md:p-8 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="font-serif text-2xl text-slate-900 dark:text-neutral-100">Reminders & Important Dates</h1>
          <p className="text-slate-500 text-sm mt-1 dark:text-neutral-400">Never miss a renewal, deadline, or important date.</p>
        </div>
        <button onClick={openAddReminder} className="flex items-center gap-1.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-4 py-2.5 rounded-lg self-start">
          <Plus size={15} /> Create Reminder
        </button>
      </div>

      {suggestions.length > 0 && (
        <div className="mb-6">
          <p className="text-xs font-medium text-amber-700 uppercase tracking-wide mb-2 flex items-center gap-1.5 dark:text-amber-300"><Sparkles size={13} /> AI Detected Important Dates</p>
          <div className="space-y-2">
            {suggestions.map((s) => (
              <div key={`${s.documentId}-${s.dateIndex}`} className="bg-amber-50 border border-amber-100 rounded-lg p-4 flex items-center justify-between gap-3 dark:bg-amber-950/40 dark:border-amber-900">
                <p className="text-sm text-slate-700 dark:text-neutral-300">Potential <strong>{s.label.toLowerCase()}</strong> detected in <strong>{s.fileName}</strong> — {fmtDate(s.date)}</p>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => createFromSuggestion(s)} className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg font-medium">Create Reminder</button>
                  <button onClick={() => setSuggestions((sg) => sg.filter((x) => x !== s))} className="text-xs border border-amber-300 text-amber-800 px-3 py-1.5 rounded-lg font-medium dark:text-amber-300">Ignore</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 mb-5 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`px-3.5 py-1.5 rounded-full text-sm font-medium whitespace-nowrap flex items-center gap-1.5 ${tab === t.key ? "bg-slate-900 dark:bg-teal-700 text-white" : "bg-white dark:bg-black border border-slate-200 dark:border-neutral-700 text-slate-600 dark:text-neutral-400"}`}>
            {t.label}
            {counts[t.key] > 0 && <span className={`text-[10px] rounded-full px-1.5 ${tab === t.key ? "bg-white/20" : "bg-slate-100 dark:bg-neutral-900"}`}>{counts[t.key]}</span>}
          </button>
        ))}
      </div>

      {loading ? <Spinner label="Loading reminders…" /> : error ? <ErrorState message={error} onRetry={reload} /> : filtered.length === 0 ? (
        <EmptyState icon={Bell} title={`Nothing ${tab === "upcoming" ? "scheduled" : tab} yet`} subtitle="Create a reminder or let DocMind AI help identify important dates." actionLabel="Create Reminder" onAction={openAddReminder} />
      ) : (
        <div className="space-y-2">
          {filtered.map((r) => (
            <div key={r._id} className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3 dark:bg-black dark:border-neutral-700">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                bucketOf(r) === "overdue" ? "bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400" :
                r.priority === "high" ? "bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400" :
                r.priority === "medium" ? "bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400" :
                "bg-slate-100 dark:bg-neutral-900 text-slate-500 dark:text-neutral-400"
              }`}><Clock size={16} /></div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-800 truncate dark:text-neutral-200">{r.title}</p>
                <p className="text-xs text-slate-400 dark:text-neutral-500">
                  {fmtDate(r.date)}
                  {r.status === "upcoming" ? ` · ${daysUntil(r.date) >= 0 ? `${daysUntil(r.date)} days away` : `${Math.abs(daysUntil(r.date))} days overdue`}` : ""}
                  {r.documentId?.fileName ? ` · ${r.documentId.fileName}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {r.documentId?._id && (
                  <button onClick={() => openDoc?.(r.documentId._id)} title="Open linked document" className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400"><FileText size={15} /></button>
                )}
                {r.status === "upcoming" && (
                  <button onClick={() => completeReminder(r._id)} title="Mark done" className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400"><CheckCircle2 size={16} /></button>
                )}
                <button onClick={() => removeReminder(r._id)} title="Delete reminder" className="p-1.5 text-slate-400 hover:text-rose-600"><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
