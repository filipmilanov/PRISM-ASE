cmake_minimum_required(VERSION 3.8)
project(fs_msgs)

find_package(ament_cmake REQUIRED)
find_package(builtin_interfaces REQUIRED)
find_package(std_msgs REQUIRED)
find_package(geometry_msgs REQUIRED)
find_package(rosidl_default_generators REQUIRED)

set(msg_files
  msg/Cone.msg
  msg/ControlCommand.msg
  msg/ControllerProbe.msg
  msg/ExtraInfo.msg
  msg/FinishedSignal.msg
  msg/GoSignal.msg
  msg/Track.msg
  msg/WheelStates.msg
)

set(srv_files
  srv/GetRaceline.srv
  srv/GetRacelineOptimizerStatus.srv
  srv/GetSafetyStop.srv
  srv/OptimizeRaceline.srv
  srv/Reset.srv
  srv/SetSafetyStop.srv
  srv/SetRaceline.srv
)

rosidl_generate_interfaces(${PROJECT_NAME}
  ${msg_files}
  ${srv_files}
  DEPENDENCIES builtin_interfaces std_msgs geometry_msgs
)

ament_package()
