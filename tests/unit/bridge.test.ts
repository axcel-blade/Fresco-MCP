import { describe, expect, it } from "vitest";
import type { AppAdapter } from "../../src/fresco/adapter.js";
import { AppBridge } from "../../src/fresco/bridge.js";

const adapter = (run: (op: string, signal: AbortSignal) => Promise<unknown>): AppAdapter => ({
  source: "mock",
  run: ((op: string, _args: unknown, signal: AbortSignal) => run(op, signal)) as AppAdapter["run"],
});

describe("AppBridge", () => {
  it("runs one operation at a time, in order, and continues after a failure", async () => {
    let active = 0;
    const order: string[] = [];
    const bridge = new AppBridge(adapter(async (op) => {
      expect(++active).toBe(1);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      order.push(op);
      if (op === "status") throw new Error("boom");
      return [];
    }), 1000);
    const results = await Promise.allSettled([bridge.run("status", {}), bridge.run("list_layers", {})]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
    expect(order).toEqual(["status", "list_layers"]);
  });

  it("times out, tells the adapter to stop, and stays usable", async () => {
    let aborted = false;
    const bridge = new AppBridge(adapter((op, signal) => {
      if (op !== "status") return Promise.resolve([]);
      return new Promise(() => signal.addEventListener("abort", () => (aborted = true)));
    }), 20);
    await expect(bridge.run("status", {})).rejects.toMatchObject({ code: "BRIDGE_TIMEOUT" });
    expect(aborted).toBe(true);
    await expect(bridge.run("list_layers", {})).resolves.toEqual([]);
  });
});
