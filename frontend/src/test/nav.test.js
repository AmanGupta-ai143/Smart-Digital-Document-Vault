import { describe, test, expect } from "vitest";
import { pageKeyFromPath, visibleNavGroups, PAGE_PATHS } from "../lib/nav.js";

describe("navigation model", () => {
  test("maps URLs to page keys", () => {
    expect(pageKeyFromPath("/")).toBe("dashboard");
    expect(pageKeyFromPath("/projects")).toBe("projects");
    expect(pageKeyFromPath("/security")).toBe("security");
    expect(pageKeyFromPath("/vault")).toBe("vault");
    expect(pageKeyFromPath("/vault/documents/abc123")).toBe("documents");
    expect(pageKeyFromPath("/vault/reminders")).toBe("reminders");
    expect(pageKeyFromPath("/something-unknown")).toBe("dashboard");
  });

  test("legacy vault group is hidden unless enabled", () => {
    expect(visibleNavGroups(false).some((g) => g.vaultOnly)).toBe(false);
    expect(visibleNavGroups(true).some((g) => g.vaultOnly)).toBe(true);
  });

  test("every clickable item has a route; unbuilt items are marked soon", () => {
    for (const group of visibleNavGroups(true)) {
      for (const item of group.items) {
        if (item.soon) expect(PAGE_PATHS[item.key]).toBeUndefined();
        else expect(PAGE_PATHS[item.key]).toBeDefined();
      }
    }
  });
});
