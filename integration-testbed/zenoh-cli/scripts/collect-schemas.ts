// Reads .msg/.srv files from prism_msgs and the vendored ROS dependency tree,
// resolves the transitive dependency closure for each top-level type, and
// emits src/generated/schemas.ts as a Record<string, string> in the
// concatenated definition format expected by @foxglove/rosmsg parse().

import { walk } from "jsr:@std/fs@1/walk";
import { dirname, fromFileUrl, join, resolve } from "jsr:@std/path@1";

const HERE = dirname(fromFileUrl(import.meta.url));
const ROOT = resolve(HERE, "..");
const PRISM_MSGS = resolve(ROOT, "../ros2_ws/src/prism_msgs");
const VENDOR = resolve(ROOT, "vendor");
const OUT_FILE = resolve(ROOT, "src/generated/schemas.ts");

const BUILTIN_TYPES = new Set([
  "bool", "byte", "char",
  "float32", "float64",
  "int8", "uint8", "int16", "uint16", "int32", "uint32", "int64", "uint64",
  "string", "wstring", "time", "duration",
]);

const SEPARATOR = "=".repeat(80);

type MsgFile = { typeName: string; body: string };

async function loadMsgFiles(searchRoots: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const root of searchRoots) {
    try {
      for await (const entry of walk(root, { includeDirs: false, exts: [".msg"] })) {
        const rel = entry.path.slice(root.length + 1);
        const parts = rel.split(/[\\/]/);
        const msgIdx = parts.indexOf("msg");
        if (msgIdx === -1 || msgIdx === 0) continue;
        const pkg = parts[msgIdx - 1];
        const typeName = parts[parts.length - 1].replace(/\.msg$/, "");
        const fqn = `${pkg}/${typeName}`;
        const text = await Deno.readTextFile(entry.path);
        found.set(fqn, text);
      }
    } catch (err) {
      if (err instanceof Deno.errors.NotFound) continue;
      throw err;
    }
  }
  return found;
}

function stripFieldType(token: string): string {
  return token.replace(/\[.*\]$/, "");
}

function isConstantLine(line: string): boolean {
  const noComment = line.split("#")[0].trim();
  if (!noComment) return false;
  const tokens = noComment.split(/\s+/);
  if (tokens.length < 2) return false;
  return tokens[1].includes("=");
}

function* dependencyTokens(body: string): Generator<string> {
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    if (!line) continue;
    if (isConstantLine(raw)) continue;
    const tokens = line.split(/\s+/);
    if (tokens.length < 2) continue;
    const t = stripFieldType(tokens[0]);
    if (BUILTIN_TYPES.has(t)) continue;
    yield t;
  }
}

function resolveType(token: string, currentPkg: string): string {
  if (token.includes("/")) return token;
  return `${currentPkg}/${token}`;
}

function packageOf(typeName: string): string {
  return typeName.split("/")[0];
}

function buildClosure(
  rootBody: string,
  rootPkg: string,
  defs: Map<string, string>,
): MsgFile[] {
  const order: string[] = [];
  const seen = new Set<string>();

  function visit(body: string, pkg: string): void {
    for (const raw of dependencyTokens(body)) {
      const fqn = resolveType(raw, pkg);
      if (seen.has(fqn)) continue;
      const dep = defs.get(fqn);
      if (!dep) {
        throw new Error(`unresolved dependency: ${fqn}`);
      }
      seen.add(fqn);
      visit(dep, packageOf(fqn));
      order.push(fqn);
    }
  }

  visit(rootBody, rootPkg);
  return order.map((typeName) => ({ typeName, body: defs.get(typeName)! }));
}

function concatDefinition(rootBody: string, deps: MsgFile[]): string {
  let out = rootBody.trimEnd() + "\n";
  for (const dep of deps) {
    out += SEPARATOR + "\n";
    out += `MSG: ${dep.typeName}\n`;
    out += dep.body.trimEnd() + "\n";
  }
  return out;
}

async function loadPrismMsgs(): Promise<MsgFile[]> {
  const out: MsgFile[] = [];
  for await (const entry of walk(join(PRISM_MSGS, "msg"), { exts: [".msg"], includeDirs: false })) {
    const typeName = `prism_msgs/${entry.name.replace(/\.msg$/, "")}`;
    out.push({ typeName, body: await Deno.readTextFile(entry.path) });
  }
  return out;
}

async function loadPrismSrvs(): Promise<{ srvName: string; reqBody: string; respBody: string }[]> {
  const out: { srvName: string; reqBody: string; respBody: string }[] = [];
  for await (const entry of walk(join(PRISM_MSGS, "srv"), { exts: [".srv"], includeDirs: false })) {
    const text = await Deno.readTextFile(entry.path);
    const halves = text.split(/^---\s*$/m);
    if (halves.length !== 2) {
      throw new Error(`expected one '---' separator in ${entry.path}`);
    }
    out.push({
      srvName: `prism_msgs/${entry.name.replace(/\.srv$/, "")}`,
      reqBody: halves[0],
      respBody: halves[1],
    });
  }
  return out;
}

async function main(): Promise<void> {
  const defs = await loadMsgFiles([VENDOR, join(PRISM_MSGS, "..")]);
  const prismMsgs = await loadPrismMsgs();
  for (const m of prismMsgs) {
    defs.set(m.typeName, m.body);
  }

  const schemas: Record<string, string> = {};

  for (const [typeName, body] of defs) {
    const deps = buildClosure(body, packageOf(typeName), defs);
    schemas[typeName] = concatDefinition(body, deps);
  }

  const prismSrvs = await loadPrismSrvs();
  for (const s of prismSrvs) {
    const reqDeps = buildClosure(s.reqBody, packageOf(s.srvName), defs);
    const respDeps = buildClosure(s.respBody, packageOf(s.srvName), defs);
    schemas[`${s.srvName}_Request`] = concatDefinition(s.reqBody, reqDeps);
    schemas[`${s.srvName}_Response`] = concatDefinition(s.respBody, respDeps);
  }

  await Deno.mkdir(dirname(OUT_FILE), { recursive: true });
  const lines: string[] = [
    "// Auto-generated by scripts/collect-schemas.ts. Do not edit.",
    "export const SCHEMAS: Record<string, string> = {",
  ];
  for (const key of Object.keys(schemas).sort()) {
    lines.push(`  ${JSON.stringify(key)}: ${JSON.stringify(schemas[key])},`);
  }
  lines.push("};");
  await Deno.writeTextFile(OUT_FILE, lines.join("\n") + "\n");

  console.error(`wrote ${Object.keys(schemas).length} schemas to ${OUT_FILE}`);
}

if (import.meta.main) {
  await main();
}
