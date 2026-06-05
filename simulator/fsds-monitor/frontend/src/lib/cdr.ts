import { parse } from '@foxglove/rosmsg'
import {
  MessageReader as FoxgloveReader,
  MessageWriter as FoxgloveWriter,
} from '@foxglove/rosmsg2-serialization'

import type { MessageReader, MessageWriter } from './zenoh-client'

const SEP = '='.repeat(80)

const SCHEMAS: Record<string, string> = {
  // --- std_msgs / builtin_interfaces / geometry_msgs primitives ---

  'std_msgs/Header': `builtin_interfaces/Time stamp
string frame_id
${SEP}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec`,

  'std_msgs/String': `string data`,

  'geometry_msgs/Point': `float64 x
float64 y
float64 z`,

  'geometry_msgs/Quaternion': `float64 x
float64 y
float64 z
float64 w`,

  'geometry_msgs/Pose': `geometry_msgs/Point position
geometry_msgs/Quaternion orientation
${SEP}
MSG: geometry_msgs/Point
float64 x
float64 y
float64 z
${SEP}
MSG: geometry_msgs/Quaternion
float64 x
float64 y
float64 z
float64 w`,

  'geometry_msgs/Vector3': `float64 x
float64 y
float64 z`,

  'geometry_msgs/Twist': `geometry_msgs/Vector3 linear
geometry_msgs/Vector3 angular
${SEP}
MSG: geometry_msgs/Vector3
float64 x
float64 y
float64 z`,

  // --- Topic message types ---

  'fs_msgs/ControlCommand': `std_msgs/Header header
float64 throttle
float64 steering
float64 brake
${SEP}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${SEP}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec`,

  'rosgraph_msgs/Clock': `builtin_interfaces/Time clock
${SEP}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec`,

  'nav_msgs/Odometry': `std_msgs/Header header
string child_frame_id
geometry_msgs/PoseWithCovariance pose
geometry_msgs/TwistWithCovariance twist
${SEP}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${SEP}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${SEP}
MSG: geometry_msgs/PoseWithCovariance
geometry_msgs/Pose pose
float64[36] covariance
${SEP}
MSG: geometry_msgs/Pose
geometry_msgs/Point position
geometry_msgs/Quaternion orientation
${SEP}
MSG: geometry_msgs/Point
float64 x
float64 y
float64 z
${SEP}
MSG: geometry_msgs/Quaternion
float64 x
float64 y
float64 z
float64 w
${SEP}
MSG: geometry_msgs/TwistWithCovariance
geometry_msgs/Twist twist
float64[36] covariance
${SEP}
MSG: geometry_msgs/Twist
geometry_msgs/Vector3 linear
geometry_msgs/Vector3 angular
${SEP}
MSG: geometry_msgs/Vector3
float64 x
float64 y
float64 z`,

  'fs_msgs/ExtraInfo': `uint32 doo_counter
float32 laps`,

  // --- rcl_interfaces primitives (shared by parameter services + ParameterEvent) ---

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
${SEP}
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

  // --- ParameterEvent (for /parameter_events subscription) ---

  'rcl_interfaces/ParameterEvent': `builtin_interfaces/Time stamp
string node
rcl_interfaces/Parameter[] new_parameters
rcl_interfaces/Parameter[] changed_parameters
rcl_interfaces/Parameter[] deleted_parameters
${SEP}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
${SEP}
MSG: rcl_interfaces/Parameter
string name
rcl_interfaces/ParameterValue value
${SEP}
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

  // --- rcl_interfaces service types ---

  'rcl_interfaces/GetParameters_Request': `string[] names`,

  'rcl_interfaces/GetParameters_Response': `rcl_interfaces/ParameterValue[] values
${SEP}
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
${SEP}
MSG: rcl_interfaces/Parameter
string name
rcl_interfaces/ParameterValue value
${SEP}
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
${SEP}
MSG: rcl_interfaces/SetParametersResult
bool successful
string reason`,

  // --- sim_control service types ---

  'sim_control/PauseSimulation_Request': `bool pause`,

  'sim_control/PauseSimulation_Response': `bool success
string message`,

  'sim_control/ResetSimulation_Request': ``,

  'sim_control/ResetSimulation_Response': `bool success
string message`,

  'sim_control/LoadTrack_Request': `string track_json`,

  'sim_control/LoadTrack_Response': `bool success
string message`,

  'sim_control/LoadRandomTrack_Request': `float32 length
float32 width
uint32 seed`,

  'sim_control/LoadRandomTrack_Response': `bool success
string message
string track_json`,
}

const readerCache = new Map<string, FoxgloveReader>()
const writerCache = new Map<string, FoxgloveWriter>()

function defsFor(typeName: string) {
  const text = SCHEMAS[typeName]
  if (text === undefined) {
    throw new Error(`no CDR schema for '${typeName}'`)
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
