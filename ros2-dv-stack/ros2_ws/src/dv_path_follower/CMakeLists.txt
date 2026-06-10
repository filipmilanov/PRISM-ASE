cmake_minimum_required(VERSION 3.8)
project(dv_path_follower)

if(NOT CMAKE_CXX_STANDARD)
  set(CMAKE_CXX_STANDARD 17)
endif()

if(CMAKE_COMPILER_IS_GNUCXX OR CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  add_compile_options(-Wall -Wextra -Wpedantic)
endif()

find_package(ament_cmake REQUIRED)
find_package(rclcpp REQUIRED)
find_package(nav_msgs REQUIRED)
find_package(fs_msgs REQUIRED)
find_package(geometry_msgs REQUIRED)
find_package(std_msgs REQUIRED)
find_package(tf2 REQUIRED)
find_package(tf2_geometry_msgs REQUIRED)
find_package(yaml-cpp REQUIRED)
find_package(nlohmann_json REQUIRED)

set(JSON_VALIDATOR_INSTALL OFF CACHE BOOL "" FORCE)
set(JSON_VALIDATOR_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(JSON_VALIDATOR_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(JSON_VALIDATOR_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
add_subdirectory(
  ${CMAKE_CURRENT_SOURCE_DIR}/../../../third_party/json-schema-validator
  ${CMAKE_CURRENT_BINARY_DIR}/json-schema-validator
)

set(DV_PATH_FOLLOWER_SOURCES
  src/dv_path_follower_node.cpp
  src/track_processor.cpp
  src/pure_pursuit.cpp
  src/longitudinal_controller.cpp
  src/segment_overrides.cpp
  src/vehicle_info.cpp
)

add_library(dv_path_follower_lib SHARED ${DV_PATH_FOLLOWER_SOURCES})

target_include_directories(dv_path_follower_lib
  PUBLIC
    $<BUILD_INTERFACE:${CMAKE_CURRENT_SOURCE_DIR}/include>
    $<INSTALL_INTERFACE:include>
)

target_compile_definitions(dv_path_follower_lib
  PRIVATE
    DV_PATH_FOLLOWER_SOURCE_SCHEMA_DIR="${CMAKE_CURRENT_SOURCE_DIR}/../../../schemas"
)

ament_target_dependencies(dv_path_follower_lib
  rclcpp
  nav_msgs
  fs_msgs
  geometry_msgs
  std_msgs
  tf2
  tf2_geometry_msgs
  yaml-cpp
)

target_link_libraries(
  dv_path_follower_lib
  yaml-cpp
  nlohmann_json::nlohmann_json
  nlohmann_json_schema_validator::validator
)

add_executable(dv_path_follower_node
  src/main.cpp
)

target_link_libraries(dv_path_follower_node dv_path_follower_lib yaml-cpp)

install(TARGETS
  dv_path_follower_lib
  dv_path_follower_node
  ARCHIVE DESTINATION lib
  LIBRARY DESTINATION lib
  RUNTIME DESTINATION lib/${PROJECT_NAME}
)

install(DIRECTORY
  config/
  DESTINATION share/${PROJECT_NAME}/config
)

install(DIRECTORY
  include/
  DESTINATION include
)

if(BUILD_TESTING)
  find_package(ament_cmake_gtest REQUIRED)

  ament_add_gtest(test_pure_pursuit test/test_pure_pursuit.cpp)
  target_link_libraries(test_pure_pursuit dv_path_follower_lib)

  ament_add_gtest(test_longitudinal_controller test/test_longitudinal_controller.cpp)
  target_link_libraries(test_longitudinal_controller dv_path_follower_lib)

  ament_add_gtest(test_segment_overrides test/test_segment_overrides.cpp)
  target_link_libraries(test_segment_overrides dv_path_follower_lib)

  ament_add_gtest(test_track_processor test/test_track_processor.cpp)
  target_link_libraries(test_track_processor dv_path_follower_lib)
endif()

ament_package()
