import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client.js";

export default function GitHubIntegration() {
  const [status, setStatus] = useState(null);
  const [accountLogin, setAccountLogin] = useState("");
  const [installationId, setInstallationId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiRequest("/integrations/github").then(setStatus).catch((e) => setError(e.message));
  }, []);

  async function connect(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await apiRequest("/integrations/github/connect", {
        method: "POST",
        body: { accountLogin, installationId },
      });
      setStatus(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      const res = await apiRequest("/integrations/github/disconnect", { method: "POST" });
      setStatus(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-4 text-slate-900 dark:text-slate-100">
      <h1 className="text-2xl font-semibold">GitHub Integration</h1>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {status && (
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
          <p className="text-sm">
            Status: <span className="font-semibold capitalize">{status.connectionStatus}</span>
            {status.accountLogin && ` (${status.accountLogin})`}
          </p>
          {status.connectionStatus === "connected" ? (
            <button onClick={disconnect} disabled={busy} className="px-3 py-1.5 text-sm rounded border border-red-400 text-red-600">
              Disconnect GitHub
            </button>
          ) : (
            <form onSubmit={connect} className="space-y-3">
              <input
                type="text"
                placeholder="GitHub Account / Org Login"
                value={accountLogin}
                onChange={(e) => setAccountLogin(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <input
                type="text"
                placeholder="GitHub App Installation ID"
                value={installationId}
                onChange={(e) => setInstallationId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <button type="submit" disabled={busy} className="px-4 py-2 text-sm rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
                Connect GitHub App
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
