import ThemeToggle from "./ThemeToggle.jsx";
import React, { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, FileText, Bot, Users, Bell, Activity as ActivityIcon,
  ShieldCheck, Settings as SettingsIcon, Search, Upload, Menu, LogOut, X,
  ChevronRight, ChevronLeft,
} from "lucide-react";
import { Seal } from "./ui.jsx";
import { listNotifications } from "../api/resources.js";

export const NAV_ITEMS = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "documents", label: "My Documents", icon: FileText },
  { key: "assistant", label: "AI Assistant", icon: Bot },
  { key: "contacts", label: "Contacts", icon: Users },
  { key: "reminders", label: "Reminders", icon: Bell },
  { key: "activity", label: "Activity", icon: ActivityIcon },
  { key: "security", label: "Security Center", icon: ShieldCheck },
  { key: "settings", label: "Settings", icon: SettingsIcon },
];

export function Sidebar({ page, setPage, collapsed, setCollapsed, onLogout, user, storagePct }) {
  return (
    <aside className={`hidden md:flex flex-col border-r border-slate-200 dark:border-neutral-800 bg-white dark:bg-black h-screen sticky top-0 transition-all ${collapsed ? "w-[76px]" : "w-64"}`}>
      <div className={`flex items-center gap-2.5 px-5 h-16 border-b border-slate-100 dark:border-neutral-800 ${collapsed ? "justify-center px-0" : ""}`}>
        <Seal size={32}><FileText size={15} /></Seal>
        {!collapsed && <span className="font-serif text-lg text-slate-900 dark:text-neutral-100">DocMind AI</span>}
      </div>
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const active = page === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setPage(item.key)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active ? "bg-teal-50 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300" : "text-slate-600 dark:text-neutral-400 hover:bg-slate-50 dark:hover:bg-neutral-900"
              } ${collapsed ? "justify-center px-0" : ""}`}
              title={collapsed ? item.label : undefined}
            >
              <item.icon size={18} className={active ? "text-teal-700 dark:text-teal-400" : "text-slate-400 dark:text-neutral-500"} />
              {!collapsed && item.label}
            </button>
          );
        })}
      </nav>
      <div className="p-3 border-t border-slate-100 dark:border-neutral-800 space-y-3">
        {!collapsed && (
          <div className="px-2">
            <div className="flex justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1">
              <span>Storage</span><span>{storagePct}%</span>
            </div>
            <div className="h-1.5 bg-slate-100 dark:bg-neutral-900 rounded-full overflow-hidden">
              <div className="h-full bg-teal-600 rounded-full" style={{ width: `${storagePct}%` }} />
            </div>
          </div>
        )}
        <div className={`flex items-center gap-2.5 px-2 ${collapsed ? "justify-center" : ""}`}>
          <div className="w-8 h-8 rounded-full bg-slate-800 dark:bg-neutral-800 text-white text-xs font-serif flex items-center justify-center shrink-0">
            {(user?.name || "?").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-medium truncate text-slate-900 dark:text-neutral-100">{user?.name}</p>
              <p className="text-xs text-slate-400 dark:text-neutral-500 truncate">{user?.email}</p>
            </div>
          )}
        </div>
        <button onClick={onLogout} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-500 dark:text-neutral-400 hover:bg-slate-50 dark:hover:bg-neutral-900 hover:text-rose-600 dark:hover:text-rose-400 ${collapsed ? "justify-center px-0" : ""}`}>
          <LogOut size={16} /> {!collapsed && "Log out"}
        </button>
        <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="w-full flex items-center justify-center py-1 text-slate-300 dark:text-neutral-600 hover:text-slate-500 dark:hover:text-neutral-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 rounded">
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </aside>
  );
}

export function MobileNav({ page, setPage }) {
  const items = NAV_ITEMS.slice(0, 4);
  const SHORT = { dashboard: "Home", documents: "Docs", assistant: "AI", contacts: "Contacts" };
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white dark:bg-black border-t border-slate-200 dark:border-neutral-800 flex items-stretch z-30 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
      {items.map((item) => (
        <button key={item.key} onClick={() => setPage(item.key)} className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-[11px] ${page === item.key ? "text-teal-700 dark:text-teal-400" : "text-slate-400 dark:text-neutral-500"}`}>
          <item.icon size={19} />
          {SHORT[item.key] || item.label}
        </button>
      ))}
    </nav>
  );
}

export function MobileMoreSheet({ onClose, setPage, onLogout, user }) {
  return (
    <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-end md:hidden" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-white dark:bg-black rounded-t-2xl w-full p-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div className="w-10 h-1 bg-slate-200 dark:bg-neutral-800 rounded-full mx-auto mb-4" />
        {NAV_ITEMS.slice(4).map((item) => (
          <button key={item.key} onClick={() => { setPage(item.key); onClose(); }} className="w-full flex items-center gap-3 px-2 py-3 text-sm font-medium text-slate-700 dark:text-neutral-300">
            <item.icon size={18} className="text-slate-400 dark:text-neutral-500" /> {item.label}
          </button>
        ))}
        <div className="border-t border-slate-100 dark:border-neutral-800 mt-2 pt-2">
          {user?.email && <p className="px-2 pb-2 text-xs text-slate-400 dark:text-neutral-500 truncate">Signed in as {user.email}</p>}
          <button onClick={() => { onClose(); onLogout(); }} className="w-full flex items-center gap-3 px-2 py-3 text-sm font-medium text-rose-600 dark:text-rose-400">
            <LogOut size={18} /> Log out
          </button>
        </div>
      </div>
    </div>
  );
}

export function MobileDrawer({ page, setPage, onClose, onLogout, user }) {
  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div className="absolute left-0 top-0 bottom-0 w-[82%] max-w-xs bg-white dark:bg-black shadow-2xl flex flex-col pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-100 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Seal size={32}><FileText size={15} /></Seal>
            <span className="font-serif text-lg text-slate-900 dark:text-neutral-100">DocMind AI</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close menu" className="w-10 h-10 -mr-2 flex items-center justify-center text-slate-400"><X size={20} /></button>
        </div>
        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = page === item.key;
            return (
              <button key={item.key} type="button" onClick={() => { setPage(item.key); onClose(); }} className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium ${active ? "bg-teal-50 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300" : "text-slate-600 dark:text-neutral-300"}`}>
                <item.icon size={18} /> {item.label}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 dark:border-neutral-800 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {user?.email && <p className="text-xs text-slate-400 dark:text-neutral-500 truncate mb-1">{user.name ? `${user.name} · ` : ""}{user.email}</p>}
          <button type="button" onClick={() => { onClose(); onLogout(); }} className="w-full flex items-center gap-3 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400"><LogOut size={18} /> Log out</button>
        </div>
      </div>
    </div>
  );
}

function AvatarMenu({ user, setPage, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const initials = (user?.name || "?").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (key) => { setOpen(false); setPage(key); };
  const items = [
    { key: "settings", label: "Settings", icon: SettingsIcon },
    { key: "security", label: "Security Center", icon: ShieldCheck },
    { key: "activity", label: "Activity", icon: ActivityIcon },
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-teal-800 text-white text-xs font-semibold tracking-wide flex items-center justify-center ring-2 ring-white dark:ring-black shadow-md shadow-teal-700/30 touch-manipulation"
      >
        {initials}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] bg-white dark:bg-black rounded-2xl border border-slate-200 dark:border-neutral-700 shadow-xl overflow-hidden z-50">
          <div className="flex items-center gap-3 px-4 py-4 bg-gradient-to-br from-teal-50 to-white dark:from-black dark:to-black border-b border-slate-100 dark:border-neutral-800">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-teal-500 to-teal-800 text-white text-sm font-semibold flex items-center justify-center shrink-0">{initials}</div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-neutral-100 truncate">{user?.name || "Your account"}</p>
              <p className="text-xs text-slate-500 dark:text-neutral-400 truncate">{user?.email}</p>
            </div>
          </div>
          <div className="p-1.5">
            {items.map((it) => (
              <button key={it.key} type="button" role="menuitem" onClick={() => go(it.key)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-neutral-900">
                <it.icon size={16} className="text-slate-400" /> {it.label}
              </button>
            ))}
          </div>
          <div className="p-1.5 border-t border-slate-100 dark:border-neutral-800">
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onLogout(); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20">
              <LogOut size={16} /> Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TopBar({ user, setPage, onLogout, onSearchOpen, onUpload, onNotifOpen, onMenuOpen, notifRefreshKey }) {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    listNotifications(true).then((d) => setUnreadCount(d.unreadCount)).catch(() => {});
  }, [notifRefreshKey]);

  return (
    <header className="sticky top-0 z-20 bg-white/90 dark:bg-black/90 backdrop-blur border-b border-slate-200 dark:border-neutral-800 h-16 flex items-center gap-3 px-4 md:px-6">
      <button type="button" onClick={onMenuOpen} aria-label="Open navigation menu" className="md:hidden shrink-0 w-11 h-11 -ml-2 flex items-center justify-center rounded-lg text-slate-600 dark:text-neutral-300 active:bg-teal-50 active:text-teal-700 dark:active:bg-neutral-900 touch-manipulation focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600"><Menu size={22} /></button>
      <button onClick={onSearchOpen} aria-label="Search documents, contacts, and reminders" className="flex-1 min-w-0 max-w-md flex items-center gap-2 bg-slate-50 dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 rounded-lg px-3 py-2 text-sm text-slate-400 dark:text-neutral-500 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600">
        <Search size={16} className="shrink-0" /> <span className="truncate"><span className="sm:hidden">Search</span><span className="hidden sm:inline">Search documents, contacts, tags…</span></span>
      </button>
      <div className="ml-auto flex items-center gap-2">
        <button onClick={onUpload} className="hidden sm:flex items-center gap-1.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-3.5 py-2 rounded-lg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800">
          <Upload size={15} /> Upload
        </button>
        <button onClick={onNotifOpen} aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"} className="relative p-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-neutral-900 text-slate-500 dark:text-neutral-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600">
          <Bell size={19} />
          {unreadCount > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-amber-500 rounded-full ring-2 ring-white dark:ring-black" />}
        </button>
        <AvatarMenu user={user} setPage={setPage} onLogout={onLogout} />
        <ThemeToggle />
      </div>
    </header>
  );
}
