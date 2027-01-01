import { describe, expect, it, vi } from "vitest";
import { later } from "../src/internal/later.ts";

describe("code that is fetched for an act", () => {
  it("is used when it is here", async () => {
    const use = vi.fn();
    later(Promise.resolve(3), use);
    await vi.waitFor(() => expect(use).toHaveBeenCalledWith(3));
  });
  it("cannot be fetched: the other way is taken, or nothing happens, and nothing is left unhandled", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const [use, otherwise] = [vi.fn(), vi.fn()];
    later(Promise.reject(new Error("offline")), use, otherwise);
    later(Promise.reject(new Error("offline")), use);
    await new Promise((done) => setTimeout(done, 5));
    process.off("unhandledRejection", unhandled);
    expect(otherwise).toHaveBeenCalledOnce();
    expect(use).not.toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
  });
});
