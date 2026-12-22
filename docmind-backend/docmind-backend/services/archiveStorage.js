const { cloudinary } = require("../config/cloudStorage");

/**
 * Private storage for imported archives (Cloudinary "raw" + "authenticated"). Archives are never
 * reachable by a plain link; the worker fetches them through a signed, short-lived URL.
 */
function put(buffer, key) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { public_id: key, resource_type: "raw", type: "authenticated", overwrite: true, invalidate: true },
      (error, result) => (error ? reject(error) : resolve({ storageKey: result.public_id }))
    );
    stream.end(buffer);
  });
}

async function get(key, { maxBytes, timeoutMs = 60000 } = {}) {
  const url = cloudinary.url(key, { resource_type: "raw", type: "authenticated", sign_url: true, secure: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw Object.assign(new Error(`Archive download failed (${res.status}).`), { retryable: res.status >= 500 || res.status === 429 });
    const buffer = Buffer.from(await res.arrayBuffer());
    if (maxBytes && buffer.length > maxBytes) throw Object.assign(new Error("Stored archive is larger than allowed."), { retryable: false, userMessage: "The stored archive is larger than allowed." });
    return buffer;
  } catch (err) {
    if (err.retryable === undefined) err.retryable = true; // network errors and timeouts are worth retrying
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function remove(key) {
  return cloudinary.uploader.destroy(key, { resource_type: "raw", type: "authenticated", invalidate: true });
}

module.exports = { put, get, remove };
