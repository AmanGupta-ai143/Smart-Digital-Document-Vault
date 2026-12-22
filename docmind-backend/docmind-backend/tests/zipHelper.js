const yazl = require("yazl");

/** Builds a ZIP in memory. entries: [{ name, content?, mode? }]; a name ending in "/" is a folder. */
function buildZip(entries) {
  return new Promise((resolve, reject) => {
    const zip = new yazl.ZipFile();
    for (const e of entries) {
      if (e.name.endsWith("/")) zip.addEmptyDirectory(e.name);
      else zip.addBuffer(Buffer.isBuffer(e.content) ? e.content : Buffer.from(e.content ?? ""), e.name, { mode: e.mode, compress: e.compress !== false });
    }
    zip.end();
    const chunks = [];
    zip.outputStream.on("data", (c) => chunks.push(c));
    zip.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
    zip.outputStream.on("error", reject);
  });
}

/** Replaces a file name with another of the same length, in every header (yazl refuses to write unsafe names itself). */
function renameEntry(buf, from, to) {
  if (from.length !== to.length) throw new Error("names must be the same length");
  const out = Buffer.from(buf);
  const needle = Buffer.from(from);
  for (let i = out.indexOf(needle); i !== -1; i = out.indexOf(needle, i + 1)) Buffer.from(to).copy(out, i);
  return out;
}

/** Marks every entry as encrypted by setting bit 0 of the general-purpose flags in each header. */
function markEncrypted(buf) {
  const out = Buffer.from(buf);
  for (let i = out.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04])); i !== -1; i = out.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), i + 1)) out[i + 6] |= 1;
  for (let i = out.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); i !== -1; i = out.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), i + 1)) out[i + 8] |= 1;
  return out;
}

/** Makes the central directory claim a smaller uncompressed size than the data really has. */
function understateSize(buf, newSize) {
  const out = Buffer.from(buf);
  for (let i = out.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); i !== -1; i = out.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), i + 1)) out.writeUInt32LE(newSize, i + 24);
  return out;
}

module.exports = { buildZip, renameEntry, markEncrypted, understateSize };
