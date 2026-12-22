import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, ShieldCheck, FolderGit2, Activity as ActivityIcon } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { listActivity } from "../api/resources.js";
import { listProjects } from "../api/projects.js";
import { fmtDate } from "../lib/format.js";
import { Spinner } from "../components/ui.jsx";

const Card = ({ title, icon: Icon, children }) => (
  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
    <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 mb-4">
      <Icon size={17} className="text-teal-700 dark:text-teal-400" /> {title}
    </h2>
    {children}
  </section>
);

export default function Home({ setPage }) {
  const { user } = useAuth();
  const [logs, setLogs] = useState(null);
  const [projects, setProjects] = useState(null);

  useEffect(() => {
    let alive = true;
    listActivity(1, 5).then((d) => alive && setLogs(d.logs || [])).catch(() => alive && setLogs([]));
    listProjects({ limit: 3 }).then((d) => alive && setProjects(d)).catch(() => alive && setProjects({ projects: [], total: 0 }));
    return () => { alive = false; };
  }, []);

  const firstName = (user?.name || "").split(" ")[0];
  const steps = [
    { label: "Verify your email address", done: !!user?.emailVerified },
    { label: "Turn on two-factor sign-in", done: !!user?.twoFactorEnabled, action: () => setPage("security") },
    { label: "Add a passkey", done: (user?.webauthnCredentials?.length || 0) > 0, action: () => setPage("security") },
  ];

  return (
    <main className="p-4 md:p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h2 className="font-serif text-2xl text-slate-900 dark:text-slate-100">{firstName ? `Welcome, ${firstName}` : "Welcome"}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">DocMind AI turns your repositories into accurate, maintained documentation.</p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <Card title="Projects" icon={FolderGit2}>
          {projects === null ? (
            <Spinner label="Loading projects…" />
          ) : projects.total === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">You have no projects yet. Create one to get started; repository import and analysis arrive in the next release.</p>
          ) : (
            <>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">{projects.total} active {projects.total === 1 ? "project" : "projects"}</p>
              <ul className="space-y-1.5">
                {projects.projects.map((p) => (
                  <li key={p._id}><Link to={`/projects/${p._id}`} className="text-sm font-medium text-slate-800 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400">{p.name}</Link></li>
                ))}
              </ul>
            </>
          )}
          <button onClick={() => setPage("projects")} className="mt-4 text-sm font-medium text-teal-700 dark:text-teal-400">{projects?.total ? "All projects →" : "Open Projects →"}</button>
        </Card>

        <Card title="Secure your account" icon={ShieldCheck}>
          <ul className="space-y-2.5">
            {steps.map((s) => (
              <li key={s.label} className="flex items-center gap-2.5 text-sm">
                {s.done ? <CheckCircle2 size={17} className="text-emerald-600" aria-label="Done" /> : <Circle size={17} className="text-slate-300 dark:text-slate-600" aria-label="Not done" />}
                <span className={s.done ? "text-slate-400 dark:text-slate-500 line-through" : "text-slate-700 dark:text-slate-300"}>{s.label}</span>
                {!s.done && s.action && <button onClick={s.action} className="ml-auto text-xs font-medium text-teal-700 dark:text-teal-400">Set up</button>}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Recent activity" icon={ActivityIcon}>
        {logs === null ? (
          <Spinner label="Loading activity…" />
        ) : logs.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Nothing yet. Account events such as sign-ins will show up here.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((l) => (
              <li key={l._id} className="py-2.5 flex items-start justify-between gap-4 text-sm">
                <span className="text-slate-700 dark:text-slate-300">{l.description}</span>
                <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0">{fmtDate(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <button onClick={() => setPage("activity")} className="mt-3 text-sm font-medium text-teal-700 dark:text-teal-400">View all activity →</button>
      </Card>
    </main>
  );
}
