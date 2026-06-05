#pragma once

#include <map>
#include <string>
#include <vector>

namespace dv_path_follower
{

struct SegmentOverrideSet
{
  double s0{0.0};
  double s1{0.0};
  std::string name;
  std::map<std::string, double> parameters;
};

struct EffectiveControlParams
{
  double target_speed_mps{3.0};
  double ld_velocity_ratio{2.4};
  double ld_lateral_error_ratio{3.6};
  double ld_curvature_ratio{120.0};
  double throttle_kp{0.30};
  double throttle_ki{0.10};
  double brake_kp{0.50};
  double brake_ki{0.10};
  double max_throttle{0.35};
  double max_brake{1.0};
  double max_steer_rad{0.6};
};

bool is_segment_override_parameter(const std::string & name);

bool validate_segment_override_value(
  const std::string & name, double value, double vehicle_max_steer_angle,
  std::string & reason);

bool parse_segment_overrides_json(
  const std::string & json, double vehicle_max_steer_angle,
  std::vector<SegmentOverrideSet> & out, std::string & reason);

const SegmentOverrideSet * find_segment_containing(
  const std::vector<SegmentOverrideSet> & segments, double s);

EffectiveControlParams apply_segment_override(
  EffectiveControlParams params, const SegmentOverrideSet * active);

}  // namespace dv_path_follower
