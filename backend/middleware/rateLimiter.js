const rateLimit = require("express-rate-limit");

function createLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message },
  });
}

// Sign-in, verification and reset endpoints accept guessable codes, so they get a much
// tighter limit than the general API limiter (per IP; see "trust proxy" in server.js).
const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 20,
  message: "Too many attempts. Please wait a few minutes and try again.",
});

module.exports = { createLimiter, authLimiter };
