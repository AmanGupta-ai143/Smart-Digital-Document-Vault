import React, { useEffect, useState } from "react";
import { Smartphone, Laptop, Monitor, KeyRound, ShieldCheck, Fingerprint, Plus, Trash2 } from "lucide-react";
import { Badge, Spinner, ErrorState, Modal } from "../components/ui.jsx";
import * as authApi from "../api/auth.js";
import * as webauthnApi from "../api/webauthn.js";
import { useToast } from "../context/ToastContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { fmtDate } from "../lib/format.js";

const ICON = { mobile: Smartphone, laptop: Laptop, desktop: Monitor, tablet: Smartphone };

function TwoFactorSetupModal({ onClose, onEnabled }) {
  const { showToast } = useToast();
  const [step, setStep] = useState("loading"); // loading | scan | error
  const [qr, setQr] = useState(null);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    authApi.setupTwoFactor()
      .then((data) => { setQr(data); setStep("scan"); })
      .catch((err) => { setError(err.message); setStep("error"); });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setVerifying(true);
    setError(null);
    try {
      const user = await authApi.verifyTwoFactorSetup(code);
      showToast("Two-factor authentication enabled.");
      onEnabled(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Modal title="Set up two-factor authentication" onClose={onClose}>
      {step === "loading" && <Spinner label="Generating your secret…" />}
      {step === "error" && <ErrorState message={error} />}
      {step === "scan" && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-neutral-400">Scan this QR code with an authenticator app (Google Authenticator, Authy, 1Password, etc.), then enter the 6-digit code it shows.</p>
          <img src={qr.qrCodeDataUrl} alt="2FA QR code" className="mx-auto w-48 h-48 border border-slate-200 rounded-lg dark:border-neutral-700" />
          <details className="text-xs text-slate-400 dark:text-neutral-500">
            <summary className="cursor-pointer">Can't scan? Enter this key manually</summary>
            <code className="block mt-1 bg-slate-50 px-2 py-1 rounded break-all dark:bg-neutral-900/60">{qr.manualEntryKey}</code>
          </details>
          {error && <div className="bg-rose-50 border border-rose-100 text-rose-700 text-sm rounded-lg px-3 py-2 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-300">{error}</div>}
          <form onSubmit={submit} className="space-y-3">
            <input
              autoFocus inputMode="numeric" maxLength={6} placeholder="000000" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-center text-lg tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-teal-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            />
            <button type="submit" disabled={verifying || code.length !== 6} className="w-full bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-medium">
              {verifying ? "Verifying…" : "Verify & Enable"}
            </button>
          </form>
        </div>
      )}
    </Modal>
  );
}

function DisableTwoFactorModal({ onClose, onDisabled }) {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const user = await authApi.disableTwoFactor(password);
      onDisabled(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Turn off two-factor authentication" onClose={onClose}>
      <p className="text-sm text-slate-600 mb-4 dark:text-neutral-400">Confirm your password to disable two-factor authentication.</p>
      {error && <div className="bg-rose-50 border border-rose-100 text-rose-700 text-sm rounded-lg px-3 py-2 mb-4 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-300">{error}</div>}
      <form onSubmit={submit} className="space-y-3">
        <input type="password" autoFocus placeholder="Current password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100" />
        <button type="submit" disabled={saving || !password} className="w-full bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-medium">
          {saving ? "Disabling…" : "Disable Two-Factor Authentication"}
        </button>
      </form>
    </Modal>
  );
}

export default function SecurityCenter() {
  const { showToast } = useToast();
  const { user, setUser } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showSetup, setShowSetup] = useState(false);
  const [showDisable, setShowDisable] = useState(false);

  const [passkeys, setPasskeys] = useState([]);
  const [passkeysLoading, setPasskeysLoading] = useState(true);
  const [addingPasskey, setAddingPasskey] = useState(false);
  const passkeySupported = browserSupportsWebAuthn();

  const twoFAEnabled = !!user?.twoFactorEnabled;

  const load = () => {
    setLoading(true);
    setError(null);
    authApi.fetchSessions().then(setSessions).catch((e) => setError(e.message)).finally(() => setLoading(false));
  };

  const loadPasskeys = () => {
    setPasskeysLoading(true);
    webauthnApi.listPasskeys().then(setPasskeys).catch(() => {}).finally(() => setPasskeysLoading(false));
  };

  useEffect(load, []);
  useEffect(loadPasskeys, []);

  const score = 60 + (twoFAEnabled ? 15 : 0) + (passkeys.length > 0 ? 10 : 0) + (sessions.length <= 3 ? 10 : 0);

  const removeDevice = async (id) => {
    setSessions((ss) => ss.filter((s) => s.id !== id));
    try {
      await authApi.removeSession(id);
      showToast("Device signed out.");
    } catch (err) {
      showToast(err.message, "error");
      load();
    }
  };

  const removeAllOthers = async () => {
    try {
      await authApi.removeAllOtherSessions();
      showToast("Signed out of all other devices.");
      load();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const addPasskey = async () => {
    setAddingPasskey(true);
    try {
      await webauthnApi.registerPasskey();
      showToast("Passkey added.");
      loadPasskeys();
    } catch (err) {
      const friendly = /NotAllowedError|cancel/i.test(err.message)
        ? "Passkey setup was cancelled."
        : err.message;
      showToast(friendly, "error");
    } finally {
      setAddingPasskey(false);
    }
  };

  const removePasskey = async (id) => {
    setPasskeys((ps) => ps.filter((p) => p.id !== id));
    try {
      await webauthnApi.deletePasskey(id);
      showToast("Passkey removed.");
    } catch (err) {
      showToast(err.message, "error");
      loadPasskeys();
    }
  };

  return (
    <div className="p-5 md:p-8 max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="font-serif text-2xl text-slate-900 mb-1 dark:text-neutral-100">Security Center</h1>
        <p className="text-slate-500 text-sm dark:text-neutral-400">Review your account's security and manage device access.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center gap-6 dark:bg-black dark:border-neutral-700">
        <div className="relative w-20 h-20 shrink-0">
          <svg viewBox="0 0 36 36" className="w-20 h-20 -rotate-90">
            <circle cx="18" cy="18" r="16" fill="none" stroke="#e2e8f0" strokeWidth="3" />
            <circle cx="18" cy="18" r="16" fill="none" stroke="#0f766e" strokeWidth="3" strokeDasharray={`${score} 100`} strokeLinecap="round" />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center font-serif text-lg text-slate-900 dark:text-neutral-100">{score}</div>
        </div>
        <div>
          <p className="font-medium text-slate-900 dark:text-neutral-100">Your account security score</p>
          <p className="text-sm text-slate-500 dark:text-neutral-400">{twoFAEnabled ? "Strong — two-factor authentication is on." : "Good — enable two-factor authentication to strengthen it."}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 dark:bg-black dark:border-neutral-700">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium text-slate-800 flex items-center gap-2 dark:text-neutral-200"><KeyRound size={15} /> Two-Factor Authentication</p>
            <p className="text-sm text-slate-500 mt-0.5 dark:text-neutral-400">Adds a verification step when signing in from a new device, using an authenticator app.</p>
          </div>
          <button
            onClick={() => (twoFAEnabled ? setShowDisable(true) : setShowSetup(true))}
            className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${twoFAEnabled ? "bg-teal-700" : "bg-slate-200 dark:bg-neutral-800"}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${twoFAEnabled ? "translate-x-5" : "translate-x-0.5"}`} />
          </button>
        </div>
        {twoFAEnabled && (
          <p className="text-xs text-teal-700 mt-3 flex items-center gap-1 dark:text-teal-300"><ShieldCheck size={12} /> Two-factor authentication is active on your account.</p>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden dark:bg-black dark:border-neutral-700">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-neutral-800">
          <div>
            <p className="font-medium text-slate-900 dark:text-neutral-100 flex items-center gap-2"><Fingerprint size={15} /> Passkeys</p>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">Sign in with your fingerprint, face, or device PIN — no password needed.</p>
          </div>
          {passkeySupported && (
            <button onClick={addPasskey} disabled={addingPasskey} className="flex items-center gap-1.5 text-xs border border-slate-200 dark:border-neutral-700 hover:bg-slate-50 dark:hover:bg-neutral-900/60 disabled:opacity-60 px-3 py-1.5 rounded-lg font-medium shrink-0 text-slate-700 dark:text-neutral-300">
              <Plus size={13} /> {addingPasskey ? "Waiting…" : "Add a Passkey"}
            </button>
          )}
        </div>
        {!passkeySupported ? (
          <p className="text-sm text-slate-400 dark:text-neutral-500 text-center py-8 px-5">Your current browser doesn't support passkeys.</p>
        ) : passkeysLoading ? (
          <Spinner />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-neutral-800">
            {passkeys.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-5 py-3.5">
                <Fingerprint size={18} className="text-teal-700 dark:text-teal-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800 dark:text-neutral-200 truncate">{p.deviceLabel}</p>
                  <p className="text-xs text-slate-400 dark:text-neutral-500">Added {fmtDate(p.createdAt)}</p>
                </div>
                <button onClick={() => removePasskey(p.id)} className="p-1.5 rounded-lg text-slate-400 dark:text-neutral-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 shrink-0">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {passkeys.length === 0 && <p className="text-sm text-slate-400 dark:text-neutral-500 text-center py-8">No passkeys added yet.</p>}
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden dark:bg-black dark:border-neutral-700">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-neutral-800">
          <p className="font-medium text-slate-900 dark:text-neutral-100">Active Devices</p>
          <button onClick={removeAllOthers} className="text-xs text-rose-600 font-medium">Log out all other devices</button>
        </div>
        {loading ? <Spinner /> : error ? <ErrorState message={error} onRetry={load} /> : (
          <div className="divide-y divide-slate-100 dark:divide-neutral-800">
            {sessions.map((s) => {
              const Icon = ICON[s.deviceType] || Monitor;
              return (
                <div key={s.id} className="flex items-center gap-3 px-5 py-3.5">
                  <Icon size={18} className="text-slate-400 shrink-0 dark:text-neutral-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-800 truncate dark:text-neutral-200">{s.deviceLabel} {s.isCurrentDevice && <Badge tone="teal">This device</Badge>}</p>
                    <p className="text-xs text-slate-400 dark:text-neutral-500">{new Date(s.lastActiveAt).toLocaleString()}</p>
                  </div>
                  {!s.isCurrentDevice && <button onClick={() => removeDevice(s.id)} className="text-xs border border-slate-200 hover:bg-slate-50 px-3 py-1.5 rounded-lg font-medium shrink-0 dark:border-neutral-700 dark:hover:bg-neutral-900/60">Log out</button>}
                </div>
              );
            })}
            {sessions.length === 0 && <p className="text-sm text-slate-400 text-center py-8 dark:text-neutral-500">No active sessions found.</p>}
          </div>
        )}
      </div>

      {showSetup && (
        <TwoFactorSetupModal
          onClose={() => setShowSetup(false)}
          onEnabled={(u) => { setUser(u); setShowSetup(false); }}
        />
      )}
      {showDisable && (
        <DisableTwoFactorModal
          onClose={() => setShowDisable(false)}
          onDisabled={(u) => { setUser(u); setShowDisable(false); showToast("Two-factor authentication disabled."); }}
        />
      )}
    </div>
  );
}
