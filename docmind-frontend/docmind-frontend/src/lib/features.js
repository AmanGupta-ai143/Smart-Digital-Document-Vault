// The original document vault is frozen: its code and data stay, but it is hidden from the
// product unless this flag is switched on.
export const VAULT_ENABLED = String(import.meta.env.VITE_ENABLE_VAULT ?? "false").toLowerCase() === "true";
