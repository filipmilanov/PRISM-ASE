cmake_minimum_required(VERSION 3.8)
project(sim_control)

find_package(ament_cmake REQUIRED)
find_package(rosidl_default_generators REQUIRED)

rosidl_generate_interfaces(${PROJECT_NAME}
  "srv/PauseSimulation.srv"
  "srv/ResetSimulation.srv"
  "srv/LoadTrack.srv"
  "srv/LoadRandomTrack.srv"
  "srv/ValidateTrack.srv"
)

ament_export_dependencies(rosidl_default_runtime)

# The Python node is a standalone script — installed where `ros2 run` can find
# it. It imports `sim_control.srv` from the rosidl-generated Python package on
# sys.path; no separate Python package install is needed for this script.
install(
  PROGRAMS sim_control/fsds_control_node.py
  DESTINATION lib/${PROJECT_NAME}
)

ament_package()
