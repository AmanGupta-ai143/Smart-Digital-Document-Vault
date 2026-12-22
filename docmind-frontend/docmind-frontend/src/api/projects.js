import { apiRequest } from "./client.js";

function toQuery(params = {}) {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return q ? `?${q}` : "";
}

export const listProjects = (params = {}) => apiRequest(`/projects${toQuery(params)}`); // { projects, total, page, limit }
export const getProject = (id) => apiRequest(`/projects/${id}`).then((d) => d.project);
export const createProject = (payload) => apiRequest("/projects", { method: "POST", body: payload }).then((d) => d.project);
export const updateProject = (id, patch) => apiRequest(`/projects/${id}`, { method: "PATCH", body: patch }).then((d) => d.project);
export const archiveProject = (id) => apiRequest(`/projects/${id}/archive`, { method: "POST" }).then((d) => d.project);
export const restoreProject = (id) => apiRequest(`/projects/${id}/restore`, { method: "POST" }).then((d) => d.project);
export const deleteProject = (id) => apiRequest(`/projects/${id}`, { method: "DELETE" });
