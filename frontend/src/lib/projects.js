// Display labels for the status fields the backend stores on a project.
export const ANALYSIS = {
  not_analysed: { label: "Not analysed", tone: "slate" },
  queued: { label: "Queued", tone: "amber" },
  running: { label: "Analysing", tone: "amber" },
  completed: { label: "Analysed", tone: "emerald" },
  failed: { label: "Analysis failed", tone: "rose" },
};

export const DOCS = {
  none: { label: "No documentation", tone: "slate" },
  generated: { label: "Documentation generated", tone: "teal" },
  outdated: { label: "Documentation outdated", tone: "amber" },
};

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 500;

export const JOB_STAGES = {
  queued: "Waiting for the worker",
  fetching: "Fetching the archive",
  scanning: "Scanning files",
  saving: "Saving results",
  done: "Done",
  cancelled: "Cancelled",
};

// Why a file was recorded without its contents being read, or left out entirely.
export const SKIP_REASONS = {
  sensitive: "Possible secret, not read",
  too_large: "Too large to read",
  suspicious_compression_ratio: "Suspicious compression, not read",
  read_error: "Could not be read",
  invalid_path: "Unsafe file path, skipped",
  encrypted: "Encrypted, skipped",
  symlink: "Symbolic link, skipped",
  file_limit: "Over the file limit, skipped",
};

export const DOC_LABELS = {
  overview: "Project overview",
  installation: "Installation guide",
  architecture: "Architecture",
  api: "API reference",
  database: "Database",
  code: "Code modules",
  development: "Development guide",
};

// Who stands behind a document's text.
export const CONTENT_STATUS = {
  ai_generated: { label: "AI-generated", tone: "slate" },
  user_edited: { label: "Edited by you", tone: "teal" },
  verified: { label: "Verified", tone: "emerald" },
};
