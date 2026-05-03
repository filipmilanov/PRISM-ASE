import { encodeControlCommand, toControlCommand } from "./cdr.ts";
import { DriveCommand } from "./types.ts";

export interface ControlPublisher {
  publish(command: DriveCommand): Promise<void>;
  close(): Promise<void>;
}

export class DryRunPublisher implements ControlPublisher {
  public readonly commands: DriveCommand[] = [];

  async publish(command: DriveCommand): Promise<void> {
    this.commands.push(command);
    console.log(
      `GAMEPAD_COMMAND: throttle=${command.throttle.toFixed(3)} steering=${
        command.steering.toFixed(3)
      } brake=${command.brake.toFixed(3)} deadman=${command.deadman}`,
    );
    if (command.safeStopReason) {
      console.log(`GAMEPAD_SAFE_STOP: reason=${command.safeStopReason}`);
    }
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

export type ZenohSessionLike = {
  put: (
    keyExpr: string,
    payload: Uint8Array,
    opts?: { attachment?: Uint8Array },
  ) => Promise<unknown>;
  close?: () => Promise<void>;
};

export class ZenohControlPublisher implements ControlPublisher {
  private nextSeq = 1n;
  private readonly gid: Uint8Array;

  constructor(
    private readonly session: ZenohSessionLike,
    private readonly keyExpr: string,
    private readonly frameId = "manual_controller",
    gid?: Uint8Array,
  ) {
    this.gid = gid ?? crypto.getRandomValues(new Uint8Array(16));
    if (this.gid.byteLength !== 16) {
      throw new Error(`client GID must be 16 bytes, got ${this.gid.byteLength}`);
    }
  }

  buildAttachment(): Uint8Array {
    const seq = this.nextSeq++;
    const ts = BigInt(Date.now()) * 1_000_000n;
    const buf = new Uint8Array(33);
    const view = new DataView(buf.buffer);
    view.setBigInt64(0, seq, true);
    view.setBigInt64(8, ts, true);
    buf[16] = 16;
    buf.set(this.gid, 17);
    return buf;
  }

  async publish(command: DriveCommand): Promise<void> {
    await this.session.put(
      this.keyExpr,
      encodeControlCommand(toControlCommand(command, this.frameId)),
      { attachment: this.buildAttachment() },
    );
    if (command.safeStopReason) console.log(`GAMEPAD_SAFE_STOP: reason=${command.safeStopReason}`);
  }

  async close(): Promise<void> {
    await this.session.close?.();
  }
}
