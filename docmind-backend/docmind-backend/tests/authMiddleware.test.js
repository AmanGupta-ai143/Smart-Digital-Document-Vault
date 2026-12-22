const { query, makeFakeUser, accessToken } = require("./helpers");

jest.mock("../models/User", () => ({ findById: jest.fn() }));
const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");

function run(token) {
  const req = { headers: token ? { authorization: `Bearer ${token}` } : {} };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  return requireAuth(req, res, next).then(() => ({ req, res, next }));
}

describe("requireAuth", () => {
  let user;
  beforeEach(() => {
    user = makeFakeUser();
    user.devices.push({ deviceLabel: "Laptop" }); // _id: dev1
    User.findById.mockReset();
    User.findById.mockReturnValue(query(user));
  });

  test("rejects requests with no token", async () => {
    const { res, next } = await run(null);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test("accepts a valid access token for a live device session", async () => {
    const { req, next } = await run(accessToken(user._id, "dev1", { type: "access" }));
    expect(next).toHaveBeenCalled();
    expect(req.user).toBe(user);
    expect(req.deviceId).toBe("dev1");
  });

  test("rejects the 2FA pending token, even though it has a valid subject", async () => {
    const { res, next } = await run(accessToken(user._id, undefined, { type: "2fa_pending" }));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
    expect(User.findById).not.toHaveBeenCalled();
  });

  test("rejects an untyped legacy token", async () => {
    const { res, next } = await run(accessToken(user._id, "dev1"));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test("rejects a token whose device session was removed", async () => {
    const { res, next } = await run(accessToken(user._id, "dev-gone", { type: "access" }));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "SESSION_REVOKED" }));
    expect(next).not.toHaveBeenCalled();
  });

  test("rejects when the account no longer exists", async () => {
    User.findById.mockReturnValue(query(null));
    const { res, next } = await run(accessToken(user._id, "dev1", { type: "access" }));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test("reports an expired token distinctly", async () => {
    const { res } = await run(accessToken(user._id, "dev1", { type: "access" }, { expiresIn: -10 }));
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "TOKEN_EXPIRED" }));
  });

  test("rejects a token signed with a different secret", async () => {
    const forged = require("jsonwebtoken").sign({ sub: user._id, deviceId: "dev1", type: "access" }, "wrong");
    const { res, next } = await run(forged);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
