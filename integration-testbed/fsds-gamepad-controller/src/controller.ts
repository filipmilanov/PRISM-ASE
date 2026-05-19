import {
  applyJoystickEvent,
  emptyJoystickState,
  JoystickEvent,
  readJoystickEvents,
} from "./gamepad-linux.ts";
import { ControlPublisher } from "./publish.ts";
import { commandFromState, safeStop } from "./safety.ts";
import { ControllerConfig } from "./types.ts";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function publishSafeStop(
  publisher: ControlPublisher,
  reason: string,
  count = 3,
): Promise<void> {
  for (let i = 0; i < count; i++) {
    await publisher.publish(safeStop(reason));
    if (i + 1 < count) await sleep(20);
  }
}

export async function runController(
  config: ControllerConfig,
  publisher: ControlPublisher,
): Promise<number> {
  const source = config.mockJoystickFile ?? config.device;
  const state = emptyJoystickState();
  const periodMs = Math.max(1, Math.round(1000 / config.controlRateHz));
  const events = readJoystickEvents(source);
  console.log(
    `GAMEPAD_READY: device=${config.device} topic=${config.controlTopic} rate_hz=${config.controlRateHz}`,
  );

  let iterations = 0;
  let inputExhausted = false;
  let pendingEvent: Promise<IteratorResult<JoystickEvent>> | null = null;
  try {
    while (!inputExhausted) {
      if (config.abortSignal?.aborted) {
        await publishSafeStop(publisher, "shutdown");
        return 0;
      }
      pendingEvent ??= events.next();
      const result = await Promise.race([
        pendingEvent,
        sleep(periodMs).then(() => null),
      ]);
      if (result) {
        pendingEvent = null;
        if (result.done) {
          inputExhausted = true;
          break;
        }
        applyJoystickEvent(state, result.value);
      }
      const command = commandFromState(
        state,
        config.mapping,
        Date.now(),
        config.staleTimeoutMs,
      );
      await publisher.publish(command);
      iterations++;
      if (config.maxIterations && iterations >= config.maxIterations) break;
    }
    await publishSafeStop(publisher, "input_exhausted");
    return 0;
  } catch (err) {
    await publishSafeStop(publisher, "controller_error");
    console.error(`GAMEPAD_FAILED: reason=${err instanceof Error ? err.message : String(err)}`);
    return 3;
  } finally {
    await events.return(undefined);
    await publisher.close();
  }
}
