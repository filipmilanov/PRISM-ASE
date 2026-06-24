// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AgeLabel } from '@/components/parameter-editor/AgeLabel'

// AgeLabel renders a relative-time string from an absolute epoch-seconds value.
// We pin "now" so the rendered bucket (seconds / minutes / hours / never) is
// deterministic.
const NOW_MS = 1_700_000_000_000
const NOW_SEC = NOW_MS / 1000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_MS)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('parameter-editor AgeLabel', () => {
  it('renders the "never" string when no timestamp is set', () => {
    render(<AgeLabel updatedAt={null} />)
    expect(screen.getByText(/never|—|no/i)).toBeInTheDocument()
  })

  it('renders seconds for a very recent update', () => {
    render(<AgeLabel updatedAt={NOW_SEC - 5} />)
    expect(screen.getByText('5s ago')).toBeInTheDocument()
  })

  it('renders minutes once the age crosses one minute', () => {
    render(<AgeLabel updatedAt={NOW_SEC - 120} />)
    expect(screen.getByText('2m ago')).toBeInTheDocument()
  })

  it('renders hours once the age crosses one hour', () => {
    render(<AgeLabel updatedAt={NOW_SEC - 7200} />)
    expect(screen.getByText('2.0h ago')).toBeInTheDocument()
  })

  it('clamps a future timestamp to zero rather than showing negative age', () => {
    render(<AgeLabel updatedAt={NOW_SEC + 30} />)
    expect(screen.getByText('0s ago')).toBeInTheDocument()
  })
})
