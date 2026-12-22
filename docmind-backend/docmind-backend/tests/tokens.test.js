const jwt = require("jsonwebtoken");
const { signAccessToken, signPendingToken, verifyPendingToken } = require("../utils/tokens");

describe("token separation", () => {
  test("access tokens are typed and carry the device id", () => {
    const payload = jwt.verify(signAccessToken("u1", "d1"), process.env.JWT_SECRET);
    expect(payload).toMatchObject({ sub: "u1", deviceId: "d1", type: "access" });
  });

  test("access token default lifetime is short", () => {
    const { exp, iat } = jwt.decode(signAccessToken("u1", "d1"));
    expect(exp - iat).toBeLessThanOrEqual(60 * 60);
  });

  test("a pending 2FA token cannot be verified with the main secret", () => {
    const pending = signPendingToken({ sub: "u1" });
    expect(() => jwt.verify(pending, process.env.JWT_SECRET)).toThrow();
  });

  test("pending verification accepts its own token and rejects an access token", () => {
    expect(verifyPendingToken(signPendingToken({ sub: "u1" })).sub).toBe("u1");
    expect(() => verifyPendingToken(signAccessToken("u1", "d1"))).toThrow();
  });
});
