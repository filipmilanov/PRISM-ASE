export const ZENOH_DEFAULT_PORT = 10000
export const ZENOH_CONNECTION_TIMEOUT_MS = 5000
export const ZENOH_RETRY_DELAY_MS = 5000
export const ZENOH_REMOTE_API_RESPONSE_TIMEOUT_MS = 30000
export const ZENOH_SERVICE_CALL_TIMEOUT_MS = 30000
// Timeout buffer for loading track data
export const ZENOH_TRACK_LOAD_SERVICE_CALL_TIMEOUT_MS = 90000
// Buffer for QueryResponseFinal drain over congested TCP link (see ZenohQueryTransport).
export const ZENOH_QUERY_CLIENT_TIMEOUT_BUFFER_MS = 30000
// Per-call client timeout.
export const ZENOH_QUERY_CLIENT_TIMEOUT_MS =
  ZENOH_SERVICE_CALL_TIMEOUT_MS + ZENOH_QUERY_CLIENT_TIMEOUT_BUFFER_MS
// UI backstop: upper bound for multi-call workflows (reset = 6 calls, optimize = 7 calls).
export const ZENOH_RESET_WORKFLOW_TIMEOUT_MS = 6 * ZENOH_QUERY_CLIENT_TIMEOUT_MS
export const ZENOH_OPTIMIZE_WORKFLOW_TIMEOUT_MS = 7 * ZENOH_QUERY_CLIENT_TIMEOUT_MS
export const ZENOH_CLIENT_GID_BYTES = 16
export const ZENOH_QUERY_ATTACHMENT_BYTES = 33
export const ZENOH_QUERY_SEQ_OFFSET = 0
export const ZENOH_QUERY_TIMESTAMP_OFFSET = 8
export const ZENOH_QUERY_GID_LENGTH_OFFSET = 16
export const ZENOH_QUERY_GID_OFFSET = 17
export const NANOSECONDS_PER_MILLISECOND = 1_000_000
export const NANOSECONDS_PER_SECOND = 1e9
export const MILLISECONDS_PER_SECOND = 1000

export const THIRTY_FPS_FLUSH_INTERVAL_MS = 33
export const RELATIVE_TIME_REFRESH_MS = 5000

export const MERGE_ANIMATION_DURATION_MS = 200
export const SCENE_BG = '#262a30'

export const FALLBACK_TRACK_HALF_WIDTH_M = 2.5
export const TRACK_CONE_OUTLIER_DISTANCE_M = 20
export const GEOMETRY_DUPLICATE_POINT_EPSILON_SQ = 1e-8
export const GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ = 1e-12
export const GEOMETRY_DIRECTION_EPSILON = 1e-6
export const GEOMETRY_ARC_LENGTH_EPSILON = 1e-6
export const GEOMETRY_INTERPOLATION_EPSILON = 1e-9
export const CROSS_SECTION_LINE_LIFT = 0.05
export const CROSS_SECTION_HOVER_ZONE_FACTOR = 1.5
export const CROSS_SECTION_MOVE_EPSILON_SQ = 0.0001
export const CROSS_SECTION_LINE_WIDTH = 3
/** Min interval between cross-section hover recomputes (~30 Hz). */
export const CROSS_SECTION_PROCESS_INTERVAL_MS = 1000 / 30
export const CENTERLINE_COMPARE_EPSILON = 1e-6
export const CENTERLINE_CLOSING_DISTANCE_EPSILON = 1e-4

export const TOPIC_STRING_PREVIEW_MAX_CHARS = 80
export const TOPIC_ARRAY_PREVIEW_MAX_ITEMS = 50

// fs_msgs/Cone color enum
export const FS_CONE_COLOR_BLUE = 0
export const FS_CONE_COLOR_YELLOW = 1
export const FS_CONE_COLOR_ORANGE_BIG = 2
export const FS_CONE_COLOR_ORANGE_SMALL = 3
export const FS_CONE_COLOR_UNKNOWN = 4

// ROS parameter types (rcl_interfaces/ParameterType)
export const PARAM_TYPE = {
  BOOL: 1,
  INTEGER: 2,
  DOUBLE: 3,
  STRING: 4,
} as const

// Approximate overall width of the car (Validation purpose).
export const CAR_WIDTH_M = 1.5
export const CAR_HALF_WIDTH_M = CAR_WIDTH_M / 2

// Track geometry tuning
export const MIN_SEGMENT_LENGTH_M = 6.0
export const SEGMENT_NAME_ZERO_PAD_WIDTH = 3

// Segment display
export const MAX_SEGMENT_LABEL_DISPLAY_LENGTH = 18

// Segment override whitelist — parameters allowed for per-segment overrides
export const SEGMENT_OVERRIDE_SAFE_PARAM_NAMES = [
  'target_speed_mps',
  'ld_velocity_ratio',
  'ld_lateral_error_ratio',
  'ld_curvature_ratio',
  'throttle_kp',
  'throttle_ki',
  'brake_kp',
  'brake_ki',
  'max_throttle',
  'max_brake',
  'max_steer_rad',
] as const
export const SEGMENT_OVERRIDE_SAFE_PARAM_SET = new Set<string>(SEGMENT_OVERRIDE_SAFE_PARAM_NAMES)

// Topic value tree rendering limits
export const VALUE_TREE_MAX_DEPTH = 12
export const VALUE_TREE_MAX_NODES = 500

// Polling / timeout
export const OPTIMIZER_STATUS_UNAVAILABLE_POLL_INTERVAL_MS = 2_000
export const VIEWER_START_TIMEOUT_MS = 15_000

// ── Camera defaults ──
export const DEFAULT_CAMERA_POSITION: [number, number, number] = [50, 30, 50]
export const DEFAULT_CAMERA_FOV = 60
export const CAMERA_NEAR = 0.1
export const CAMERA_FAR = 1000

// ── Scene rendering ──
export const TONE_MAPPING_EXPOSURE = 1.1
export const FOG_NEAR = 90
export const FOG_FAR = 220
export const HEMI_SKY_COLOR = '#cdd6e6'
export const HEMI_GROUND_COLOR = '#4a4a52'
export const HEMI_INTENSITY = 1.0
export const DIR_LIGHT_POSITION: [number, number, number] = [60, 100, 40]
export const DIR_LIGHT_INTENSITY = 1.6
export const AMBIENT_LIGHT_INTENSITY = 0.35
export const GROUND_OFFSET_Y = -0.02
export const GRID_DEFAULT_COLOR = '#9aa3b2'

// Contact shadows
export const SHADOW_RESOLUTION = 1024
export const SHADOW_SCALE = 200
export const SHADOW_FAR = 20
export const SHADOW_BLUR = 2.5
export const SHADOW_OPACITY = 0.45

// Track line visualisation
export const RACELINE_COLOR = '#FF6F00'
export const RACELINE_LINE_WIDTH = 2.5
export const BORDER_COLOR = '#d0d0d0'
export const BORDER_LINE_WIDTH = 1.5
export const SEAM_LINE_WIDTH = 1.5

// Driven path visualization
export const DRIVEN_PATH_COLOR = '#90EE90' // light green
export const DRIVEN_PATH_LINE_WIDTH = 2.5 // same as raceline
export const DRIVEN_PATH_CAR_LENGTH_M = 1.8 // FSDS collision bounding-box length
export const DRIVEN_PATH_MIN_SAMPLE_DISTANCE_M = 0.25 // Manhattan-distance threshold for dedup
export const DRIVEN_PATH_LINE_LIFT = 0.01 // avoids z-fighting with centerline

// Segment shading
export const SHADING_GROUP_OFFSET_Y = 0.02
export const SHADING_ACTIVE_COLOR = '#666666'
export const SHADING_ACTIVE_OPACITY = 0.4
export const SHADING_HOVER_COLOR = '#888888'
export const SHADING_HOVER_OPACITY = 0.25
export const SHADING_SELECTED_COLOR = '#888888'
export const SHADING_SELECTED_OPACITY = 0.5

// Segment labels
export const SEGMENT_LABEL_OFFSET_FACTOR = 0.35
export const SEGMENT_LABEL_LIFT = 0.2

// Editor cross-section
export const CROSS_SECTION_VALID_COLOR = '#44dd44'
export const CROSS_SECTION_MERGE_COLOR = '#ff4444'
export const CROSS_SECTION_MOVE_COLOR = '#ffffff'

// HUD overlay
export const TOAST_DEFAULT_DURATION_MS = 4_000
export const HUD_BUTTON_TRANSITION = 'color 0.2s, background-color 0.2s'
