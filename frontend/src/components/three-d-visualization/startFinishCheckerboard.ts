import * as THREE from 'three'

const BLACK = 0x1a1a1a
const WHITE = 0xf0f0f0

export interface CheckerSquare {
  pos: [number, number, number]
  color: number
}

export interface CheckerboardData {
  squares: CheckerSquare[]
  /** Y-rotation (radians) to align squares with the line. */
  angleY: number
}

/**
 * Build a checkerboard of squares along a line, like a start/finish line.
 * Returns null if the line is too short for 2 squares.
 */
export function computeCheckerboardSquares(
  endpoints: [THREE.Vector3, THREE.Vector3],
  squareSize = 0.25,
  y = 0.002,
): CheckerboardData | null {
  const [A, B] = endpoints
  const dx = B.x - A.x
  const dz = B.z - A.z
  const lineLen = Math.sqrt(dx * dx + dz * dz)
  if (lineLen < 1e-6) return null

  // Direction along the line, and perpendicular (forward).
  const lx = dx / lineLen
  const lz = dz / lineLen
  const fx = -lz
  const fz = lx

  const angleY = -Math.atan2(lz, lx)

  const count = Math.floor(lineLen / squareSize)
  if (count < 2) return null

  // Center the row on the line.
  const inset = (lineLen - count * squareSize) * 0.5
  const sX = A.x + lx * inset
  const sZ = A.z + lz * inset

  const squares: CheckerSquare[] = []

  for (let i = 0; i < count; i++) {
    const cx = sX + lx * (i + 0.5) * squareSize
    const cz = sZ + lz * (i + 0.5) * squareSize
    const half = squareSize * 0.5

    // Two rows, colors swapped so they stagger.
    squares.push({
      pos: [cx + fx * half, y, cz + fz * half],
      color: i % 2 === 0 ? BLACK : WHITE,
    })
    squares.push({
      pos: [cx - fx * half, y, cz - fz * half],
      color: i % 2 === 0 ? WHITE : BLACK,
    })
  }

  return { squares, angleY }
}

// Shared box geometry size and render order for the squares.
export const CHECKER_SQUARE_SIZE = 0.25
export const CHECKER_SQUARE_THICKNESS = 0.001
export const CHECKER_SQUARE_RENDER_ORDER = 12
