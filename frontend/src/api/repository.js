import { apiRequest } from "./client.js";

const base = (projectId) => `/projects/${projectId}`;

export const getRepository = (projectId) => apiRequest(`${base(projectId)}/repository`); // { repository, analysis, job }

export function uploadZip(projectId, file) {
  const form = new FormData();
  form.append("archive", file);
  return apiRequest(`${base(projectId)}/repository/zip`, { method: "POST", isFormData: true, body: form }); // { repository, job }
}

export const getJob = (projectId, jobId) => apiRequest(`${base(projectId)}/jobs/${jobId}`).then((d) => d.job);
export const cancelJob = (projectId, jobId) => apiRequest(`${base(projectId)}/jobs/${jobId}/cancel`, { method: "POST" });
export const removeRepository = (projectId) => apiRequest(`${base(projectId)}/repository`, { method: "DELETE" });

export function listFiles(projectId, params = {}) {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return apiRequest(`${base(projectId)}/files${q ? `?${q}` : ""}`); // { files, total, page, limit }
}
