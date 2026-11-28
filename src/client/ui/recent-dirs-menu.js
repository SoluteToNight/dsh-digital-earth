/** ui/recent-dirs-menu.js — the Data menu's "Recently opened" section (Host-remembered
 *  `/scan` folders). Fetched when the menu opens; a click re-runs `/scan` so the folder
 *  stays whitelisted. Extracted from viewer/ViewerSurface.js. */
import React from 'react'
import { folderName } from '../preferences.js'
import { message } from '../format.js'
import { MenuItem } from './menu-item.js'

const h = React.createElement

/** Up to `limit` `{ dir, name }` rows from a `/directories` payload. */
export function normalizeRecentDirectories(data, limit = 5) {
  const list = Array.isArray(data?.directories) ? data.directories : []
  const entries = []
  for (const entry of list) {
    const dir = typeof entry === 'string' ? entry : entry?.path
    if (typeof dir !== 'string' || dir === '') continue
    const named = typeof entry?.name === 'string' && entry.name !== ''
    entries.push({ dir, name: named ? entry.name : folderName(dir) })
    if (entries.length >= limit) break
  }
  return entries
}

/** Fetch the remembered folders; an older Host without the URL yields none. */
export async function loadRecentDirectories(meta, fetchFn = fetch) {
  if (typeof meta?.directoriesUrl !== 'string' || meta.directoriesUrl === '') return []
  const response = await fetchFn(meta.directoriesUrl, { credentials: 'same-origin' })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return normalizeRecentDirectories(await response.json())
}

/** Re-open a remembered folder exactly like the picker: `/scan` re-whitelists it. */
export async function scanRecentDirectory(meta, dir, fetchFn = fetch) {
  const url = `${meta.scanUrl}?token=${encodeURIComponent(meta.token)}&dir=${encodeURIComponent(dir)}`
  const response = await fetchFn(url, { credentials: 'same-origin', headers: { 'x-dsh-panel': '1' } })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}

/** Menu rows for the remembered folders; an empty list renders nothing. */
export function RecentDirsMenuItems({ t, entries, onOpen }) {
  if (!Array.isArray(entries) || entries.length === 0) return null
  return h(
    React.Fragment,
    null,
    h('span', { className: 'mv-menu-label' }, t('menu.recentDirs')),
    ...entries.map((entry) => h(MenuItem, { key: entry.dir, title: entry.dir, onClick: () => onOpen(entry.dir) }, h('span', { className: 'ellipsis' }, entry.name))),
  )
}

/** State and handlers for the recent-folder list (Host state, fetched on open). */
export function useRecentDirectories({ openMenu, directoriesUrl, metaRef, t, showToast, setOpenMenu, setBusy, setScan }) {
  const [recentDirs, setRecentDirs] = React.useState([])

  async function refreshRecentDirs() {
    const url = metaRef.current?.directoriesUrl
    if (typeof url !== 'string' || url === '') return
    try {
      setRecentDirs(await loadRecentDirectories(metaRef.current))
    } catch (error) {
      // A stale endpoint must not break the data menu; surface it like a scan error.
      setRecentDirs([])
      showToast(t('toast.scanFailed', { message: message(error) }))
    }
  }

  async function openRecentDirectory(dir) {
    setOpenMenu(null)
    setBusy(t('toast.busyDirectory'))
    try {
      const data = await scanRecentDirectory(metaRef.current, dir)
      refreshRecentDirs()
      if (!data.items?.length) return showToast(t('toast.scanEmpty'))
      setScan({ dir, items: data.items })
    } catch (error) {
      showToast(t('toast.scanFailed', { message: message(error) }))
    } finally {
      setBusy('')
    }
  }

  React.useEffect(() => {
    if (openMenu === 'data') refreshRecentDirs()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMenu, directoriesUrl])

  return { recentDirs, refreshRecentDirs, openRecentDirectory }
}
