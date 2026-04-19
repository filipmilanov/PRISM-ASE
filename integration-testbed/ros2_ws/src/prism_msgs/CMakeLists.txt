cmake_minimum_required(VERSION 3.8)
project(prism_msgs)

if(CMAKE_COMPILER_IS_GNUCXX OR CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  add_compile_options(-Wall -Wextra -Wpedantic)
endif()

find_package(ament_cmake REQUIRED)
find_package(geometry_msgs REQUIRED)
find_package(nav_msgs REQUIRED)
find_package(rcl_interfaces REQUIRED)
find_package(rosidl_default_generators REQUIRED)
find_package(std_msgs REQUIRED)

rosidl_generate_interfaces(${PROJECT_NAME}
  "msg/Cone.msg"
  "msg/ConeArray.msg"
  "msg/CarState.msg"
  "srv/GetParameters.srv"
  "srv/SetParameters.srv"
  "srv/DescribeParameters.srv"
  DEPENDENCIES geometry_msgs nav_msgs rcl_interfaces std_msgs
)

ament_export_dependencies(rosidl_default_runtime)

ament_package()
