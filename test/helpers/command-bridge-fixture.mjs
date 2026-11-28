/**
 * Shared command-bridge deps for `get_selection` tests.
 *
 * Stage 1 (`S1-T2`) adds the dispatcher branch and the later end-to-end matrix
 * drives the same contract, so both suites must build the bridge from one
 * fixture instead of drifting apart. `get_selection` never touches layers,
 * overlays or the source config, so the minimal accessors below are all that
 * `runCommand` reads before reaching the branch:
 *
 *   - `getCesium` / `getViewer` only have to be truthy (the readiness guard);
 *   - `getSources` supplies the empty source config the dispatcher expects;
 *   - `t` is the translator used by the error paths;
 *   - `getSelection` returns the committed selection (or null).
 *
 * `overrides` is spread last so a test can drop or replace any dep, e.g.
 * `{ getSelection: undefined }` to prove a panel without the accessor answers
 * `no_ground_geometry` instead of throwing.
 */
export function makeCommandBridgeDeps({ selection = null, overrides = {} } = {}) {
  const t = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key)
  return {
    getCesium: () => ({}),
    getViewer: () => ({}),
    getSources: () => ({ imagery: [], terrain: [], settings: {} }),
    t,
    getSelection: () => selection,
    ...overrides,
  }
}
