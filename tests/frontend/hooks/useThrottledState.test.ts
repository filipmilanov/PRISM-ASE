// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useThrottledState } from '@/hooks/useThrottledState'

// The hook batches state updates onto a timer, so we drive it with fake timers.
describe('useThrottledState', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('returns the initial state synchronously', () => {
    const { result } = renderHook(() => useThrottledState(7))
    expect(result.current[0]).toBe(7)
  })

  it('supports a lazy initialiser', () => {
    const { result } = renderHook(() => useThrottledState(() => 41))
    expect(result.current[0]).toBe(41)
  })

  it('does not apply an update until the throttle interval elapses', () => {
    const { result } = renderHook(() => useThrottledState(0, 100))

    act(() => result.current[1]((prev) => prev + 1))
    // Still the initial value: the flush is pending on the timer.
    expect(result.current[0]).toBe(0)

    act(() => vi.advanceTimersByTime(100))
    expect(result.current[0]).toBe(1)
  })

  it('coalesces a burst into a single flush, keeping only the latest updater', () => {
    const { result } = renderHook(() => useThrottledState(0, 100))

    act(() => {
      result.current[1]((prev) => prev + 1)
      result.current[1]((prev) => prev + 5)
      result.current[1]((prev) => prev + 100) // only this one survives the frame
    })
    expect(result.current[0]).toBe(0)

    act(() => vi.advanceTimersByTime(100))
    // Latest updater wins, applied once: 0 + 100, not 0 + 1 + 5 + 100.
    expect(result.current[0]).toBe(100)
  })

  it('cleans up its pending timer on unmount without throwing', () => {
    const { result, unmount } = renderHook(() => useThrottledState(0, 100))
    act(() => result.current[1]((prev) => prev + 1))
    expect(() => {
      unmount()
      vi.advanceTimersByTime(200)
    }).not.toThrow()
  })
})
