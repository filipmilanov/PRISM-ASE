// Stub for @eclipse-zenoh/zenoh-ts used in unit tests.
// zenoh-ts initialises wasm-bindgen WASM binaries that require a browser
// bundler; unit tests never invoke zenoh network calls so empty stubs are fine.
export class Config {}
export class Session {}
export class ReplyError {}
export class Sample {}
export const Priority: Record<string, number> = {}
export const QueryTarget: Record<string, number> = {}
