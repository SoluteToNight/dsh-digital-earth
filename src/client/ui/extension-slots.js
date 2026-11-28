/**
 * ui/extension-slots.js — presentational hosts for downstream UI contributions.
 *
 * Downstream plugins register components into the client registry; these hosts
 * read it through the registry hooks and render the result. They are pure
 * presentation: the Cordis context never reaches a downstream component, which
 * only receives the fixed `{ surfaceId, sessionId, docked, t }` contract.
 */
import React from 'react'

import { useRegisteredOverlays, useRegisteredToolsSections } from '../scene/extension-registry.js'

const h = React.createElement

/** Registered overlay components above the canvas; `null` when nothing is registered. */
export function renderOverlayRows(rows, props) {
  if (!Array.isArray(rows) || rows.length === 0) return null
  return h(
    'div',
    { className: 'mv-ext-overlay' },
    ...rows.map((row) => h(row.component, { key: row.id, ...props })),
  )
}

/** Registered tools sections at the bottom of the tools card; `null` when empty. */
export function renderToolsSections(rows, props) {
  if (!Array.isArray(rows) || rows.length === 0) return null
  return h(
    React.Fragment,
    null,
    ...rows.map((row) =>
      h(
        'section',
        { key: row.id, className: 'mv-tool-group mv-ext-tool-group' },
        h('h3', { className: 'mv-group-title' }, row.title ?? ''),
        h('div', { className: 'mv-tool-group-body' }, h(row.component, { ...props })),
      ),
    ),
  )
}

/** Overlay host mounted once per ViewerSurface, layered above the Cesium canvas. */
export function CanvasOverlayHost({ surfaceId = null, sessionId = null, docked = false, t }) {
  return renderOverlayRows(useRegisteredOverlays(), { surfaceId, sessionId, docked, t })
}

/** Tools extension host appended to the tools card's list. */
export function ToolsExtensionHost({ surfaceId = null, sessionId = null, docked = false, t }) {
  return renderToolsSections(useRegisteredToolsSections(), { surfaceId, sessionId, docked, t })
}
