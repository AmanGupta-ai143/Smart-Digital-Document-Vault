/** Copies only the listed keys from an object (an allow-list), ignoring everything else. */
function pick(source, keys) {
  const out = {};
  for (const key of keys) {
    if (source && source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

module.exports = pick;
