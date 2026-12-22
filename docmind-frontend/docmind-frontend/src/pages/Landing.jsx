import React from "react";
import {
  FileCode2, FolderGit2, ScanSearch, BookOpenText, Network, Webhook, GitPullRequest, Bot, ShieldCheck,
  Fingerprint, KeyRound, Smartphone, UploadCloud, Check, Lock,
} from "lucide-react";
import { Seal } from "../components/ui.jsx";

const capabilities = [
  { icon: ScanSearch, title: "Repository intelligence", desc: "Detects languages, frameworks, entry points, dependencies and project structure with real code parsing, not guesses." },
  { icon: BookOpenText, title: "AI-written documentation", desc: "Overview, installation, code, API and database docs generated from what was actually found in your code." },
  { icon: Network, title: "Architecture diagrams", desc: "Diagrams built from discovered relationships between files, modules and routes, never invented connections." },
  { icon: Webhook, title: "API explorer", desc: "Endpoints, methods, middleware and authentication requirements collected from your route definitions." },
  { icon: GitPullRequest, title: "Change intelligence", desc: "See which docs a code change affects, review the proposed updates, and approve them before anything is overwritten." },
  { icon: Bot, title: "Codebase assistant", desc: "Ask where something is implemented and get answers that point to real files and functions." },
];

const steps = [
  { icon: UploadCloud, title: "Add a project", desc: "Upload a ZIP of your repository, or connect GitHub." },
  { icon: ScanSearch, title: "Analyse", desc: "Your code is parsed safely and never executed." },
  { icon: BookOpenText, title: "Document", desc: "Review, edit and approve generated documentation." },
  { icon: GitPullRequest, title: "Stay current", desc: "When code changes, see what documentation needs updating." },
];

const security = [
  { icon: Fingerprint, title: "Passkey sign-in", desc: "Use your fingerprint or face instead of a password." },
  { icon: KeyRound, title: "Two-factor login", desc: "Add an authenticator code as a second lock." },
  { icon: Smartphone, title: "Device sessions", desc: "See where you are signed in and sign out any device." },
  { icon: ShieldCheck, title: "Untrusted-code safe", desc: "Repository contents are treated as untrusted input and are never run on our servers." },
];

const tech = ["JavaScript", "TypeScript", "Express", "React", "MongoDB"];
const planned = ["Python", "Java", "Go", "PHP", "Ruby", "C#", "C / C++"];

const Card = ({ children, className = "" }) => (
  <div className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 ${className}`}>{children}</div>
);

export default function Landing({ onGetStarted, onLogin }) {
  const primary = "bg-teal-700 hover:bg-teal-800 text-white px-6 py-3 rounded-lg font-medium transition-colors";
  return (
    <div className="min-h-screen bg-stone-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100">
      <header className="max-w-6xl mx-auto flex items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2.5">
          <Seal size={36}><FileCode2 size={17} /></Seal>
          <span className="font-serif text-xl">DocMind AI</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onLogin} className="text-sm font-medium text-slate-600 hover:text-slate-900 px-3 py-2 dark:text-slate-400 dark:hover:text-slate-100">Log in</button>
          <button onClick={onGetStarted} className="text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 rounded-lg transition-colors">Sign up</button>
        </div>
      </header>

      <main>
        <section className="max-w-4xl mx-auto px-6 pt-12 pb-20 text-center">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide uppercase text-teal-700 bg-teal-50 border border-teal-100 dark:bg-teal-900/30 dark:border-teal-900 dark:text-teal-300 px-3 py-1 rounded-full">
            <FolderGit2 size={13} /> Early access: building in the open
          </span>
          <h1 className="font-serif text-4xl md:text-6xl leading-tight mt-6">Documentation that understands your code.</h1>
          <p className="text-lg text-slate-600 dark:text-slate-400 mt-5 max-w-2xl mx-auto">
            Connect a repository, understand the whole codebase, generate structured documentation, and keep it accurate as the code changes.
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-8">
            <button onClick={onGetStarted} className={primary}>Create a free account</button>
            <button onClick={onLogin} className="border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900 px-6 py-3 rounded-lg font-medium transition-colors">Log in</button>
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-4">Some capabilities below are still being built. Accounts and security are live today.</p>
        </section>

        <section className="max-w-6xl mx-auto px-6 pb-20" aria-labelledby="cap">
          <h2 id="cap" className="font-serif text-3xl text-center mb-2">Everything around your codebase</h2>
          <p className="text-center text-slate-500 dark:text-slate-400 mb-10">Deterministic analysis first. AI explains what was found.</p>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {capabilities.map((c) => (
              <Card key={c.title} className="p-6">
                <c.icon className="text-teal-700 dark:text-teal-400 mb-3" size={22} />
                <h3 className="font-medium mb-1">{c.title}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">{c.desc}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border-y border-slate-100 dark:border-slate-800 py-20" aria-labelledby="how">
          <div className="max-w-6xl mx-auto px-6">
            <h2 id="how" className="font-serif text-3xl text-center mb-10">How it works</h2>
            <ol className="grid md:grid-cols-4 gap-6">
              {steps.map((s, i) => (
                <li key={s.title} className="text-center">
                  <div className="w-12 h-12 mx-auto rounded-full bg-teal-50 dark:bg-teal-900/30 flex items-center justify-center mb-3"><s.icon className="text-teal-700 dark:text-teal-400" size={21} /></div>
                  <p className="text-xs text-slate-400 mb-1">Step {i + 1}</p>
                  <h3 className="font-medium">{s.title}</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{s.desc}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-6 py-20 text-center" aria-labelledby="tech">
          <h2 id="tech" className="font-serif text-3xl mb-2">Supported technologies</h2>
          <p className="text-slate-500 dark:text-slate-400 mb-6">The first release focuses on JavaScript and TypeScript projects built with Express.</p>
          <div className="flex flex-wrap justify-center gap-2 mb-4">
            {tech.map((t) => <span key={t} className="inline-flex items-center gap-1.5 text-sm bg-teal-50 dark:bg-teal-900/30 text-teal-800 dark:text-teal-300 px-3 py-1.5 rounded-full"><Check size={13} /> {t}</span>)}
          </div>
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-2">Planned</p>
          <div className="flex flex-wrap justify-center gap-2">
            {planned.map((t) => <span key={t} className="text-sm bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-3 py-1.5 rounded-full">{t}</span>)}
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-6 pb-20" aria-labelledby="sec">
          <h2 id="sec" className="font-serif text-3xl text-center mb-10">Built to be trusted with your code</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {security.map((s) => (
              <Card key={s.title} className="p-5">
                <s.icon className="text-teal-700 dark:text-teal-400 mb-3" size={21} />
                <h3 className="font-medium mb-1">{s.title}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">{s.desc}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="max-w-3xl mx-auto px-6 pb-20" aria-labelledby="pricing">
          <h2 id="pricing" className="font-serif text-3xl text-center mb-8">Pricing</h2>
          <Card className="p-8 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">Early access</p>
            <p className="font-serif text-4xl mt-1">Free</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-3">Paid plans for teams and larger repositories will be announced later. Nothing to pay for now.</p>
          </Card>
        </section>

        <section className="bg-slate-900 text-white py-16 text-center px-6">
          <h2 className="font-serif text-3xl mb-3">Start with your own project</h2>
          <p className="text-slate-400 mb-7">Create an account now and be ready when project import opens.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button onClick={onGetStarted} className={primary}>Create a free account</button>
            <button onClick={onLogin} className="border border-slate-600 hover:border-slate-400 px-6 py-3 rounded-lg font-medium transition-colors">Log in</button>
          </div>
        </section>
      </main>

      <footer className="text-center text-xs text-slate-400 dark:text-slate-500 py-8 flex items-center justify-center gap-1.5">
        <Lock size={12} /> © 2026 DocMind AI. Your repositories stay private to your account.
      </footer>
    </div>
  );
}
