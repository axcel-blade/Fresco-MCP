import type { Control, Helper } from "../../src/fresco/helper.js";

export const control = (id: string, more: Partial<Control> = {}): Control => ({
  type: "Button", name: id, id, cls: "", enabled: true, x: 0, y: 0, width: 40, height: 40, ...more,
});

/** Fresco's window as a list of controls, with what happens when they are used. */
export class FakeFresco implements Helper {
  requests: { op: string; args: any }[] = [];
  /** The canvas is not where it is expected. */
  shifted = false;
  onInvoke: Record<string, () => void> = {};
  onRequest: (op: string, args: any) => unknown = () => ({});

  constructor(public controls: Control[]) {}

  remove(id: string): void {
    this.controls = this.controls.filter((c) => c.id !== id);
  }

  ops(op: string): any[] {
    return this.requests.filter((r) => r.op === op).map((r) => r.args);
  }

  async request<T>(op: string, args: any = {}): Promise<T> {
    this.requests.push({ op, args });
    if (op === "snapshot") return { elements: [...this.controls] } as T;
    if (op === "status") return { installed: true, running: true, version: "5.7.1", view: { x: 0, y: 42, width: 2560, height: 1486 } } as T;
    if (op === "maximize") return { changed: false } as T;
    if (op === "pixels") return { colors: args.points.filter((_: number, i: number) => i % 2 === 0).map((_: number, i: number) => (this.shifted && i === 0 ? 0xffffff : 0x252525)) } as T;
    const answer = this.onRequest(op, args); // may throw, like a control that moved
    if (op === "invoke") this.onInvoke[args.id]?.();
    if (op === "click") {
      const hit = [...this.controls].reverse().find((c) => args.x >= c.x && args.x < c.x + c.width && args.y >= c.y && args.y < c.y + c.height);
      if (hit) this.onInvoke[hit.id]?.();
    }
    return answer as T;
  }

  close(): void {}
}
