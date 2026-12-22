import React from "react";
import { FolderGit2, FileCode2, Database, ShieldCheck, Check, AlertCircle, Lock } from "lucide-react";

/**
 * Decorative preview for the left panel of the login / signup pages. It is an illustration of the
 * product idea, so it says so and shows no numbers or real project data.
 */
const ROWS = [
  { icon: FileCode2, tile: "bg-teal-500/15 text-teal-300", name: "routes/auth.js", meta: "Express routes", status: { icon: Check, text: "Documented", tone: "bg-emerald-500/15 text-emerald-300" } },
  { icon: Database, tile: "bg-violet-500/15 text-violet-300", name: "models/User.js", meta: "Mongoose model", status: { icon: AlertCircle, text: "Needs update", tone: "bg-amber-500/15 text-amber-300" } },
  { icon: ShieldCheck, tile: "bg-blue-500/15 text-blue-300", name: "middleware/auth.js", meta: "Middleware", status: { icon: Check, text: "Documented", tone: "bg-emerald-500/15 text-emerald-300" } },
  { icon: FileCode2, tile: "bg-teal-500/15 text-teal-300", name: "services/aiService.js", meta: "Service", status: { icon: AlertCircle, text: "Needs update", tone: "bg-amber-500/15 text-amber-300" } },
];

export default function AuthShowcase() {
  return (
    <div className="hidden [@media(min-height:560px)]:block w-full max-w-lg" aria-hidden="true">
      <div className="relative">
        <div className="absolute -inset-6 rounded-[2rem] bg-teal-500/10 blur-3xl" />
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-800/70 shadow-2xl">
          <div className="flex items-center gap-3 border-b border-white/5 px-5 py-4">
            <FolderGit2 size={16} className="text-slate-400" />
            <span className="flex-1 text-sm text-slate-300">Documentation status</span>
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-300">Illustration</span>
          </div>
          <div className="divide-y divide-white/5">
            {ROWS.map((r, i) => (
              <div key={r.name} className={`${i >= 2 ? "hidden [@media(min-height:780px)]:flex" : "flex"} items-center gap-3 px-5 py-3.5`}>
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${r.tile}`}><r.icon size={19} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-100">{r.name}</p>
                  <p className="text-xs text-slate-400">{r.meta}</p>
                </div>
                <span className={`hidden lg:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${r.status.tone}`}>
                  <r.status.icon size={12} /> {r.status.text}
                </span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 border-t border-white/5 bg-slate-900/40 px-5 py-3 text-xs text-slate-400">
            <Lock size={13} className="text-teal-300" /> Private workspace · Passkey &amp; 2FA protected
          </div>
        </div>
      </div>
    </div>
  );
}
