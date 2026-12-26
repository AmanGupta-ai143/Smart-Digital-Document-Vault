import React, { useMemo, useState } from "react";
import { Users, Plus, Search, Phone, Star, ShieldAlert, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { CONTACT_CATEGORIES } from "../lib/constants.js";
import { initialsOf } from "../lib/format.js";
import { EmptyState, Spinner, ErrorState, Modal } from "../components/ui.jsx";
import { useContacts } from "../hooks/useContactsReminders.js";
import { useToast } from "../context/ToastContext.jsx";
import AddContactModal from "../components/AddContactModal.jsx";

function ContactCard({ contact, onCall, onEdit, onDelete }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="relative bg-white border border-slate-200 hover:border-teal-200 rounded-xl p-4 flex items-center gap-3 dark:bg-black dark:border-neutral-700">
      <div className="w-11 h-11 rounded-full bg-slate-800 text-white flex items-center justify-center font-serif text-sm shrink-0">{initialsOf(contact.name)}</div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-800 truncate flex items-center gap-1.5 dark:text-neutral-200">
          {contact.name} {contact.isFavorite && <Star size={12} className="text-amber-500 fill-amber-500 shrink-0" />}
        </p>
        <p className="text-xs text-slate-400 truncate dark:text-neutral-500">{contact.phoneNumber} · {contact.category}</p>
      </div>
      <button onClick={() => onCall(contact.name)} className="p-2 rounded-full bg-teal-50 text-teal-700 hover:bg-teal-100 shrink-0 dark:bg-teal-900/40 dark:text-teal-300"><Phone size={15} /></button>
      <div className="relative shrink-0">
        <button onClick={() => setMenuOpen((o) => !o)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-900"><MoreVertical size={15} /></button>
        {menuOpen && (
          <div className="absolute right-0 top-full mt-1 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 rounded-lg shadow-lg py-1 z-10 w-36">
            <button onClick={() => { setMenuOpen(false); onEdit(contact); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-neutral-800"><Pencil size={13} /> Edit</button>
            <button onClick={() => { setMenuOpen(false); onDelete(contact); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20"><Trash2 size={13} /> Delete</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Contacts({ openAddContact }) {
  const { contacts, loading, error, reload, editContact, removeContact } = useContacts();
  const { showToast } = useToast();
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const filtered = useMemo(() => {
    return contacts.filter((c) => {
      if (tab === "favorites" && !c.isFavorite) return false;
      if (tab === "emergency" && !c.isEmergencyContact) return false;
      if (tab !== "all" && tab !== "favorites" && tab !== "emergency" && c.category !== tab) return false;
      if (query && !c.name.toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });
  }, [contacts, tab, query]);

  const tabs = ["all", "favorites", "emergency", ...CONTACT_CATEGORIES];
  const emergency = contacts.filter((c) => c.isEmergencyContact);

  const confirmDelete = async () => {
    try {
      await removeContact(deleting._id);
      showToast("Contact deleted.");
    } catch (err) {
      showToast(err.message, "error");
    }
    setDeleting(null);
  };

  return (
    <div className="p-5 md:p-8 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="font-serif text-2xl text-slate-900 dark:text-neutral-100">Important Contacts</h1>
          <p className="text-slate-500 text-sm mt-1 dark:text-neutral-400">Keep your essential contacts securely organized and easy to access.</p>
        </div>
        <button onClick={openAddContact} className="flex items-center gap-1.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-4 py-2.5 rounded-lg self-start">
          <Plus size={15} /> Add Contact
        </button>
      </div>

      {loading ? <Spinner label="Loading contacts…" /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {emergency.length > 0 && tab === "all" && (
            <div className="mb-6">
              <p className="text-xs font-medium text-rose-700 uppercase tracking-wide mb-2 flex items-center gap-1.5 dark:text-rose-300"><ShieldAlert size={13} /> Emergency Contacts</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {emergency.map((c) => (
                  <div key={c._id} className="bg-rose-50 border border-rose-100 rounded-xl p-4 flex items-center gap-3 dark:bg-rose-950/40 dark:border-rose-900">
                    <div className="w-11 h-11 rounded-full bg-rose-600 text-white flex items-center justify-center font-serif text-sm shrink-0">{initialsOf(c.name)}</div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800 truncate dark:text-neutral-200">{c.name}</p>
                      <p className="text-xs text-slate-500 truncate dark:text-neutral-400">{c.category}</p>
                    </div>
                    <button onClick={() => showToast(`Calling ${c.name}…`)} className="p-2 rounded-full bg-rose-600 text-white shrink-0"><Phone size={14} /></button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
            {tabs.map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`px-3.5 py-1.5 rounded-full text-sm font-medium whitespace-nowrap ${tab === t ? "bg-slate-900 dark:bg-teal-700 text-white" : "bg-white dark:bg-black border border-slate-200 dark:border-neutral-700 text-slate-600 dark:text-neutral-400"}`}>
                {t === "all" ? "All" : t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 mb-5 max-w-sm dark:bg-black dark:border-neutral-700">
            <Search size={15} className="text-slate-400 dark:text-neutral-500" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search contacts…" className="text-sm outline-none flex-1 dark:bg-transparent dark:text-neutral-100 dark:placeholder-neutral-500" />
          </div>

          {filtered.length === 0 ? (
            <EmptyState icon={Users} title="Keep important people close" subtitle="Add your first important contact to see it here." actionLabel="Add Contact" onAction={openAddContact} />
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {filtered.map((c) => <ContactCard key={c._id} contact={c} onCall={(n) => showToast(`Calling ${n}…`)} onEdit={setEditing} onDelete={setDeleting} />)}
            </div>
          )}
        </>
      )}

      {editing && (
        <AddContactModal
          contact={editing}
          onClose={() => setEditing(null)}
          onSave={async (form) => { await editContact(editing._id, form); setEditing(null); showToast("Contact updated."); }}
        />
      )}

      {deleting && (
        <Modal title="Delete contact?" onClose={() => setDeleting(null)}>
          <p className="text-sm text-slate-600 dark:text-neutral-400 mb-5">"{deleting.name}" will be permanently removed from your contacts.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDeleting(null)} className="text-sm font-medium text-slate-600 dark:text-neutral-400 border border-slate-200 dark:border-neutral-700 rounded-lg px-4 py-2">Cancel</button>
            <button onClick={confirmDelete} className="text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg px-4 py-2">Delete</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
