const multer = require("multer");
const { MAX_ZIP_BYTES } = require("../config/limits");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ZIP_BYTES, files: 1, fields: 5 },
  fileFilter: (req, file, cb) => {
    if (!/\.zip$/i.test(file.originalname || "")) return cb(new Error("Only .zip files can be imported."));
    cb(null, true);
  },
});

/** Accepts one file in the "archive" field and turns multer's errors into clear messages. */
function zipUpload(req, res, next) {
  upload.single("archive")(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ message: `ZIP files can be up to ${Math.round(MAX_ZIP_BYTES / 1024 / 1024)} MB. Leave out folders such as node_modules and .git before zipping.` });
    return res.status(400).json({ message: err.message || "The upload could not be read." });
  });
}

module.exports = { zipUpload };
