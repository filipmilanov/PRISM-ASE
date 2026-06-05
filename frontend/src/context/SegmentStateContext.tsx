import {
  createContext,
  useContext,
  useState,
  useRef,
  useMemo,
  useCallback,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from 'react'
import type { SegmentOverrides } from '../components/three-d-visualization/SegmentParamPanel'
import {
  createInitialBoundaries,
  type SplitBoundary,
} from '../components/three-d-visualization/trackSegments'

// Context shape

export interface SegmentState {
  /** Split-boundary positions along the track (each in [0, 1]). */
  splitBoundaries: SplitBoundary[]
  setSplitBoundaries: Dispatch<SetStateAction<SplitBoundary[]>>

  /** Mutable name map keyed by segment s0 (not React state: avoids re-renders). */
  nameMapRef: React.MutableRefObject<Map<string, string>>
  /** Mutable counter for auto-generated segment_N names. */
  nameCounterRef: React.MutableRefObject<number>
  /** Version bumped whenever names change, to trigger useMemo re-derivation. */
  nameVersion: number
  bumpNameVersion: () => void

  /** Per-segment parameter overrides: segment name → (param name → override). */
  segmentOverrides: Record<string, SegmentOverrides>
  setSegmentOverrides: Dispatch<SetStateAction<Record<string, SegmentOverrides>>>

  /** Currently selected segment index (null = none). */
  selectedSegmentIndex: number | null
  setSelectedSegmentIndex: Dispatch<SetStateAction<number | null>>
}

const SegmentStateContext = createContext<SegmentState | null>(null)

// eslint-disable-next-line react-refresh/only-export-components
export function useSegmentState(): SegmentState {
  const ctx = useContext(SegmentStateContext)
  if (!ctx) {
    throw new Error('useSegmentState must be used within a SegmentStateProvider')
  }
  return ctx
}

// Provider

export function SegmentStateProvider({ children }: { children: ReactNode }) {
  const [splitBoundaries, setSplitBoundaries] = useState<SplitBoundary[]>(() =>
    createInitialBoundaries(),
  )
  const nameMapRef = useRef<Map<string, string>>(new Map())
  const nameCounterRef = useRef(0)
  const [nameVersion, setNameVersion] = useState(0)
  const [segmentOverrides, setSegmentOverrides] = useState<Record<string, SegmentOverrides>>({})
  const [selectedSegmentIndex, setSelectedSegmentIndex] = useState<number | null>(null)

  const bumpNameVersion = useCallback(() => {
    setNameVersion((v) => v + 1)
  }, [])

  const value = useMemo<SegmentState>(
    () => ({
      splitBoundaries,
      setSplitBoundaries,
      nameMapRef,
      nameCounterRef,
      nameVersion,
      bumpNameVersion,
      segmentOverrides,
      setSegmentOverrides,
      selectedSegmentIndex,
      setSelectedSegmentIndex,
    }),
    [splitBoundaries, nameVersion, bumpNameVersion, segmentOverrides, selectedSegmentIndex],
  )

  return <SegmentStateContext.Provider value={value}>{children}</SegmentStateContext.Provider>
}
