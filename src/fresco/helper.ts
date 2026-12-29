import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { PROJECT_ROOT } from "../config/index.js";
import { ToolError, type ErrorCode } from "../utils/errors.js";
import type { Rect } from "./canvas.js";

/** A control in Fresco's window, as UI Automation describes it. Positions are screen pixels. */
export interface Control extends Rect {
  type: string;
  name: string;
  id: string;
  cls: string;
  enabled: boolean;
  on?: boolean;
  selected?: boolean;
  value?: string;
}

/** Sends one request to Windows and returns its answer. */
export interface Helper {
  request<T = unknown>(op: string, args?: object): Promise<T>;
  close(): void;
}

interface Reply {
  id: number;
  ok: boolean;
  data?: unknown;
  error?: { code: ErrorCode; message: string };
}

/** The helper process, fresco-scripts/bridge.ps1. It starts on first use and again after it stops. */
export class PowerShellHelper implements Helper {
  private child: ChildProcessWithoutNullStreams | undefined;
  private readonly waiting = new Map<number, { resolve(data: unknown): void; reject(err: Error): void }>();
  private nextId = 1;

  request<T>(op: string, args: object = {}): Promise<T> {
    if (process.platform !== "win32") {
      return Promise.reject(new ToolError("BRIDGE_UNAVAILABLE", "Fresco can only be controlled on Windows. Adobe Fresco has no scripting interface on iPad and iPhone."));
    }
    const child = (this.child ??= this.start());
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (data: unknown) => void, reject });
      child.stdin.write(`${JSON.stringify({ id, op, args })}\n`);
    });
  }

  close(): void {
    const child = this.child;
    this.child = undefined;
    child?.kill();
    this.fail(new ToolError("BRIDGE_UNAVAILABLE", "The Windows helper was stopped."));
  }

  private start(): ChildProcessWithoutNullStreams {
    const shell = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const script = join(PROJECT_ROOT, "fresco-scripts", "bridge.ps1");
    const child = spawn(shell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script], { windowsHide: true });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
    child.stdin.on("error", () => undefined); // reported by "exit"
    createInterface({ input: child.stdout }).on("line", (line) => {
      let reply: Reply;
      try {
        reply = JSON.parse(line) as Reply;
      } catch {
        return;
      }
      const wait = this.waiting.get(reply.id);
      this.waiting.delete(reply.id);
      if (reply.ok) wait?.resolve(reply.data);
      else wait?.reject(new ToolError(reply.error?.code ?? "APP_ERROR", reply.error?.message ?? "The Windows helper failed."));
    });
    const stopped = (why: string) => {
      if (this.child !== child) return;
      this.child = undefined;
      this.fail(new ToolError("BRIDGE_UNAVAILABLE", `The Windows helper stopped: ${why}`));
    };
    child.on("error", (err) => stopped(err.message));
    child.on("exit", (code) => stopped(stderr.trim() || `exit code ${code}`));
    return child;
  }

  private fail(err: Error): void {
    for (const wait of this.waiting.values()) wait.reject(err);
    this.waiting.clear();
  }
}
