const request = require("supertest");
const { query, makeFakeUser, accessToken } = require("./helpers");

jest.mock("../models/User", () => ({ findById: jest.fn(), findByIdAndDelete: jest.fn().mockResolvedValue({}) }));
jest.mock("../services/projectService", () => ({ deleteAllProjectsOfUser: jest.fn().mockResolvedValue(undefined), hasActiveJob: jest.fn(), deleteRepositoryData: jest.fn(), refreshAnalysisStatus: jest.fn() }));

const User = require("../models/User");
const projectService = require("../services/projectService");
const app = require("../server");

test("deleting an account also deletes the user's projects and stored archives, before the user record", async () => {
  const user = makeFakeUser({ _id: "64a000000000000000000001" });
  user.devices.push({ deviceLabel: "Laptop" });
  User.findById.mockReturnValue(query(user));
  const order = [];
  projectService.deleteAllProjectsOfUser.mockImplementation(async () => { order.push("projects"); });
  User.findByIdAndDelete.mockImplementation(async () => { order.push("user"); });

  const res = await request(app).delete("/api/settings/account").set({ Authorization: `Bearer ${accessToken(user._id, "dev1", { type: "access" })}` });
  expect(res.status).toBe(200);
  expect(projectService.deleteAllProjectsOfUser).toHaveBeenCalledWith(user._id);
  expect(order).toEqual(["projects", "user"]);
});
