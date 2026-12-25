"use strict";

const DEFAULT_WEIGHTS = {
  overview: 0.2,
  installation: 0.15,
  architecture: 0.2,
  api: 0.2,
  database: 0.15,
  modules: 0.1,
};

function calculateCompletenessScore(docs = [], weights = DEFAULT_WEIGHTS) {
  const byType = new Map(docs.map((d) => [d.type, d]));
  const categories = {};
  let total = 0;

  for (const [key, weight] of Object.entries(weights)) {
    const doc = byType.get(key);
    const hasContent = Boolean(doc && String(doc.content || "").trim().length > 20);
    const coverage = hasContent ? 100 : 0;
    categories[key] = coverage;
    total += coverage * weight;
  }

  return {
    score: Math.round(total),
    categories,
    disclaimer: "A high completeness score measures section coverage, not technical correctness.",
  };
}

function buildHealthReport({ docs = [], suggestions = [], latestRevision = null }) {
  const issues = [];
  const docTypes = new Set(docs.filter((d) => String(d.content || "").trim().length > 20).map((d) => d.type));
  for (const required of ["overview", "installation", "architecture", "api", "database"]) {
    if (!docTypes.has(required)) {
      issues.push({
        severity: "warning",
        type: "missing_documentation",
        section: required,
        message: `Missing ${required} documentation.`,
      });
    }
  }
  const pending = suggestions.filter((s) => s.reviewStatus === "pending");
  for (const s of pending) {
    issues.push({
      severity: "info",
      type: "outdated_documentation",
      section: s.sectionType,
      message: `${s.sectionType} documentation may be outdated due to recent code changes.`,
    });
  }
  if (latestRevision) {
    for (const d of docs) {
      if (d.sourceRevision && d.sourceRevision !== latestRevision) {
        issues.push({
          severity: "warning",
          type: "stale_revision",
          section: d.type,
          message: `${d.type} documentation is linked to an older repository revision (${String(d.sourceRevision).slice(0, 8)}).`,
        });
      }
    }
  }
  return { healthy: issues.length === 0, issueCount: issues.length, issues };
}

module.exports = { calculateCompletenessScore, buildHealthReport, DEFAULT_WEIGHTS };
