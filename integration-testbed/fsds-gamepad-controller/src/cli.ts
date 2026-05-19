import { Command } from "commander";

import { buildConfig, ConfigError } from "./config.ts";
import { runController } from "./controller.ts";
import { loadContract, loadTopicContract } from "./fsds-contract.ts";
import { DryRunPublisher, ZenohControlPublisher } from "./publish.ts";
import { probeJoystick } from "./gamepad-linux.ts";
import { openSession, probeZenoh } from "./zenoh.ts";

async function makePublisher(config: Awaited<ReturnType<typeof buildConfig>>) {
  if (config.dryRun) return new DryRunPublisher();
  const contract = await loadContract();
  if (contract.rosDomainId !== config.rosDomainId) {
    throw new ConfigError(
      `contract ROS domain ${contract.rosDomainId} does not match configured ${config.rosDomainId}`,
    );
  }
  const topic = await loadTopicContract(config.controlTopic);
  return new ZenohControlPublisher(
    await openSession(config.zenohRouterUrl),
    topic.zenohKeyExpr,
    config.frameId,
  );
}

function die(err: unknown): never {
  if (err instanceof ConfigError) {
    console.error(`GAMEPAD_FAILED: reason=${err.message}`);
    Deno.exit(err.exitCode);
  }
  console.error(`GAMEPAD_FAILED: reason=${err instanceof Error ? err.message : String(err)}`);
  Deno.exit(3);
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name("fsds-gamepad-controller")
    .description("Pure TypeScript FSDS manual gamepad controller over zenoh-ts")
    .version("0.1.0")
    .option("--device <path>", "Linux joystick device", undefined)
    .option("--zenoh-router-url <url>", "zenoh-plugin-remote-api WebSocket URL")
    .option("--ros-domain-id <id>", "ROS domain id")
    .option("--control-topic <topic>", "ROS control topic")
    .option("--control-rate-hz <hz>", "control publish rate")
    .option("--mapping <path>", "mapping JSON path")
    .option("--dry-run", "decode and log commands without publishing")
    .option("--mock-joystick-file <path>", "replay joystick events from a fixture file")
    .option("--max-iterations <n>", "exit after N publish iterations")
    .option("--stale-timeout-ms <ms>", "joystick stale timeout")
    .option("--frame-id <frame>", "ROS Header frame_id")
    .action(async (opts) => {
      try {
        const config = await buildConfig(opts);
        const abort = new AbortController();
        const onSignal = () => abort.abort();
        Deno.addSignalListener("SIGINT", onSignal);
        Deno.addSignalListener("SIGTERM", onSignal);
        config.abortSignal = abort.signal;
        const publisher = await makePublisher(config);
        const code = await runController(config, publisher);
        Deno.removeSignalListener("SIGINT", onSignal);
        Deno.removeSignalListener("SIGTERM", onSignal);
        Deno.exit(code);
      } catch (err) {
        die(err);
      }
    });

  program.command("probe-gamepad")
    .option("--device <path>", "Linux joystick device", undefined)
    .action(async (opts) => {
      try {
        const device = opts.device ?? Deno.env.get("JOYSTICK_DEVICE") ?? "/dev/input/js0";
        const result = await probeJoystick(device);
        console.log(
          `GAMEPAD_PROBE_READY: device=${device} axes=${result.axes} buttons=${result.buttons}`,
        );
      } catch (err) {
        die(err);
      }
    });

  program.command("probe-zenoh")
    .option("--zenoh-router-url <url>", "zenoh-plugin-remote-api WebSocket URL")
    .action(async (opts) => {
      try {
        const url = opts.zenohRouterUrl ?? Deno.env.get("ZENOH_ROUTER_URL") ??
          "ws://127.0.0.1:10000";
        await probeZenoh(url);
        console.log(`ZENOH_READY: ${url}`);
      } catch (err) {
        die(err);
      }
    });

  return program;
}

if (import.meta.main) {
  await buildProgram().parseAsync(Deno.args, { from: "user" });
}
