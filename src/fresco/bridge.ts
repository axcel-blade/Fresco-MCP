import { ToolError } from "../utils/errors.js";
import type { AppAdapter, Operation, Operations } from "./adapter.js";

/** Runs operations one at a time, each with a time limit. */
export class AppBridge {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly adapter: AppAdapter,
    private readonly timeoutMs: number,
  ) {}

  get source(): AppAdapter["source"] {
    return this.adapter.source;
  }

  run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    const result = this.queue.then(() => this.withTimeout(op, args));
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async withTimeout<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    const abort = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new ToolError("BRIDGE_TIMEOUT", `Fresco did not answer "${op}" within ${this.timeoutMs} ms. It may still finish: check before trying again.`));
        abort.abort();
      }, this.timeoutMs);
    });
    try {
      return await Promise.race([this.adapter.run(op, args, abort.signal), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
