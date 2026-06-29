import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  computeCheckerboardSquares,
  CHECKER_SQUARE_SIZE,
} from '@/components/three-d-visualization/startFinishCheckerboard'

const BLACK = 0x1a1a1a
const WHITE = 0xf0f0f0

describe('startFinishCheckerboard: computeCheckerboardSquares', () => {
  it('returns null for a degenerate (zero-length) line', () => {
    const A = new THREE.Vector3(0, 0, 0)
    expect(computeCheckerboardSquares([A, A.clone()])).toBeNull()
  })

  it('returns null when the line is too short for 2 squares', () => {
    // squareSize=0.25 → need ≥0.5 m; 0.3 m gives only 1 square
    const result = computeCheckerboardSquares([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.3, 0, 0),
    ])
    expect(result).toBeNull()
  })

  it('produces the correct number of squares for a known line length', () => {
    // 1 m / 0.25 m = 4 columns × 2 rows = 8 squares
    const result = computeCheckerboardSquares([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(1, 0, 0),
    ])
    expect(result).not.toBeNull()
    expect(result!.squares.length).toBe(8)
  })

  it('alternates colors correctly: same column has opposite colors, adjacent columns swap', () => {
    // 2 columns (0.5 m line): sq[0]=BLACK, sq[1]=WHITE, sq[2]=WHITE, sq[3]=BLACK
    const result = computeCheckerboardSquares([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.5, 0, 0),
    ])!
    expect(result.squares[0].color).toBe(BLACK)
    expect(result.squares[1].color).toBe(WHITE)
    expect(result.squares[2].color).toBe(WHITE)
    expect(result.squares[3].color).toBe(BLACK)
  })

  it('places all squares at the specified Y height', () => {
    const y = 0.1
    const result = computeCheckerboardSquares(
      [new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0)],
      CHECKER_SQUARE_SIZE,
      y,
    )!
    for (const sq of result.squares) {
      expect(sq.pos[1]).toBeCloseTo(y)
    }
  })

  it('computes Y rotation = 0 for a line along +X', () => {
    const result = computeCheckerboardSquares([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(1, 0, 0),
    ])!
    expect(result.angleY).toBeCloseTo(0)
  })

  it('computes Y rotation = -π/2 for a line along +Z', () => {
    const result = computeCheckerboardSquares([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 1),
    ])!
    expect(result.angleY).toBeCloseTo(-Math.PI / 2)
  })

  it('centers the row on the line (no partial square sticking out)', () => {
    // 3 columns in 0.75 m → inset = 0, first square center at 0.125
    const result = computeCheckerboardSquares([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.75, 0, 0),
    ])!
    // The squares come in pairs; the average X of a row should span [0.125, 0.625]
    const xs = result.squares.map((s) => s.pos[0])
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    expect(minX).toBeGreaterThan(-0.001)
    expect(maxX).toBeLessThan(0.75 + 0.001)
  })

  it('accepts a custom square size', () => {
    // 1 m line, 0.5 m squares → 2 columns × 2 rows = 4 squares
    const result = computeCheckerboardSquares(
      [new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0)],
      0.5,
    )!
    expect(result.squares.length).toBe(4)
  })
})
