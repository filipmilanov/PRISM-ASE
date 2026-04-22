import type { ProtocolContract } from "../../zenoh-cli/src/contract.ts";
import { AdapterClient, type VelocityControlState } from "./adapter-client.ts";
import type { App } from "./app.ts";
import type { LiveStream } from "./live-stream.ts";

type ApplyResult = {
  ok: boolean;
  message: string;
};

export class VelocityControl {
  private readonly adapterClient: AdapterClient;
  private currentValue: number | null = null;
  private minValue: number | null = null;
  private maxValue: number | null = null;

  constructor(
    private readonly app: App,
    private readonly stream: LiveStream,
    contract: ProtocolContract,
  ) {
    this.adapterClient = new AdapterClient(() => this.stream.getSession(), contract);
    this.app.bindVelocityControls({
      onRefresh: () => this.refresh(),
      onApply: (nextValue) => this.apply(nextValue),
    });
  }

  async refresh(): Promise<void> {
    await this.run("Loading adapter velocity parameter...", async () => {
      const state = await this.adapterClient.readVelocityControl(this.app.getAuthToken());
      this.applyState(state);
      this.app.setVelocityControlValue(state.currentValue);
      this.app.setVelocityControlMessage(
        formatRangeMessage(state.currentValue, state.minValue, state.maxValue),
        "info",
      );
      return { ok: true, message: "" };
    });
  }

  async apply(nextValueText: string): Promise<void> {
    const nextValue = Number(nextValueText);
    if (!Number.isFinite(nextValue)) {
      this.app.setVelocityControlMessage("Enter a numeric velocity in m/s.", "error");
      return;
    }
    if (this.minValue !== null && nextValue < this.minValue) {
      this.app.setVelocityControlMessage(`Value must be at least ${this.minValue.toFixed(1)} m/s.`, "error");
      return;
    }
    if (this.maxValue !== null && nextValue > this.maxValue) {
      this.app.setVelocityControlMessage(`Value must be at most ${this.maxValue.toFixed(1)} m/s.`, "error");
      return;
    }

    await this.run(`Applying velocity_desired=${nextValue.toFixed(1)} m/s...`, async () => {
      const result = await this.adapterClient.setVelocity(this.app.getAuthToken(), nextValue);
      if (!result.successful) {
        return { ok: false, message: result.reason || "set_parameters rejected the update." };
      }
      const state = await this.adapterClient.readVelocityControl(this.app.getAuthToken());
      this.applyState(state);
      this.app.setVelocityControlValue(state.currentValue);
      return {
        ok: true,
        message: `Applied velocity_desired=${nextValue.toFixed(1)} m/s. Live speed should follow on /carstate.`,
      };
    });
  }

  private applyState(state: VelocityControlState): void {
    this.currentValue = state.currentValue;
    this.minValue = state.minValue;
    this.maxValue = state.maxValue;
    this.app.setVelocityControlRange(state.minValue, state.maxValue);
    this.app.setVelocityCurrentValue(state.currentValue);
  }

  private async run(busyMessage: string, operation: () => Promise<ApplyResult>): Promise<void> {
    this.app.setVelocityControlBusy(true);
    this.app.setVelocityControlMessage(busyMessage, "info");
    try {
      const result = await operation();
      this.app.setVelocityControlMessage(result.message, result.ok ? "success" : "error");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.app.setVelocityControlMessage(message, "error");
    } finally {
      this.app.setVelocityControlBusy(false);
    }
  }
}

function formatRangeMessage(currentValue: number | null, minValue: number | null, maxValue: number | null): string {
  const current = currentValue === null ? "not set" : `${currentValue.toFixed(1)} m/s`;
  if (minValue === null || maxValue === null) {
    return `Current velocity_desired: ${current}`;
  }
  return `Current velocity_desired: ${current}. Allowed range: ${minValue.toFixed(1)}-${maxValue.toFixed(1)} m/s.`;
}
