/**
 * Shared parameter catalog for dv_path_follower tunable parameters.
 * Used by both the fsds-monitor and the telemetry visualization.
 */

export { PARAM_TYPE } from '../constants'

export interface ParamSpec {
  name: string
  rosType: 'double' | 'bool' | 'int'
  default: number | boolean
  min: number | null
  max: number | null
  minExclusive: boolean
  maxExclusive: boolean
  /** Cross-parameter: this param's max must be <= the value of maxCrossParam */
  maxCrossParam?: string
  /** Cross-parameter: this param's min must be >= the value of minCrossParam */
  minCrossParam?: string
  description: string
  /** Physical unit for display (e.g. "m/s", "rad", "Hz"). Omit for dimensionless values. */
  unit?: string
  /** Override the auto-generated display label (underscores → spaces, capitalised).
   *  Use when the ROS parameter name contains a redundant unit suffix (e.g. _mps, _rad). */
  label?: string
}

export interface ParamState {
  value: number | boolean
  updatedAt: number | null // epoch seconds
}

export const PARAMETER_CATALOG: ParamSpec[] = [
  {
    name: 'target_speed_mps',
    rosType: 'double',
    default: 3.0,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Target vehicle speed',
    unit: 'm/s',
    label: 'Target speed',
  },
  {
    name: 'ld_velocity_ratio',
    rosType: 'double',
    default: 2.4,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Lookahead gain for velocity',
  },
  {
    name: 'ld_lateral_error_ratio',
    rosType: 'double',
    default: 3.6,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Lookahead gain for lateral error',
  },
  {
    name: 'ld_curvature_ratio',
    rosType: 'double',
    default: 120.0,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Lookahead gain for curvature',
  },
  {
    name: 'long_ld_lateral_error_threshold',
    rosType: 'double',
    default: 0.5,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Threshold for long lookahead',
    unit: 'm',
  },
  {
    name: 'min_lookahead_distance',
    rosType: 'double',
    default: 4.35,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    maxCrossParam: 'max_lookahead_distance',
    description: 'Minimum lookahead distance',
    unit: 'm',
  },
  {
    name: 'max_lookahead_distance',
    rosType: 'double',
    default: 15.0,
    min: null,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    minCrossParam: 'min_lookahead_distance',
    description: 'Maximum lookahead distance',
    unit: 'm',
  },
  {
    name: 'converged_steer_rad',
    rosType: 'double',
    default: 0.1,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Steering convergence threshold',
    unit: 'rad',
    label: 'Converged steer',
  },
  {
    name: 'prediction_ds',
    rosType: 'double',
    default: 0.3,
    min: 0,
    max: null,
    minExclusive: true,
    maxExclusive: false,
    description: 'Step size for trajectory prediction',
    unit: 'm',
  },
  {
    name: 'prediction_distance_length',
    rosType: 'double',
    default: 21.0,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Look-ahead prediction horizon',
    unit: 'm',
  },
  {
    name: 'curvature_calculation_distance',
    rosType: 'double',
    default: 4.0,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Distance for curvature estimation',
    unit: 'm',
  },
  {
    name: 'enable_path_smoothing',
    rosType: 'bool',
    default: false,
    min: null,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Toggle moving-average path filter',
  },
  {
    name: 'path_filter_moving_ave_num',
    rosType: 'int',
    default: 25,
    min: 1,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Window size for path smoothing',
  },
  {
    name: 'control_rate_hz',
    rosType: 'double',
    default: 50.0,
    min: 0,
    max: null,
    minExclusive: true,
    maxExclusive: false,
    description: 'Control loop frequency',
    unit: 'Hz',
    label: 'Control rate',
  },
  {
    name: 'max_steer_rad',
    rosType: 'double',
    default: 0.6,
    min: 0,
    max: null,
    minExclusive: true,
    maxExclusive: false,
    description: 'Max steering angle',
    unit: 'rad',
    label: 'Max steer',
  },
  {
    name: 'max_steer_rate_rad_per_s',
    rosType: 'double',
    default: 3.0,
    min: 0,
    max: 10.0,
    minExclusive: true,
    maxExclusive: false,
    description: 'Steering slew rate limit',
    unit: 'rad/s',
    label: 'Max steer rate',
  },
  {
    name: 'max_throttle',
    rosType: 'double',
    default: 0.35,
    min: 0,
    max: 1.0,
    minExclusive: false,
    maxExclusive: false,
    description: 'Max throttle command',
  },
  {
    name: 'max_brake',
    rosType: 'double',
    default: 1.0,
    min: 0,
    max: 1.0,
    minExclusive: false,
    maxExclusive: false,
    description: 'Max brake command',
  },
  {
    name: 'throttle_kp',
    rosType: 'double',
    default: 0.3,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Throttle PI proportional gain',
  },
  {
    name: 'throttle_ki',
    rosType: 'double',
    default: 0.1,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Throttle PI integral gain',
  },
  {
    name: 'brake_kp',
    rosType: 'double',
    default: 0.5,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Brake PI proportional gain',
  },
  {
    name: 'brake_ki',
    rosType: 'double',
    default: 0.1,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Brake PI integral gain',
  },
  {
    name: 'i_max',
    rosType: 'double',
    default: 1.0,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Integral windup limit',
  },
  {
    name: 'brake_deadband',
    rosType: 'double',
    default: 0.2,
    min: 0,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: 'Brake deadband',
  },
  {
    name: 'odom_timeout_sec',
    rosType: 'double',
    default: 0.5,
    min: 0,
    max: null,
    minExclusive: true,
    maxExclusive: false,
    description: 'Odometry timeout before safe-stop',
    unit: 's',
    label: 'Odom timeout',
  },
]

/** "Target speed, m/s" — label with optional unit suffix, ready for the left-hand column. */
export function displayParamLabel(spec: ParamSpec): string {
  const name =
    spec.label ??
    spec.name.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  return spec.unit ? `${name}, ${spec.unit}` : name
}

export function catalogByName(): Map<string, ParamSpec> {
  const m = new Map<string, ParamSpec>()
  for (const p of PARAMETER_CATALOG) m.set(p.name, p)
  return m
}

export interface ParamGroup {
  label: string
  params: string[]
}

export const PARAMETER_GROUPS: ParamGroup[] = [
  {
    label: 'Pure Pursuit',
    params: [
      'target_speed_mps',
      'ld_velocity_ratio',
      'ld_lateral_error_ratio',
      'ld_curvature_ratio',
      'long_ld_lateral_error_threshold',
      'min_lookahead_distance',
      'max_lookahead_distance',
      'converged_steer_rad',
      'prediction_ds',
      'prediction_distance_length',
      'curvature_calculation_distance',
      'enable_path_smoothing',
      'path_filter_moving_ave_num',
      'control_rate_hz',
      'max_steer_rad',
      'max_steer_rate_rad_per_s',
      'odom_timeout_sec',
    ],
  },
  {
    label: 'Longitudinal Control',
    params: [
      'max_throttle',
      'max_brake',
      'throttle_kp',
      'throttle_ki',
      'brake_kp',
      'brake_ki',
      'i_max',
      'brake_deadband',
    ],
  },
]
