import { describe, it, expect } from 'vitest'
import {
  defaultZenohUrl,
  zenohUrlFromLocation,
  resolveZenohRouterUrl,
  rerunEpochMsFromLocation,
} from '@/zenoh/config'

function loc(overrides: Partial<{ hostname: string; protocol: string; search: string }> = {}) {
  return { hostname: 'localhost', protocol: 'http:', search: '', ...overrides }
}

describe('connection: zenoh router URL resolution', () => {
  describe('defaultZenohUrl', () => {
    it('uses ws:// for http and wss:// for https', () => {
      expect(defaultZenohUrl(loc({ protocol: 'http:' }))).toMatch(/^ws:\/\/localhost:/)
      expect(defaultZenohUrl(loc({ protocol: 'https:' }))).toMatch(/^wss:\/\/localhost:/)
    })

    it('falls back to localhost when the hostname is empty', () => {
      expect(defaultZenohUrl({ hostname: '', protocol: 'http:' })).toMatch(/^ws:\/\/localhost:/)
    })
  })

  describe('zenohUrlFromLocation', () => {
    it('returns the ?zenoh= query value when present', () => {
      const url = zenohUrlFromLocation(loc({ search: '?zenoh=ws://10.0.0.5:10000' }))
      expect(url).toBe('ws://10.0.0.5:10000')
    })

    it('returns null when absent or empty', () => {
      expect(zenohUrlFromLocation(loc({ search: '' }))).toBeNull()
      expect(zenohUrlFromLocation(loc({ search: '?zenoh=' }))).toBeNull()
    })
  })

  describe('resolveZenohRouterUrl precedence', () => {
    it('prefers the URL query param over the env var and the default', () => {
      const url = resolveZenohRouterUrl(loc({ search: '?zenoh=ws://from-query:10000' }), 'ws://from-env:10000')
      expect(url).toBe('ws://from-query:10000')
    })

    it('falls back to the env var when no query param is set', () => {
      expect(resolveZenohRouterUrl(loc(), 'ws://from-env:10000')).toBe('ws://from-env:10000')
    })

    it('falls back to the derived default when neither is set', () => {
      expect(resolveZenohRouterUrl(loc({ hostname: 'tablet.local' }))).toMatch(
        /^ws:\/\/tablet\.local:/,
      )
    })
  })
})

describe('connection: rerunEpochMsFromLocation', () => {
  it('parses a positive integer epoch', () => {
    expect(rerunEpochMsFromLocation(loc({ search: '?rerun_epoch_ms=1700000000000' }))).toBe(
      1700000000000,
    )
  })

  it('truncates a fractional value', () => {
    expect(rerunEpochMsFromLocation(loc({ search: '?rerun_epoch_ms=12.9' }))).toBe(12)
  })

  it('returns null for missing, non-numeric, or non-positive values', () => {
    expect(rerunEpochMsFromLocation(loc({ search: '' }))).toBeNull()
    expect(rerunEpochMsFromLocation(loc({ search: '?rerun_epoch_ms=abc' }))).toBeNull()
    expect(rerunEpochMsFromLocation(loc({ search: '?rerun_epoch_ms=0' }))).toBeNull()
    expect(rerunEpochMsFromLocation(loc({ search: '?rerun_epoch_ms=-5' }))).toBeNull()
  })
})
