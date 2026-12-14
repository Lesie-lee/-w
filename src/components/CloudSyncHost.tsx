/**
 * Renderless background coordinator for the anonymous cloud data substrate.
 * Mounted once at app root. Syncs silently: on start, on a light interval, when
 * the tab becomes visible again, and when the browser regains connectivity.
 * Emits a `xiaow:sync-status` CustomEvent so optional UI can reflect state
 * without this component rendering anything or touching layout.
 */

import { useEffect } from 'react'
import { loadOrCreateDeviceUid } from '../lib/deviceIdentity'
import { hasPending, syncOnce, type SyncResult } from '../lib/cloudSync'

const SYNC_INTERVAL_MS = 20000

export interface SyncStatusDetail {
  ok: boolean
  offline: boolean
  pending: boolean
  at: number
}

function emitStatus(result: SyncResult): void {
  try {
    const detail: SyncStatusDetail = {
      ok: result.ok,
      offline: result.offline,
      pending: hasPending(),
      at: Date.now(),
    }
    window.dispatchEvent(new CustomEvent<SyncStatusDetail>('xiaow:sync-status', { detail }))
  } catch {
    // Silent: status is an optional enhancement only.
  }
}

export function CloudSyncHost() {
  useEffect(() => {
    const deviceUid = loadOrCreateDeviceUid()
    let disposed = false

    const run = async () => {
      if (disposed) return
      const result = await syncOnce({ deviceUid })
      if (!disposed) emitStatus(result)
    }

    // Initial silent sync (deferred off the first paint).
    const kickTimer = window.setTimeout(() => { void run() }, 1500)
    const interval = window.setInterval(() => { void run() }, SYNC_INTERVAL_MS)

    const onOnline = () => { void run() }
    const onVisible = () => { if (document.visibilityState === 'visible') void run() }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      disposed = true
      window.clearTimeout(kickTimer)
      window.clearInterval(interval)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return null
}
