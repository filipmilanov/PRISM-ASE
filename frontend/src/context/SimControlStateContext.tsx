import { createContext, useContext, useState, useMemo, type ReactNode } from 'react'

// ---------------------------------------------------------------------------
// Context shape
// ---------------------------------------------------------------------------

export interface SimControlState {
  enableRandomTrack: boolean
  randLength: string
  randWidth: string
  randSeed: string
  setEnableRandomTrack: (v: boolean) => void
  setRandLength: (v: string) => void
  setRandWidth: (v: string) => void
  setRandSeed: (v: string) => void
}

const SimControlStateContext = createContext<SimControlState | null>(null)

// eslint-disable-next-line react-refresh/only-export-components
export function useSimControlState(): SimControlState {
  const ctx = useContext(SimControlStateContext)
  if (!ctx) {
    throw new Error('useSimControlState must be used within a SimControlStateProvider')
  }
  return ctx
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function SimControlStateProvider({ children }: { children: ReactNode }) {
  const [enableRandomTrack, setEnableRandomTrack] = useState(false)
  const [randLength, setRandLength] = useState('200')
  const [randWidth, setRandWidth] = useState('5')
  const [randSeed, setRandSeed] = useState('42')

  const value = useMemo<SimControlState>(
    () => ({
      enableRandomTrack,
      randLength,
      randWidth,
      randSeed,
      setEnableRandomTrack,
      setRandLength,
      setRandWidth,
      setRandSeed,
    }),
    [enableRandomTrack, randLength, randWidth, randSeed],
  )

  return (
    <SimControlStateContext.Provider value={value}>{children}</SimControlStateContext.Provider>
  )
}
