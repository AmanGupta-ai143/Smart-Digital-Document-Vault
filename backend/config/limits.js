// Limits that protect the server from oversized or hostile archives. Each can be tightened per
// deployment through the environment; tests pass smaller values directly to the scanner.
const MB = 1024 * 1024;

module.exports = {
  MAX_ZIP_BYTES: (Number(process.env.MAX_ZIP_MB) || 25) * MB, // size of the uploaded archive
  MAX_ENTRIES: 20000, // entries (files + folders) in one archive
  MAX_FILES_STORED: 5000, // files recorded per project; the rest are counted as skipped
  MAX_FILE_BYTES: 2 * MB, // a file larger than this is listed but its content is never read
  MAX_TOTAL_READ_BYTES: 150 * MB, // total bytes decompressed from one archive
  MAX_DECLARED_BYTES: 2048 * MB, // total uncompressed size the archive may claim
  MAX_COMPRESSION_RATIO: 200, // files compressing better than this (and over 1 MB) are not read
  MAX_SKIPPED_LISTED: 200,
  MAX_PATH_LENGTH: 500,

  JOB: {
    LEASE_MS: 2 * 60 * 1000, // a worker owns a job this long unless it keeps renewing
    MAX_ATTEMPTS: 3,
    POLL_MS: 2000,
    RETRY_BASE_MS: 5000,
  },
};
