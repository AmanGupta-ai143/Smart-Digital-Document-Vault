const request = require("supertest");
const speakeasy = require("speakeasy");
const { query, makeFakeUser } = require("./helpers");

jest.mock("../models/User", () => ({ findById: jest.fn(), findOne: jest.fn() }));
jest.mock("../utils/logActivity", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../utils/notify", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../utils/email", () => ({
  sendLoginAlertEmail: jest.fn().mockResolvedValue(null),
  sendVerificationEmail: jest.fn().mockResolvedValue(null),
  sendPasswordResetEmail: jest.fn().mockResolvedValue(null),
}));

const User = require("../models/User");
const app = require("../server");

describe("two-factor login", () => {
  let user, secret;
  beforeEach(() => {
    secret = speakeasy.generateSecret().base32;
    user = makeFakeUser({ twoFactorEnabled: true, twoFactorSecret: secret });
    User.findOne.mockReturnValue(query(user));
    User.findById.mockReturnValue(query(user));
  });

  test("password step returns a pending token and no session", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "test@example.com", password: "password123" });
    expect(res.status).toBe(200);
    expect(res.body.requires2FA).toBe(true);
    expect(res.body.accessToken).toBeUndefined();
    expect(user.devices).toHaveLength(0);
  });

  test("the pending token does NOT open protected routes (2FA bypass regression)", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: "test@example.com", password: "password123" });
    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${login.body.pendingToken}`);
    expect(me.status).toBe(401);
    const docs = await request(app).get("/api/documents").set("Authorization", `Bearer ${login.body.pendingToken}`);
    expect(docs.status).toBe(401);
  });

  test("a correct authenticator code completes login and the new token works", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: "test@example.com", password: "password123" });
    const code = speakeasy.totp({ secret, encoding: "base32" });
    const verify = await request(app).post("/api/auth/2fa/login-verify").send({ pendingToken: login.body.pendingToken, token: code });
    expect(verify.status).toBe(200);
    expect(verify.body.accessToken).toBeTruthy();

    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${verify.body.accessToken}`);
    expect(me.status).toBe(200);
  });

  test("a wrong code is rejected", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: "test@example.com", password: "password123" });
    const verify = await request(app).post("/api/auth/2fa/login-verify").send({ pendingToken: login.body.pendingToken, token: "000000" });
    expect(verify.status).toBe(401);
  });

  test("an access token cannot be used as a pending token", async () => {
    const plain = makeFakeUser();
    User.findOne.mockReturnValue(query(plain));
    User.findById.mockReturnValue(query(plain));
    const login = await request(app).post("/api/auth/login").send({ email: "test@example.com", password: "password123" });
    const verify = await request(app).post("/api/auth/2fa/login-verify").send({ pendingToken: login.body.accessToken, token: "123456" });
    expect(verify.status).toBe(401);
  });
});

describe("session revocation", () => {
  let user, token;
  beforeEach(async () => {
    user = makeFakeUser();
    User.findOne.mockReturnValue(query(user));
    User.findById.mockReturnValue(query(user));
    const login = await request(app).post("/api/auth/login").send({ email: "test@example.com", password: "password123" });
    token = login.body.accessToken;
  });

  test("token works while the device session exists", async () => {
    expect((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`)).status).toBe(200);
  });

  test("token stops working immediately after logout", async () => {
    await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${token}`);
    expect((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`)).status).toBe(401);
  });

  test("changing the password signs out other devices but keeps this one", async () => {
    user.devices.push({ deviceLabel: "Phone" });
    expect(user.devices).toHaveLength(2);
    const res = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "password123", newPassword: "newpassword456" });
    expect(res.status).toBe(200);
    expect(user.devices).toHaveLength(1);
    expect(user.devices[0].deviceLabel).not.toBe("Phone");
    expect((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`)).status).toBe(200);
  });
});
