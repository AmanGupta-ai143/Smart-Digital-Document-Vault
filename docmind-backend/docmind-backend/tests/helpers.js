const jwt = require("jsonwebtoken");

/** A mongoose-like query: awaitable, and also supports .select(). */
const query = (value) => ({
  select: () => Promise.resolve(value),
  then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
});

/** Minimal stand-in for a User document with an embedded devices array. */
function makeFakeUser(overrides = {}) {
  const withId = (arr) => {
    arr.id = (id) => arr.find((d) => String(d._id) === String(id)) || null;
    const push = arr.push.bind(arr);
    // Mimic mongoose: pushing a subdocument gives it an _id.
    arr.push = (d) => push({ _id: `dev${arr.length + 1}`, ...d });
    return arr;
  };
  let devices = withId([]);
  const user = {
    _id: "64b000000000000000000001",
    name: "Test User",
    email: "test@example.com",
    emailVerified: true,
    twoFactorEnabled: false,
    failedLoginAttempts: 0,
    preferences: { notifications: { security: false } },
    // Mongoose casts assigned arrays back into document arrays; do the same here.
    get devices() { return devices; },
    set devices(value) { devices = withId([...value]); },
    comparePassword: jest.fn().mockResolvedValue(true),
    setPassword: jest.fn().mockResolvedValue(undefined),
    save: jest.fn().mockResolvedValue(undefined),
    toSafeJSON() {
      return { _id: this._id, name: this.name, email: this.email };
    },
    ...overrides,
  };
  return user;
}

function accessToken(sub, deviceId, extra = {}, opts = {}) {
  return jwt.sign({ sub, deviceId, ...extra }, process.env.JWT_SECRET, { expiresIn: "5m", ...opts });
}

module.exports = { query, makeFakeUser, accessToken };
