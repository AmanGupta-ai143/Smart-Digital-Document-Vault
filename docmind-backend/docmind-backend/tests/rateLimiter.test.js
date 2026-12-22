const express = require("express");
const request = require("supertest");
const { createLimiter } = require("../middleware/rateLimiter");

function appWithLimit(max) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(createLimiter({ windowMs: 60000, max, message: "slow down" }));
  app.get("/", (req, res) => res.json({ ok: true }));
  return app;
}

describe("auth rate limiter", () => {
  test("blocks after the limit with a user-facing message", async () => {
    const app = appWithLimit(3);
    for (let i = 0; i < 3; i++) expect((await request(app).get("/")).status).toBe(200);
    const blocked = await request(app).get("/");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toBe("slow down");
  });

  test("with trust proxy, clients behind the proxy are counted separately", async () => {
    const app = appWithLimit(1);
    expect((await request(app).get("/").set("X-Forwarded-For", "1.1.1.1")).status).toBe(200);
    expect((await request(app).get("/").set("X-Forwarded-For", "2.2.2.2")).status).toBe(200);
    expect((await request(app).get("/").set("X-Forwarded-For", "1.1.1.1")).status).toBe(429);
  });
});
