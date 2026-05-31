#include "dv_path_follower/vehicle_info.hpp"

#include <yaml-cpp/yaml.h>

#include <stdexcept>

namespace dv_path_follower
{

VehicleInfo load_vehicle_info(const std::string & yaml_path)
{
  YAML::Node config = YAML::LoadFile(yaml_path);
  VehicleInfo info;

  // Navigate to the "/**" namespace node
  auto ns = config["/**"];
  if (!ns || !ns["ros__parameters"]) {
    throw std::runtime_error("Missing '/**/ros__parameters' in vehicle info YAML");
  }
  auto p = ns["ros__parameters"];

  info.wheel_radius    = p["wheel_radius"].as<double>(0.180);
  info.wheel_width     = p["wheel_width"].as<double>(0.150);
  info.wheel_base      = p["wheel_base"].as<double>(1.550);
  info.wheel_tread     = p["wheel_tread"].as<double>(1.200);
  info.front_overhang  = p["front_overhang"].as<double>(0.125);
  info.rear_overhang   = p["rear_overhang"].as<double>(0.125);
  info.left_overhang   = p["left_overhang"].as<double>(0.000);
  info.right_overhang  = p["right_overhang"].as<double>(0.000);
  info.vehicle_height  = p["vehicle_height"].as<double>(0.500);
  info.max_steer_angle = p["max_steer_angle"].as<double>(0.698);

  return info;
}

}  // namespace dv_path_follower
