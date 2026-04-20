import { Command } from "commander";

import { loadContract, ProtocolContract } from "./contract.ts";
import { getReader, getWriter } from "./cdr.ts";
import { ServiceDiscovery } from "./service-discovery.ts";
import {
  callService,
  openSession,
  ServiceCallError,
  subscribe,
  ZenohQueryTransport,
} from "./zenoh-client.ts";
import {
  CliError,
  coerceValue,
  jsonReplacer,
  jsonValueOf,
  normalizeTopic,
  Pv,
  reasonCodeOf,
  schemaNameForTopic,
  typeNameOf,
  zenohKeyExprForTopic,
} from "./cli-helpers.ts";

function requireEnv(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new CliError(2, `missing required env var: ${name}`);
  return v;
}

export function authTokenForRequest(): string {
  const raw = Deno.env.get("PRISM_API_KEY");
  return raw && raw.length > 0 ? raw : "None";
}

async function withSession<T>(
  fn: (transport: ZenohQueryTransport, discovery: ServiceDiscovery) => Promise<T>,
): Promise<T> {
  const url = requireEnv("ZENOH_ROUTER_URL");
  const session = await openSession(url);
  try {
    const transport = new ZenohQueryTransport(session);
    const discovery = new ServiceDiscovery(
      session,
      parseInt(Deno.env.get("ROS_DOMAIN_ID") ?? "42", 10),
    );
    return await fn(transport, discovery);
  } finally {
    await session.close();
  }
}

async function cmdSubscribe(opts: { topic: string; count?: string }): Promise<void> {
  const contract = await loadContract();
  const topic = normalizeTopic(opts.topic);
  const schemaName = schemaNameForTopic(contract, topic);
  if (!schemaName) {
    throw new CliError(
      2,
      `unknown topic '${topic}'; known: ${Object.values(contract.topics).join(", ")}`,
    );
  }
  const keyExpr = zenohKeyExprForTopic(contract, topic);
  if (!keyExpr) {
    throw new CliError(2, `protocol contract missing Zenoh key expression for '${topic}'`);
  }
  const limit = opts.count ? parseInt(opts.count, 10) : Number.POSITIVE_INFINITY;
  if (opts.count && (!Number.isFinite(limit) || limit < 1)) {
    throw new CliError(2, `--count must be a positive integer, got ${opts.count}`);
  }

  const url = requireEnv("ZENOH_ROUTER_URL");
  const session = await openSession(url);
  const reader = getReader(schemaName);

  let received = 0;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((r) => {
    resolveDone = r;
  });

  const onSigint = () => {
    if (received >= 1) resolveDone();
    else Deno.exit(0);
  };
  Deno.addSignalListener("SIGINT", onSigint);

  let sub;
  try {
    sub = await subscribe(session, keyExpr, reader, (msg) => {
      if (received >= limit) return;
      received++;
      console.log(JSON.stringify(msg, jsonReplacer));
      if (received >= limit) resolveDone();
    });
    await done;
  } finally {
    Deno.removeSignalListener("SIGINT", onSigint);
    if (sub) await sub.undeclare();
    await session.close();
  }
}

async function describeOne(
  transport: ZenohQueryTransport,
  discovery: ServiceDiscovery,
  contract: ProtocolContract,
  apiKey: string,
  name: string,
): Promise<{ type: number; read_only: boolean } | { error: string }> {
  type Resp = {
    descriptors: { type: number; read_only: boolean }[];
    errors: string[];
  };
  const describeService = await discovery.resolve(contract.services.describe_parameters);
  const resp = await callService<unknown, Resp>(
    transport,
    describeService.keyExpr,
    getWriter("prism_msgs/DescribeParameters_Request"),
    getReader("prism_msgs/DescribeParameters_Response"),
    { auth_token: apiKey, names: [name] },
  );
  if (resp.errors[0]) return { error: resp.errors[0] };
  const d = resp.descriptors[0];
  if (!d) return { error: "empty descriptor response" };
  return { type: d.type, read_only: d.read_only };
}

async function cmdSetParam(name: string, value: string): Promise<number> {
  const contract = await loadContract();
  const apiKey = authTokenForRequest();

  return await withSession(async (transport, discovery) => {
    const desc = await describeOne(transport, discovery, contract, apiKey, name);
    if ("error" in desc) {
      console.log(JSON.stringify({
        ok: false,
        op: "set-param",
        name,
        reason_code: reasonCodeOf(desc.error),
        reason: desc.error,
      }));
      return 1;
    }
    if (desc.read_only) {
      console.log(JSON.stringify({
        ok: false,
        op: "set-param",
        name,
        reason_code: "read_only",
        reason: "read_only",
      }));
      return 1;
    }

    const pv = coerceValue(desc.type, value);
    const setService = await discovery.resolve(contract.services.set_parameters);

    type Resp = { results: { successful: boolean; reason: string }[] };
    const resp = await callService<unknown, Resp>(
      transport,
      setService.keyExpr,
      getWriter("prism_msgs/SetParameters_Request"),
      getReader("prism_msgs/SetParameters_Response"),
      { auth_token: apiKey, parameters: [{ name, value: pv }] },
    );
    const r = resp.results[0];
    if (!r) {
      console.log(JSON.stringify({
        ok: false,
        op: "set-param",
        name,
        reason_code: "rejected",
        reason: "empty results response",
      }));
      return 1;
    }
    if (r.successful) {
      console.log(JSON.stringify({ ok: true, op: "set-param", name, value: jsonValueOf(pv) }));
      return 0;
    }
    console.log(JSON.stringify({
      ok: false,
      op: "set-param",
      name,
      reason_code: reasonCodeOf(r.reason),
      reason: r.reason,
    }));
    return 1;
  });
}

async function cmdGetParam(name: string): Promise<number> {
  const contract = await loadContract();
  const apiKey = authTokenForRequest();

  return await withSession(async (transport, discovery) => {
    const getService = await discovery.resolve(contract.services.get_parameters);
    type Resp = { parameters: { value: Pv }[]; errors: string[] };
    const resp = await callService<unknown, Resp>(
      transport,
      getService.keyExpr,
      getWriter("prism_msgs/GetParameters_Request"),
      getReader("prism_msgs/GetParameters_Response"),
      { auth_token: apiKey, names: [name] },
    );
    if (resp.errors[0]) {
      console.log(JSON.stringify({
        ok: false,
        op: "get-param",
        name,
        reason_code: reasonCodeOf(resp.errors[0]),
        reason: resp.errors[0],
      }));
      return 1;
    }
    const p = resp.parameters[0];
    if (!p) {
      console.log(JSON.stringify({
        ok: false,
        op: "get-param",
        name,
        reason_code: "rejected",
        reason: "empty parameters response",
      }));
      return 1;
    }
    const pv = p.value;
    console.log(JSON.stringify({
      ok: true,
      op: "get-param",
      name,
      value: jsonValueOf(pv),
      type: typeNameOf(pv),
    }));
    return 0;
  });
}

function dieFromError(err: unknown): never {
  if (err instanceof CliError) {
    console.error(err.message);
    Deno.exit(err.exitCode);
  }
  if (err instanceof ServiceCallError) {
    console.error(err.message);
    Deno.exit(3);
  }
  console.error(`transport error: ${err instanceof Error ? err.message : String(err)}`);
  Deno.exit(3);
}

export function buildProgram(): Command {
  const program = new Command();
  program.name("zenoh-cli").description("PRISM zenoh-ts harness CLI").version("0.1.0");

  program.command("subscribe")
    .requiredOption("--topic <topic>", "ROS topic, e.g. /cones")
    .option("--count <n>", "exit after N messages")
    .action(async (opts) => {
      try {
        await cmdSubscribe(opts);
        Deno.exit(0);
      } catch (err) {
        dieFromError(err);
      }
    });

  program.command("set-param")
    .argument("<name>")
    .argument("<value>")
    .action(async (name, value) => {
      try {
        Deno.exit(await cmdSetParam(name, value));
      } catch (err) {
        dieFromError(err);
      }
    });

  program.command("get-param")
    .argument("<name>")
    .action(async (name) => {
      try {
        Deno.exit(await cmdGetParam(name));
      } catch (err) {
        dieFromError(err);
      }
    });

  return program;
}

if (import.meta.main) {
  const program = buildProgram();
  await program.parseAsync(Deno.args, { from: "user" });
}
