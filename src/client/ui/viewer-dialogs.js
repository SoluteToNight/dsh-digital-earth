/**
 * ui/viewer-dialogs.js — modal dialogs rendered by ViewerSurface (scan results,
 * layer health report, settings/sources, and path-access authorization).
 *
 * Extracted to keep ViewerSurface within its line budget while keeping dialog
 * implementations inside ui/dialogs.js.
 */
import React from 'react'

import { HealthDialog, PathAccessDialog, ScanDialog, SourcesDialog } from './dialogs.js'

const h = React.createElement

export function ViewerDialogs({
  t,
  scan,
  onCloseScan,
  onSelectScanItem,
  health,
  onCloseHealth,
  notify,
  settingsOpen,
  sources,
  defaults,
  environmentDark,
  themeMode,
  meta,
  bridgeOn,
  bridgeReload,
  onPickLocalTiles,
  onSaveSources,
  onCloseSettings,
  askConfirm,
  accessRequest,
  accessBusy,
  onAllowAccess,
  onDenyAccess,
}) {
  return h(
    React.Fragment,
    null,
    scan
      ? h(ScanDialog, {
          key: 'scan',
          scan,
          t,
          onClose: onCloseScan,
          onSelect: onSelectScanItem,
        })
      : null,
    health
      ? h(HealthDialog, {
          key: 'health',
          state: health,
          messages: t,
          onClose: onCloseHealth,
          onCopy: async () => {
            const path = health.reportPath ?? health.report?.reportPath
            if (!path) return
            try {
              await navigator.clipboard.writeText(path)
              notify(t('health.copied'))
            } catch {
              notify(t('health.copyFailed'))
            }
          },
        })
      : null,
    settingsOpen && sources && defaults
      ? h(SourcesDialog, {
          key: 'settings',
          config: sources,
          defaults,
          environmentDark,
          themeMode,
          messages: t,
          meta,
          bridgeOn,
          bridgeReload,
          onPickLocal: onPickLocalTiles,
          onSave: onSaveSources,
          onClose: onCloseSettings,
          askConfirm,
          notify,
        })
      : null,
    accessRequest
      ? h(PathAccessDialog, {
          key: 'access',
          request: accessRequest,
          busy: accessBusy,
          t,
          onAllow: onAllowAccess,
          onDeny: onDenyAccess,
        })
      : null,
  )
}
