const ROOT_DIR = new URL("../", import.meta.url);
const DIST_DIR = new URL("../dist/", import.meta.url);

await Deno.remove(DIST_DIR, { recursive: true }).catch((error) => {
  if (!(error instanceof Deno.errors.NotFound)) {
    throw error;
  }
});
await Deno.mkdir(new URL("contracts/", DIST_DIR), { recursive: true });

await bundleBrowserScript("src/main.ts", "app.js");

await Deno.copyFile(new URL("index.html", ROOT_DIR), new URL("index.html", DIST_DIR));
await Deno.copyFile(new URL("src/styles.css", ROOT_DIR), new URL("styles.css", DIST_DIR));
await Deno.copyFile(
  new URL("../contracts/protocol.json", ROOT_DIR),
  new URL("contracts/protocol.json", DIST_DIR),
);

async function bundleBrowserScript(entrypoint: string, outputName: string): Promise<void> {
  const bundle = new Deno.Command("deno", {
    args: [
      "bundle",
      "--platform",
      "browser",
      "--output",
      fromFileUrl(new URL(outputName, DIST_DIR)),
      fromFileUrl(new URL(entrypoint, ROOT_DIR)),
    ],
    cwd: fromFileUrl(ROOT_DIR),
    stdout: "inherit",
    stderr: "inherit",
  }).outputSync();

  if (!bundle.success) {
    Deno.exit(bundle.code);
  }

  const appJsUrl = new URL(outputName, DIST_DIR);
  const appJs = await Deno.readTextFile(appJsUrl);
  const patchedJs = patchZenohKeyexprWasm(appJs);
  if (patchedJs !== appJs) {
    await Deno.writeTextFile(appJsUrl, patchedJs);
  }
}

function fromFileUrl(url: URL): string {
  return decodeURIComponent(url.pathname);
}

function patchZenohKeyexprWasm(bundleSource: string): string {
  const brokenInit =
    "__wbg_set_wasm(zenoh_keyexpr_wrapper_bg_exports);\n" +
    'if (typeof zenoh_keyexpr_wrapper_bg_exports.__wbindgen_start === "function") {\n' +
    "  zenoh_keyexpr_wrapper_bg_exports.__wbindgen_start();\n" +
    "}";
  const legacyBrokenInit = "__wbg_set_wasm(zenoh_keyexpr_wrapper_bg_exports);\n(void 0)();";
  const fixedInit = [
    'const zenoh_keyexpr_wrapper_bg_instance = await WebAssembly.instantiate(',
    '  zenoh_keyexpr_wrapper_bg_default,',
    '  {',
    '    "./zenoh_keyexpr_wrapper_bg.js": {',
    "      __wbindgen_init_externref_table() {",
    "        const table = wasm.__wbindgen_export_0;",
    "        const offset = table.grow(4);",
    "        table.set(0, undefined);",
    "        table.set(offset + 0, undefined);",
    "        table.set(offset + 1, null);",
    "        table.set(offset + 2, true);",
    "        table.set(offset + 3, false);",
    "      },",
    "      __wbindgen_string_new(arg0, arg1) {",
    "        return getStringFromWasm0(arg0, arg1);",
    "      },",
    "      __wbindgen_throw(arg0, arg1) {",
    "        throw new Error(getStringFromWasm0(arg0, arg1));",
    "      }",
    "    }",
    "  }",
    ");",
    "__wbg_set_wasm(zenoh_keyexpr_wrapper_bg_instance.instance.exports);",
    "if (typeof wasm.__wbindgen_start === \"function\") {",
    "  wasm.__wbindgen_start();",
    "}",
  ].join("\n");

  if (bundleSource.includes(brokenInit)) {
    return bundleSource.replace(brokenInit, fixedInit);
  }
  if (bundleSource.includes(legacyBrokenInit)) {
    return bundleSource.replace(legacyBrokenInit, fixedInit);
  }
  return bundleSource;
}
