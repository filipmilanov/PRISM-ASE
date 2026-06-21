cmake_minimum_required(VERSION 3.18)
project(fsds_ros2_bridge)

# Resolves to /opt/fsds/AirSim inside the ros-bridge Docker image, where the
# Dockerfile copies the full AirSim tree from third_party/fsds-lfs-assets/AirSim
# (cmake/, external/rpclib, AirLib/{include,src,deps/eigen3}, etc.)
set(AIRSIM_ROOT ${CMAKE_CURRENT_SOURCE_DIR}/../../../AirSim)

add_subdirectory("${AIRSIM_ROOT}/cmake/rpclib_wrapper" rpclib_wrapper)
add_subdirectory("${AIRSIM_ROOT}/cmake/AirLib" AirLib)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} -std=c++17 -pthread")

set(RPC_LIB_INCLUDES "${AIRSIM_ROOT}/external/rpclib/include")
set(RPC_LIB rpc)
message(STATUS "AIRSIM_ROOT=${AIRSIM_ROOT}")
message(STATUS "RPC_LIB_INCLUDES=${RPC_LIB_INCLUDES}")

# find dependencies
find_package(ament_cmake_auto REQUIRED)
ament_auto_find_build_dependencies()

find_package(OpenCV REQUIRED)
include_directories(${OpenCV_INCLUDE_DIRS})

find_package(yaml-cpp REQUIRED)

find_package(PkgConfig REQUIRED)
pkg_check_modules(libcurl REQUIRED libcurl)

include_directories(
  include
  ${AIRSIM_ROOT}/AirLib/deps/eigen3
  ${AIRSIM_ROOT}/AirLib/include
  ${RPC_LIB_INCLUDES}
)

ament_auto_add_library(airsim_ros src/airsim_ros_wrapper.cpp)
target_link_libraries(airsim_ros yaml-cpp AirLib)

ament_auto_add_executable(fsds_ros2_bridge src/fsds_ros2_bridge.cpp)
target_link_libraries(fsds_ros2_bridge airsim_ros AirLib ${libcurl_LIBRARIES})

ament_auto_add_executable(fsds_ros2_bridge_camera src/fsds_ros2_bridge_camera.cpp)
target_link_libraries(fsds_ros2_bridge_camera AirLib ${OpenCV_LIBS})

ament_auto_package()
