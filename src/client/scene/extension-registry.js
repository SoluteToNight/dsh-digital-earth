/**
 * extension-registry.js — reactive registry for downstream UI contributions.
 *
 * Downstream plugins contribute overlays and tools sections without receiving the
 * Cordis `ctx`; components read the registry through the hooks at the bottom of
 * this file. A snapshot is rebuilt only when the registry changes and cached by
 * reference: `useSyncExternalStore` compares snapshot identity on every render,
 * so returning a fresh array each call would re-render forever.
 */
import React from 'react'

/** Stable fallback for hosts whose React stub returns `undefined` from the hook. */
const EMPTY = Object.freeze([])

const KINDS = {
  overlays: { duplicate: 'duplicate_overlay', invalid: 'invalid_overlay' },
  toolsSections: { duplicate: 'duplicate_tools_section', invalid: 'invalid_tools_section' },
}

const assertEntry = (kind, entry) => {
  const tag = KINDS[kind].invalid
  if (typeof entry.id !== 'string' || entry.id === '') {
    throw new Error(`[${tag}] id must be a non-empty string`)
  }
  if (typeof entry.component !== 'function') {
    throw new Error(`[${tag}] component must be a function`)
  }
  if (typeof entry.order !== 'number' || !Number.isFinite(entry.order)) {
    throw new Error(`[${tag}] order must be a finite number`)
  }
  // A tools section title is rendered as an `h3` child, so a non-string value
  // would only fail later inside React, detached from the registering plugin.
  // Reject it here instead of coercing with String(), which would silently turn
  // a type error into plausible-looking text. `null`/`undefined` fall back to
  // an empty heading at render time and stay legal.
  if (
    kind === 'toolsSections' &&
    entry.title !== undefined &&
    entry.title !== null &&
    typeof entry.title !== 'string'
  ) {
    throw new Error(`[${tag}] title must be a string`)
  }
}

/** A frozen row; `seq` (non-enumerable) keeps same-order registrations stable. */
const rowOf = (kind, entry, seq) => {
  const row =
    kind === 'overlays'
      ? { id: entry.id, order: entry.order, component: entry.component }
      : { id: entry.id, order: entry.order, title: entry.title, component: entry.component }
  Object.defineProperty(row, 'seq', { value: seq })
  return Object.freeze(row)
}

export function createExtensionRegistry() {
  const maps = { overlays: new Map(), toolsSections: new Map() }
  const listeners = { overlays: new Set(), toolsSections: new Set() }
  const snapshots = { overlays: EMPTY, toolsSections: EMPTY }
  const counters = { overlays: 0, toolsSections: 0 }

  const rebuild = (kind) => {
    snapshots[kind] = Object.freeze(
      [...maps[kind].values()].sort((left, right) => left.order - right.order || left.seq - right.seq),
    )
  }

  const notify = (kind) => {
    for (const listener of [...listeners[kind]]) {
      try {
        listener()
      } catch {
        // One broken subscriber must not keep the others from re-rendering.
      }
    }
  }

  const register = (kind, input) => {
    const value = { ...(input ?? {}) }
    value.order = value.order === undefined ? 0 : value.order
    assertEntry(kind, value)
    if (maps[kind].has(value.id)) throw new Error(`[${KINDS[kind].duplicate}] ${value.id}`)
    const row = rowOf(kind, value, ++counters[kind])
    maps[kind].set(row.id, row)
    rebuild(kind)
    notify(kind)
    let disposed = false
    // Idempotent: a plugin may run the disposer both in a hot reload and in
    // `ctx.effect`'s teardown.
    return () => {
      if (disposed) return
      disposed = true
      if (maps[kind].get(row.id) !== row) return
      maps[kind].delete(row.id)
      rebuild(kind)
      notify(kind)
    }
  }

  const subscribe = (kind, listener) => {
    listeners[kind].add(listener)
    return () => {
      listeners[kind].delete(listener)
    }
  }

  const reset = () => {
    for (const kind of Object.keys(maps)) {
      maps[kind].clear()
      rebuild(kind)
      notify(kind)
    }
  }

  return {
    registerOverlay: (entry) => register('overlays', entry),
    registerToolsSection: (entry) => register('toolsSections', entry),
    getOverlaysSnapshot: () => snapshots.overlays,
    subscribeOverlays: (listener) => subscribe('overlays', listener),
    getToolsSectionsSnapshot: () => snapshots.toolsSections,
    subscribeToolsSections: (listener) => subscribe('toolsSections', listener),
    reset,
  }
}

/** The process-wide registry the client service exposes to downstream plugins. */
export const defaultExtensionRegistry = createExtensionRegistry()

export function useRegisteredOverlays() {
  return (
    React.useSyncExternalStore(
      defaultExtensionRegistry.subscribeOverlays,
      defaultExtensionRegistry.getOverlaysSnapshot,
      defaultExtensionRegistry.getOverlaysSnapshot,
    ) ?? EMPTY
  )
}

export function useRegisteredToolsSections() {
  return (
    React.useSyncExternalStore(
      defaultExtensionRegistry.subscribeToolsSections,
      defaultExtensionRegistry.getToolsSectionsSnapshot,
      defaultExtensionRegistry.getToolsSectionsSnapshot,
    ) ?? EMPTY
  )
}
