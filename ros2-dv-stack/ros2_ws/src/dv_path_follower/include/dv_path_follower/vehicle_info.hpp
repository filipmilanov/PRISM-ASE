#pragma once

#include <string>

namespace dv_path_follower
{

struct VehicleInfo
{
  double wheel_radius{0.180};
  double wheel_width{0.150};
  double wheel_base{1.550};
  double wheel_tread{1.200};
  double front_overhang{0.125};
  double rear_overhang{0.125};
  double left_overhang{0.000};
  double right_overhang{0.000};
  double vehicle_height{0.500};
  double max_steer_angle{0.698};
};

VehicleInfo load_vehicle_info(const std::string & yaml_path);

}  // namespace dv_path_follower
