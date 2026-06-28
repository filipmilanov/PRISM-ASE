import * as THREE from 'three'

/**
 * Computes the camera pose that frames the track footprint in the viewport.
 *
 * Optimizes three degrees of freedom:
 *   - Azimuth (ψ): aligns the track's long axis (PCA) with the longer canvas dimension.
 *   - Elevation (φ): matches projected aspect to canvas aspect, clamped to 45°-60°.
 *   - Distance + center: Newton-Raphson fit so the footprint fills the viewport.
 *
 * Pure maths, no React bindings, so it can be unit-tested in isolation.
 */

/** Viewport margin fraction (per side). */
export const VIEW_MARGIN_FRACTION = 0.025

// Elevation stays within 45°-60° to avoid horizon-grazing or top-down views.
export const ELEV_MIN_DEG = 45
export const ELEV_MAX_DEG = 60

const FIT_MIN_TRACK_RADIUS = 1e-6
const FIT_CONVERGENCE_TOL = 5e-4
const FIT_MAX_ITERATIONS = 10
const FIT_MAX_LINE_SEARCH_STEPS = 20
const FIT_FD_REL_STEP = 1e-3
const FIT_FD_ABS_STEP = 1e-4
const FIT_JACOBIAN_MIN_DET = 1e-12

export interface TrackFitResult {
  /** Look-at target (ground-plane XZ). */
  targetX: number
  targetZ: number
  /** Camera-to-target distance. */
  dist: number
  /** Rotation about up-axis (radians). */
  azimuth: number
  /** Tilt from horizontal (radians). */
  elevation: number
}

// Reusable temp objects for the projection maths.
const _camPos = new THREE.Vector3()
const _target = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _camWorld = new THREE.Matrix4()
const _viewProjMatrix = new THREE.Matrix4()
const _clip = new THREE.Vector4()
const _jac = new THREE.Matrix3()
const _delta = new THREE.Vector3()

/**
 * Camera world position for a given pose. ψ = 0, φ = 45° reproduces the legacy
 * "view from +Z" placement.
 */
export function cameraPositionFor(
  targetX: number,
  targetZ: number,
  dist: number,
  azimuth: number,
  elevation: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const hDist = dist * Math.cos(elevation)
  const vDist = dist * Math.sin(elevation)
  return out.set(targetX + hDist * Math.sin(azimuth), vDist, targetZ + hDist * Math.cos(azimuth))
}

export function computeTrackFit(
  points: THREE.Vector3[],
  fovDeg: number,
  aspect: number,
  projectionMatrix: THREE.Matrix4,
  minDist: number,
  maxDist: number,
  fixedAzimuth?: number,
): TrackFitResult | null {
  if (points.length < 2 || !Number.isFinite(aspect) || aspect <= 0) return null

  // Footprint centroid and bounding radius (XZ plane).
  let cx = 0
  let cz = 0
  for (const p of points) {
    cx += p.x
    cz += p.z
  }
  cx /= points.length
  cz /= points.length

  // Bound footprint radius for sanity checks.
  let maxR2 = 0
  for (const p of points) {
    const dx = p.x - cx
    const dz = p.z - cz
    const r2 = dx * dx + dz * dz
    if (r2 > maxR2) maxR2 = r2
  }
  const radius = Math.sqrt(maxR2)
  if (radius < FIT_MIN_TRACK_RADIUS) return null

  // Oriented extents: EH along screen-right, EV along screen-depth (into view).
  const orientedExtents = (psi: number): { eh: number; ev: number } => {
    const rx = Math.cos(psi)
    const rz = -Math.sin(psi)
    const dx2 = Math.sin(psi)
    const dz2 = Math.cos(psi)
    let hMin = Infinity
    let hMax = -Infinity
    let vMin = Infinity
    let vMax = -Infinity
    for (const p of points) {
      const ddx = p.x - cx
      const ddz = p.z - cz
      const h = ddx * rx + ddz * rz
      const v = ddx * dx2 + ddz * dz2
      if (h < hMin) hMin = h
      if (h > hMax) hMax = h
      if (v < vMin) vMin = v
      if (v > vMax) vMax = v
    }
    return { eh: hMax - hMin, ev: vMax - vMin }
  }

  let azimuth: number
  let eh: number
  let ev: number

  if (fixedAzimuth !== undefined) {
    // Fixed azimuth: only optimize elevation and distance.
    azimuth = fixedAzimuth
    const extents = orientedExtents(azimuth)
    eh = extents.eh
    ev = extents.ev
  } else {
    // Azimuth via PCA of the XZ footprint: align the long axis with the screen.
    let cxx = 0
    let cxz = 0
    let czz = 0
    for (const p of points) {
      const dx = p.x - cx
      const dz = p.z - cz
      cxx += dx * dx
      cxz += dx * dz
      czz += dz * dz
    }

    // Major-axis angle of the XZ covariance matrix.
    const theta = 0.5 * Math.atan2(2 * cxz, cxx - czz)
    // Align screen-right with the major axis: ψ = −θ.
    azimuth = Math.atan2(-Math.sin(theta), Math.cos(theta))

    const extents = orientedExtents(azimuth)
    eh = extents.eh
    ev = extents.ev

    // Swap axes if the track's long axis doesn't match the longer canvas dimension.
    const wantLongHorizontal = aspect >= 1
    const longIsHorizontal = eh >= ev
    if (longIsHorizontal !== wantLongHorizontal) {
      azimuth += Math.PI / 2
      const swapped = orientedExtents(azimuth)
      eh = swapped.eh
      ev = swapped.ev
    }
  }

  // Elevation: match projected aspect (≈ EH / (EV · sin φ)) to canvas aspect.
  // sin φ = (EH/EV) / aspect, clamped to [ELEV_MIN, ELEV_MAX].
  const elevMin = (ELEV_MIN_DEG * Math.PI) / 180
  const elevMax = (ELEV_MAX_DEG * Math.PI) / 180
  const evSafe = Math.max(ev, radius * 1e-6)
  const sinPhi = Math.min(1, eh / evSafe / aspect)
  const elevation = Math.min(elevMax, Math.max(elevMin, Math.asin(sinPhi)))

  // Distance + center via perspective Newton-Raphson.
  const fovV = (fovDeg * Math.PI) / 180
  const cosE = Math.cos(elevation)
  const sinE = Math.sin(elevation)
  const sinA = Math.sin(azimuth)
  const cosA = Math.cos(azimuth)
  const projMatrix = projectionMatrix.clone()

  const projectExtents = (
    dist3D: number,
    tx: number,
    tz: number,
  ): { minX: number; maxX: number; minY: number; maxY: number; valid: boolean } => {
    const hDist = dist3D * cosE
    const vDist = dist3D * sinE
    _camPos.set(tx + hDist * sinA, vDist, tz + hDist * cosA)
    _target.set(tx, 0, tz)
    _camWorld.lookAt(_camPos, _target, _up).setPosition(_camPos)
    _viewProjMatrix.copy(projMatrix).multiply(_camWorld.invert())

    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    let valid = false
    for (const p of points) {
      _clip.set(p.x, p.y, p.z, 1).applyMatrix4(_viewProjMatrix)
      if (_clip.w <= 0) continue
      valid = true
      const x = _clip.x / _clip.w
      const y = _clip.y / _clip.w
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    return { minX, maxX, minY, maxY, valid }
  }

  const fillTarget = 1 - VIEW_MARGIN_FRACTION

  const residual = (u: [number, number, number]): [number, number, number] | null => {
    const { minX, maxX, minY, maxY, valid } = projectExtents(u[2], u[0], u[1])
    if (!valid) return null
    const halfX = (maxX - minX) / 2
    const halfY = (maxY - minY) / 2
    return [(minX + maxX) / 2, (minY + maxY) / 2, Math.max(halfX, halfY) - fillTarget]
  }

  const tanElev = Math.tan(elevation)
  const bottomTan = Math.tan(elevation + fovV / 2)
  const seedDist =
    bottomTan > tanElev ? radius / ((1 - tanElev / bottomTan) * cosE) : radius / Math.tan(fovV / 2)

  let u: [number, number, number] = [cx, cz, seedDist]

  for (let iter = 0; iter < FIT_MAX_ITERATIONS; iter++) {
    const r = residual(u)
    if (!r) break
    if (Math.max(Math.abs(r[0]), Math.abs(r[1]), Math.abs(r[2])) < FIT_CONVERGENCE_TOL) break

    const steps: [number, number, number] = [
      radius * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
      radius * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
      seedDist * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
    ]

    const cols: Array<[number, number, number]> = []
    let singular = false
    for (let j = 0; j < 3; j++) {
      const up: [number, number, number] = [...u]
      const um: [number, number, number] = [...u]
      up[j] += steps[j]
      um[j] -= steps[j]
      const rp = residual(up)
      const rm = residual(um)
      if (!rp || !rm) {
        singular = true
        break
      }
      cols.push([
        (rp[0] - rm[0]) / (2 * steps[j]),
        (rp[1] - rm[1]) / (2 * steps[j]),
        (rp[2] - rm[2]) / (2 * steps[j]),
      ])
    }
    if (singular) break

    _jac.set(
      cols[0][0],
      cols[1][0],
      cols[2][0],
      cols[0][1],
      cols[1][1],
      cols[2][1],
      cols[0][2],
      cols[1][2],
      cols[2][2],
    )
    const det = _jac.determinant()
    if (!Number.isFinite(det) || Math.abs(det) < FIT_JACOBIAN_MIN_DET) break

    _delta.set(r[0], r[1], r[2]).applyMatrix3(_jac.clone().invert()).multiplyScalar(-1)
    if (!Number.isFinite(_delta.x) || !Number.isFinite(_delta.y) || !Number.isFinite(_delta.z))
      break

    const norm0 = Math.max(Math.abs(r[0]), Math.abs(r[1]), Math.abs(r[2]))
    let alpha = 1
    let stepped = false
    for (let bt = 0; bt < FIT_MAX_LINE_SEARCH_STEPS; bt++) {
      const trial: [number, number, number] = [
        u[0] + _delta.x * alpha,
        u[1] + _delta.y * alpha,
        Math.max(minDist, Math.min(maxDist, u[2] + _delta.z * alpha)),
      ]
      const rt = residual(trial)
      if (rt && Math.max(Math.abs(rt[0]), Math.abs(rt[1]), Math.abs(rt[2])) < norm0) {
        u = trial
        stepped = true
        break
      }
      alpha *= 0.5
    }
    if (!stepped) break
  }

  return { targetX: u[0], targetZ: u[1], dist: u[2], azimuth, elevation }
}
