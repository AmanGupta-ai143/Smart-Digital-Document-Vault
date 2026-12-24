import { apiRequest } from "./client.js";

const base = (id) => `/projects/${id}/docs`;

export const listDocs = (id) => apiRequest(base(id)); // { types, canGenerate, aiConfigured, currentRevision, job }
export const getDoc = (id, type) => apiRequest(`${base(id)}/${type}`).then((d) => d.document);
export const generateDocs = (id, types) => apiRequest(`${base(id)}/generate`, { method: "POST", body: types ? { types } : {} }).then((d) => d.job);
export const saveDoc = (id, type, content) => apiRequest(`${base(id)}/${type}`, { method: "PUT", body: { content } }).then((d) => d.document);
export const verifyDoc = (id, type) => apiRequest(`${base(id)}/${type}/verify`, { method: "POST" }).then((d) => d.document);
export const acceptProposal = (id, type) => apiRequest(`${base(id)}/${type}/proposal/accept`, { method: "POST" }).then((d) => d.document);
export const discardProposal = (id, type) => apiRequest(`${base(id)}/${type}/proposal`, { method: "DELETE" }).then((d) => d.document);
export const listVersions = (id, type) => apiRequest(`${base(id)}/${type}/versions`).then((d) => d.versions);
export const getVersion = (id, type, n) => apiRequest(`${base(id)}/${type}/versions/${n}`).then((d) => d.version);
export const getOpenApi = (id) => apiRequest(`${base(id)}/openapi`);
