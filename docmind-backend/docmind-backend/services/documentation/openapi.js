"use strict";

/**
 * Builds an OpenAPI 3 document from the endpoints found in the code. Only what the code shows is included:
 * paths, methods, path and query parameters, the names of validated body fields, and whether authentication
 * middleware was detected. Response schemas are NOT invented; every response says it was not determined.
 */
function buildOpenApi(routes, project) {
  const paths = {};
  for (const r of routes) {
    const oaPath = r.fullPath.replace(/:(\w+)/g, "{$1}");
    const method = r.method.toLowerCase();
    if (!["get", "post", "put", "patch", "delete", "options", "head"].includes(method)) continue;

    const parameters = (r.fullPath.match(/:(\w+)/g) || []).map((p) => ({ name: p.slice(1), in: "path", required: true, schema: { type: "string" } }));
    const bodyFields = [];
    for (const v of r.validators || []) {
      const [where, field] = v.split(":");
      if (!field || field === "?") continue;
      if (where === "query") parameters.push({ name: field, in: "query", required: false, schema: {} });
      else if (where === "body") bodyFields.push(field);
      else if (where === "header") parameters.push({ name: field, in: "header", required: false, schema: {} });
    }
    const operation = {
      summary: r.key,
      tags: [r.fullPath.split("/").slice(0, 3).join("/") || "/"],
      parameters,
      responses: { default: { description: "Response structure is not determined from source code." } },
      "x-authentication-detected": r.auth === "required",
      ...(r.authVia ? { "x-authentication-middleware": r.authVia } : {}),
      "x-source": `${r.file}:${r.line}`,
    };
    if (bodyFields.length) {
      operation.requestBody = { content: { "application/json": { schema: { type: "object", properties: Object.fromEntries([...new Set(bodyFields)].map((f) => [f, {}])), description: "Field names come from request validation rules; types are not determined from source code." } } } };
    }
    paths[oaPath] = { ...(paths[oaPath] || {}), [method]: operation };
  }
  return {
    openapi: "3.0.3",
    info: { title: `${project.name} API`, version: "unspecified", description: "Generated from the project's source code. Response bodies are not documented because they cannot be determined reliably from source." },
    paths,
  };
}

module.exports = { buildOpenApi };
