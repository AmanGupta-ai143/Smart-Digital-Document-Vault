process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-test-secret-test-secret";
process.env.GEMINI_API_KEY = "test-key";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.AUTH_RATE_LIMIT_MAX = "1000"; // route tests must not trip the limiter; it has its own test
process.env.IMPORT_RATE_LIMIT_MAX = "1000";
