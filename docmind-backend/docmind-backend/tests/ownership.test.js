const request = require("supertest");
const { query, makeFakeUser, accessToken } = require("./helpers");

jest.mock("../models/User", () => ({ findById: jest.fn(), findOne: jest.fn() }));
jest.mock("../models/Contact", () => ({ create: jest.fn(), findOneAndUpdate: jest.fn(), find: jest.fn() }));
jest.mock("../models/Reminder", () => ({ create: jest.fn() }));
jest.mock("../models/Document", () => ({ findOne: jest.fn(), updateOne: jest.fn(), CATEGORIES: [] }));
jest.mock("../utils/logActivity", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../utils/notify", () => jest.fn().mockResolvedValue(undefined));

const User = require("../models/User");
const Contact = require("../models/Contact");
const Reminder = require("../models/Reminder");
const Document = require("../models/Document");
const app = require("../server");

let user, auth;
beforeEach(() => {
  jest.clearAllMocks();
  user = makeFakeUser();
  user.devices.push({ deviceLabel: "Laptop" });
  User.findById.mockReturnValue(query(user));
  auth = { Authorization: `Bearer ${accessToken(user._id, "dev1", { type: "access" })}` };
});

describe("contacts mass-assignment", () => {
  test("PATCH ignores userId and other non-contact fields", async () => {
    Contact.findOneAndUpdate.mockResolvedValue({ _id: "c1", name: "Ravi" });
    const res = await request(app)
      .patch("/api/contacts/c1")
      .set(auth)
      .send({ name: "Ravi", userId: "64b0000000000000000000ff", _id: "x", createdAt: "2000-01-01" });
    expect(res.status).toBe(200);
    const [filter, update, options] = Contact.findOneAndUpdate.mock.calls[0];
    expect(filter.userId).toBe(user._id);
    expect(update).toEqual({ name: "Ravi" });
    expect(options.runValidators).toBe(true);
  });

  test("POST always stamps the caller as owner", async () => {
    Contact.create.mockResolvedValue({ _id: "c1", name: "Ravi" });
    await request(app).post("/api/contacts").set(auth).send({ name: "Ravi", phoneNumber: "123", userId: "64b0000000000000000000ff" });
    expect(Contact.create.mock.calls[0][0].userId).toBe(user._id);
  });
});

describe("reminders ownership", () => {
  const body = { title: "Renew", date: "2027-01-10T00:00:00.000Z", documentId: "64b0000000000000000000aa" };

  test("rejects a reminder that points at someone else's document", async () => {
    Document.findOne.mockReturnValue(query(null));
    const res = await request(app).post("/api/reminders").set(auth).send(body);
    expect(res.status).toBe(400);
    expect(Reminder.create).not.toHaveBeenCalled();
    expect(Document.findOne.mock.calls[0][0].userId).toBe(user._id);
  });

  test("accepts a reminder for the caller's own document and drops unknown fields", async () => {
    Document.findOne.mockReturnValue(query({ _id: body.documentId }));
    Reminder.create.mockResolvedValue({ _id: "r1", title: "Renew", date: body.date });
    const res = await request(app).post("/api/reminders").set(auth).send({ ...body, userId: "evil", notified1d: true });
    expect(res.status).toBe(201);
    const created = Reminder.create.mock.calls[0][0];
    expect(created.userId).toBe(user._id);
    expect(created.notified1d).toBeUndefined();
  });

  test("rejects a malformed document id", async () => {
    const res = await request(app).post("/api/reminders").set(auth).send({ ...body, documentId: "not-an-id" });
    expect(res.status).toBe(400);
  });
});
