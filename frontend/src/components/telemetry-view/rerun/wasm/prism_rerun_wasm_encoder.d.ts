/* tslint:disable */
/* eslint-disable */

export class RerunWasmEncoder {
    free(): void;
    [Symbol.dispose](): void;
    drain_initial_rrd(): Uint8Array;
    encode_json(command_json: string): Uint8Array;
    encode_json_batch(commands_json: string): Uint8Array;
    constructor(application_id: string, recording_name?: string | null);
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_rerunwasmencoder_free: (a: number, b: number) => void;
    readonly rerunwasmencoder_drain_initial_rrd: (a: number, b: number) => void;
    readonly rerunwasmencoder_encode_json: (a: number, b: number, c: number, d: number) => void;
    readonly rerunwasmencoder_encode_json_batch: (a: number, b: number, c: number, d: number) => void;
    readonly rerunwasmencoder_new: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly __wbindgen_export: (a: number) => void;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export3: (a: number, b: number) => number;
    readonly __wbindgen_export4: (a: number, b: number, c: number, d: number) => number;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
