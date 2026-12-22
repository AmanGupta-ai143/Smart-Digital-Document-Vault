jest.mock("../models/AnalysisJob", () =>
  require("./fakeCollection").createCollection({
    defaults: () => ({ type: "import", status: "queued", active: true, attempts: 0, maxAttempts: 3, runAfter: new Date(), cancelRequested: false, progress: { stage: "queued", percent: 0 } }),
    partialUnique: { field: "projectId", when: { active: true } },
  })
);

const AnalysisJob = require("../models/AnalysisJob");
const queue = require("../services/jobQueue");
const { JOB } = require("../config/limits");

const owner = "64a000000000000000000001";
const mk = (projectId, extra = {}) => AnalysisJob.__seed({ ownerId: owner, projectId, repositoryId: "r1", ...extra });

beforeEach(() => AnalysisJob.__reset());

describe("job queue", () => {
  test("allows only one active job per project, but different projects in parallel", async () => {
    await queue.enqueue({ ownerId: owner, projectId: "p1", repositoryId: "r1", revision: "x" });
    await expect(queue.enqueue({ ownerId: owner, projectId: "p1", repositoryId: "r1", revision: "y" })).rejects.toMatchObject({ status: 409 });
    await expect(queue.enqueue({ ownerId: owner, projectId: "p2", repositoryId: "r2", revision: "z" })).resolves.toBeTruthy();
  });

  test("a finished job no longer blocks a new one", async () => {
    const job = await queue.enqueue({ ownerId: owner, projectId: "p1", repositoryId: "r1", revision: "x" });
    const claimed = await queue.claimNext("w1");
    await queue.complete(claimed, { totalFiles: 1 });
    expect(job.active).toBe(false);
    await expect(queue.enqueue({ ownerId: owner, projectId: "p1", repositoryId: "r1", revision: "y" })).resolves.toBeTruthy();
  });

  test("claims the oldest queued job and marks it running with a lease", async () => {
    const first = mk("p1", { createdAt: new Date(1000) });
    mk("p2", { createdAt: new Date(2000) });
    const job = await queue.claimNext("w1");
    expect(job._id).toBe(first._id);
    expect(job).toMatchObject({ status: "running", lockedBy: "w1", attempts: 1 });
    expect(job.lockedUntil.getTime()).toBeGreaterThan(Date.now());
  });

  test("two workers never get the same job", async () => {
    mk("p1");
    const a = await queue.claimNext("w1");
    const b = await queue.claimNext("w2");
    expect(a).toBeTruthy();
    expect(b).toBeNull();
  });

  test("does not claim a job that is waiting for its retry time", async () => {
    mk("p1", { runAfter: new Date(Date.now() + 60000) });
    expect(await queue.claimNext("w1")).toBeNull();
  });

  test("recovers a job whose worker died (expired lease) and counts another attempt", async () => {
    mk("p1", { status: "running", lockedBy: "dead-worker", lockedUntil: new Date(Date.now() - 1000), attempts: 1 });
    const job = await queue.claimNext("w2");
    expect(job).toMatchObject({ lockedBy: "w2", attempts: 2, status: "running" });
  });

  test("leaves a running job alone while its lease is valid", async () => {
    mk("p1", { status: "running", lockedBy: "w1", lockedUntil: new Date(Date.now() + 60000) });
    expect(await queue.claimNext("w2")).toBeNull();
  });

  test("heartbeat extends the lease for the owner and reports loss for anyone else", async () => {
    mk("p1");
    const job = await queue.claimNext("w1");
    const before = job.lockedUntil.getTime();
    expect(await queue.heartbeat({ _id: job._id, lockedBy: "w1" }, new Date(Date.now() + 30000))).toBe(true);
    expect(job.lockedUntil.getTime()).toBeGreaterThan(before);
    expect(await queue.heartbeat({ _id: job._id, lockedBy: "intruder" })).toBe(false);
  });

  test("a retryable failure goes back to the queue with growing back-off", async () => {
    mk("p1");
    const job = await queue.claimNext("w1");
    const now = new Date();
    expect(await queue.fail(job, Object.assign(new Error("net"), { retryable: true }), now)).toBe("retry");
    expect(job).toMatchObject({ status: "queued", active: true, lockedBy: null });
    expect(job.runAfter.getTime() - now.getTime()).toBe(queue.backoffMs(1));
    expect(queue.backoffMs(2)).toBeGreaterThan(queue.backoffMs(1));
  });

  test("stops retrying after the maximum attempts", async () => {
    mk("p1", { attempts: 2, maxAttempts: 3 });
    const job = await queue.claimNext("w1"); // attempt 3
    expect(job.attempts).toBe(3);
    expect(await queue.fail(job, new Error("again"))).toBe("failed");
    expect(job).toMatchObject({ status: "failed", active: false });
    expect(job.error).toBe("The import failed. Please try again.");
  });

  test("a non-retryable failure fails at once with a safe message", async () => {
    mk("p1");
    const job = await queue.claimNext("w1");
    const err = Object.assign(new Error("internal stack detail"), { retryable: false, userMessage: "The ZIP archive is empty." });
    expect(await queue.fail(job, err)).toBe("failed");
    expect(job.error).toBe("The ZIP archive is empty.");
    expect(job.error).not.toContain("internal");
  });

  test("cancelling: queued jobs stop immediately, running jobs are flagged", async () => {
    const queued = mk("p1");
    expect(await queue.requestCancel(queued)).toBe("cancelled");
    expect(queued).toMatchObject({ status: "cancelled", active: false });

    const running = mk("p2", { status: "running", lockedBy: "w1", lockedUntil: new Date(Date.now() + 60000) });
    expect(await queue.requestCancel(running)).toBe("cancelling");
    expect(running.cancelRequested).toBe(true);
    expect(await queue.isCancelRequested(running._id)).toBe(true);

    const done = mk("p3", { status: "completed", active: false });
    expect(await queue.requestCancel(done)).toBe("finished");
  });

  test("lease and retry settings are sane", () => {
    expect(JOB.LEASE_MS).toBeGreaterThan(JOB.POLL_MS * 10);
    expect(JOB.MAX_ATTEMPTS).toBeGreaterThanOrEqual(2);
  });
});
