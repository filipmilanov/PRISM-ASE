import { parse } from '@foxglove/rosmsg'
import {
  MessageReader as FoxgloveReader,
  MessageWriter as FoxgloveWriter,
} from '@foxglove/rosmsg2-serialization'

import type { MessageReader, MessageWriter } from './zenoh-client'

// Inline ROS2 message schemas for parameter services
// These are the concatenated definitions with dependencies
const SCHEMAS: Record<string, string> = {
  'prism_msgs/GetParameters_Request': `string[] names`,

  'prism_msgs/GetParameters_Response': `rcl_interfaces/Parameter[] parameters
string[] errors
${'='.repeat(80)}
MSG: rcl_interfaces/Parameter
string name
rcl_interfaces/ParameterValue value
${'='.repeat(80)}
MSG: rcl_interfaces/ParameterValue
uint8 type
bool bool_value
int64 integer_value
float64 double_value
string string_value
byte[] byte_array_value
bool[] bool_array_value
int64[] integer_array_value
float64[] double_array_value
string[] string_array_value`,

  'prism_msgs/SetParameters_Request': `rcl_interfaces/Parameter[] parameters
${'='.repeat(80)}
MSG: rcl_interfaces/Parameter
string name
rcl_interfaces/ParameterValue value
${'='.repeat(80)}
MSG: rcl_interfaces/ParameterValue
uint8 type
bool bool_value
int64 integer_value
float64 double_value
string string_value
byte[] byte_array_value
bool[] bool_array_value
int64[] integer_array_value
float64[] double_array_value
string[] string_array_value`,

  'prism_msgs/SetParameters_Response': `rcl_interfaces/SetParametersResult[] results
${'='.repeat(80)}
MSG: rcl_interfaces/SetParametersResult
bool successful
string reason`,

  'prism_msgs/DescribeParameters_Request': `string[] names`,

  'prism_msgs/DescribeParameters_Response': `rcl_interfaces/ParameterDescriptor[] descriptors
string[] errors
${'='.repeat(80)}
MSG: rcl_interfaces/ParameterDescriptor
string name
uint8 type
string description
string additional_constraints
bool read_only
rcl_interfaces/FloatingPointRange[] floating_point_range
rcl_interfaces/IntegerRange[] integer_range
${'='.repeat(80)}
MSG: rcl_interfaces/FloatingPointRange
float64 from_value
float64 to_value
float64 step
${'='.repeat(80)}
MSG: rcl_interfaces/IntegerRange
int64 from_value
int64 to_value
uint64 step`,

  'std_msgs/String': `string data`,

  'std_msgs/Bool': `bool data`,

  'std_msgs/Header': `builtin_interfaces/Time stamp
string frame_id
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec`,

  'geometry_msgs/Point': `float64 x
float64 y
float64 z`,

  'fs_msgs/GetRaceline_Request': ``,

  'fs_msgs/GetRaceline_Response': `bool successful
string reason
std_msgs/Header header
geometry_msgs/Point[] raceline
string metadata_json
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${'='.repeat(80)}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${'='.repeat(80)}
MSG: geometry_msgs/Point
float64 x
float64 y
float64 z`,

  'fs_msgs/SetRaceline_Request': `std_msgs/Header header
geometry_msgs/Point[] raceline
string metadata_json
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${'='.repeat(80)}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${'='.repeat(80)}
MSG: geometry_msgs/Point
float64 x
float64 y
float64 z`,

  'fs_msgs/SetRaceline_Response': `bool successful
string reason`,

  'fs_msgs/GetSafetyStop_Request': ``,

  'fs_msgs/GetSafetyStop_Response': `bool successful
string reason
bool engaged`,

  'fs_msgs/SetSafetyStop_Request': `bool engage`,

  'fs_msgs/SetSafetyStop_Response': `bool successful
string reason
bool engaged`,

  'fs_msgs/OptimizeRaceline_Request': `string track_json
string objective`,

  'fs_msgs/OptimizeRaceline_Response': `bool successful
string reason
string raceline_json
string segment_overrides_json`,

  'fs_msgs/GetRacelineOptimizerStatus_Request': ``,

  'fs_msgs/GetRacelineOptimizerStatus_Response': `bool available
string reason
string[] supported_objectives
string default_objective
string vehicle_config_hash`,

  'sim_control/PauseSimulation_Request': `bool pause`,

  'sim_control/PauseSimulation_Response': `bool success
string message`,

  'sim_control/ResetSimulation_Request': ``,

  'sim_control/ResetSimulation_Response': `bool success
string message`,

  'sim_control/LoadRandomTrack_Request': `float32 length
float32 width
uint32 seed`,

  'sim_control/LoadRandomTrack_Response': `bool success
string message
string track_json`,

  'sim_control/LoadTrack_Request': `string track_json`,

  'sim_control/LoadTrack_Response': `bool success
string message`,

  'prism_msgs/CarState': `std_msgs/Header header
geometry_msgs/Pose pose
geometry_msgs/Twist velocity
float64 current_steering_angle
${'='.repeat(80)}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${'='.repeat(80)}
MSG: geometry_msgs/Pose
geometry_msgs/Point position
geometry_msgs/Quaternion orientation
${'='.repeat(80)}
MSG: geometry_msgs/Point
float64 x
float64 y
float64 z
${'='.repeat(80)}
MSG: geometry_msgs/Quaternion
float64 x
float64 y
float64 z
float64 w
${'='.repeat(80)}
MSG: geometry_msgs/Twist
geometry_msgs/Vector3 linear
geometry_msgs/Vector3 angular
${'='.repeat(80)}
MSG: geometry_msgs/Vector3
float64 x
float64 y
float64 z`,

  // --- rcl_interfaces primitives (for dv_path_follower parameter services) ---

  'rcl_interfaces/ParameterValue': `uint8 type
bool bool_value
int64 integer_value
float64 double_value
string string_value
byte[] byte_array_value
bool[] bool_array_value
int64[] integer_array_value
float64[] double_array_value
string[] string_array_value`,

  'rcl_interfaces/Parameter': `string name
rcl_interfaces/ParameterValue value
${'='.repeat(80)}
MSG: rcl_interfaces/ParameterValue
uint8 type
bool bool_value
int64 integer_value
float64 double_value
string string_value
byte[] byte_array_value
bool[] bool_array_value
int64[] integer_array_value
float64[] double_array_value
string[] string_array_value`,

  'rcl_interfaces/ParameterEvent': `builtin_interfaces/Time stamp
string node
rcl_interfaces/Parameter[] new_parameters
rcl_interfaces/Parameter[] changed_parameters
rcl_interfaces/Parameter[] deleted_parameters
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${'='.repeat(80)}
MSG: rcl_interfaces/Parameter
string name
rcl_interfaces/ParameterValue value
${'='.repeat(80)}
MSG: rcl_interfaces/ParameterValue
uint8 type
bool bool_value
int64 integer_value
float64 double_value
string string_value
byte[] byte_array_value
bool[] bool_array_value
int64[] integer_array_value
float64[] double_array_value
string[] string_array_value`,

  'rcl_interfaces/GetParameters_Request': `string[] names`,

  'rcl_interfaces/GetParameters_Response': `rcl_interfaces/ParameterValue[] values
${'='.repeat(80)}
MSG: rcl_interfaces/ParameterValue
uint8 type
bool bool_value
int64 integer_value
float64 double_value
string string_value
byte[] byte_array_value
bool[] bool_array_value
int64[] integer_array_value
float64[] double_array_value
string[] string_array_value`,

  'rcl_interfaces/SetParameters_Request': `rcl_interfaces/Parameter[] parameters
${'='.repeat(80)}
MSG: rcl_interfaces/Parameter
string name
rcl_interfaces/ParameterValue value
${'='.repeat(80)}
MSG: rcl_interfaces/ParameterValue
uint8 type
bool bool_value
int64 integer_value
float64 double_value
string string_value
byte[] byte_array_value
bool[] bool_array_value
int64[] integer_array_value
float64[] double_array_value
string[] string_array_value`,

  'rcl_interfaces/SetParameters_Response': `rcl_interfaces/SetParametersResult[] results
${'='.repeat(80)}
MSG: rcl_interfaces/SetParametersResult
bool successful
string reason`,

  // Cone array (used by TrackEditor and viz-web)
  'prism_msgs/ConeArray': `std_msgs/Header header
prism_msgs/Cone[] cones
${'='.repeat(80)}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${'='.repeat(80)}
MSG: prism_msgs/Cone
geometry_msgs/Pose pose
uint8 color
uint8 source
float32 confidence
${'='.repeat(80)}
MSG: geometry_msgs/Pose
geometry_msgs/Point position
geometry_msgs/Quaternion orientation
${'='.repeat(80)}
MSG: geometry_msgs/Point
float64 x
float64 y
float64 z
${'='.repeat(80)}
MSG: geometry_msgs/Quaternion
float64 x
float64 y
float64 z
float64 w`,

  'nav_msgs/Path': `std_msgs/Header header
geometry_msgs/PoseStamped[] poses
${'='.repeat(80)}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${'='.repeat(80)}
MSG: geometry_msgs/PoseStamped
std_msgs/Header header
geometry_msgs/Pose pose
${'='.repeat(80)}
MSG: geometry_msgs/Pose
geometry_msgs/Point position
geometry_msgs/Quaternion orientation
${'='.repeat(80)}
MSG: geometry_msgs/Point
float64 x
float64 y
float64 z
${'='.repeat(80)}
MSG: geometry_msgs/Quaternion
float64 x
float64 y
float64 z
float64 w`,
}

const readerCache = new Map<string, FoxgloveReader>()
const writerCache = new Map<string, FoxgloveWriter>()

function defsFor(typeName: string) {
  const text = SCHEMAS[typeName]
  if (text === undefined) {
    throw new Error(`no schema for '${typeName}'`)
  }
  return parse(text, { ros2: true })
}

export function getReader(typeName: string): MessageReader {
  let r = readerCache.get(typeName)
  if (!r) {
    r = new FoxgloveReader(defsFor(typeName))
    readerCache.set(typeName, r)
  }
  return r as unknown as MessageReader
}

export function getWriter(typeName: string): MessageWriter {
  let w = writerCache.get(typeName)
  if (!w) {
    w = new FoxgloveWriter(defsFor(typeName))
    writerCache.set(typeName, w)
  }
  return w as unknown as MessageWriter
}
