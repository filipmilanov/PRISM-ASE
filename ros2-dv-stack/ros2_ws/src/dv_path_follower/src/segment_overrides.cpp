#include "dv_path_follower/segment_overrides.hpp"

#include <yaml-cpp/yaml.h>

#include <cmath>
#include <set>
#include <utility>

namespace dv_path_follower
{
namespace
{

const std::set<std::string> kAllowedParams = {
  "target_speed_mps",
  "ld_velocity_ratio",
  "ld_lateral_error_ratio",
  "ld_curvature_ratio",
  "throttle_kp",
  "throttle_ki",
  "brake_kp",
  "brake_ki",
  "max_throttle",
  "max_brake",
  "max_steer_rad",
};

bool read_finite_double(const YAML::Node & node, const std::string & field, double & out,
                        std::string & reason)
{
  if (!node[field] || !node[field].IsScalar()) {
    reason = field + " must be a number";
    return false;
  }
  try {
    out = node[field].as<double>();
  } catch (const YAML::Exception &) {
    reason = field + " must be a number";
    return false;
  }
  if (!std::isfinite(out)) {
    reason = field + " must be finite";
    return false;
  }
  return true;
}

}  // namespace

bool is_segment_override_parameter(const std::string & name)
{
  return kAllowedParams.count(name) > 0;
}

bool validate_segment_override_value(
  const std::string & name, double value, double vehicle_max_steer_angle,
  std::string & reason)
{
  if (!std::isfinite(value)) {
    reason = name + " must be finite";
    return false;
  }
  if (!is_segment_override_parameter(name)) {
    reason = "unknown or unsafe segment override parameter: " + name;
    return false;
  }
  if (name == "max_throttle" || name == "max_brake") {
    if (value < 0.0 || value > 1.0) {
      reason = name + " must be in [0, 1]";
      return false;
    }
  } else if (name == "max_steer_rad") {
    if (value <= 0.0 || value > vehicle_max_steer_angle) {
      reason = "max_steer_rad must be > 0 and <= max_steer_angle ("
        + std::to_string(vehicle_max_steer_angle) + ")";
      return false;
    }
  } else if (value < 0.0) {
    reason = name + " must be >= 0";
    return false;
  }
  return true;
}

bool parse_segment_overrides_json(
  const std::string & json, double vehicle_max_steer_angle,
  std::vector<SegmentOverrideSet> & out, std::string & reason)
{
  YAML::Node root;
  try {
    root = YAML::Load(json);
  } catch (const YAML::Exception & ex) {
    reason = std::string("segment_overrides_json is malformed: ") + ex.what();
    return false;
  }

  if (!root.IsSequence()) {
    reason = "segment_overrides_json must be an array";
    return false;
  }

  std::vector<SegmentOverrideSet> parsed;
  std::set<std::string> names;
  for (std::size_t i = 0; i < root.size(); ++i) {
    const YAML::Node segment_node = root[i];
    if (!segment_node.IsMap()) {
      reason = "segment override entries must be objects";
      return false;
    }

    SegmentOverrideSet segment;
    if (!read_finite_double(segment_node, "s0", segment.s0, reason) ||
        !read_finite_double(segment_node, "s1", segment.s1, reason)) {
      return false;
    }
    if (segment.s0 < 0.0 || segment.s0 >= 1.0 || segment.s1 < 0.0 || segment.s1 > 1.0 ||
        segment.s0 == segment.s1) {
      reason = "s0 must be in [0, 1), s1 must be in [0, 1], and they must not be equal";
      return false;
    }

    if (!segment_node["name"] || !segment_node["name"].IsScalar()) {
      reason = "segment name must be a string";
      return false;
    }
    segment.name = segment_node["name"].as<std::string>();
    if (segment.name.empty()) {
      reason = "segment name must not be empty";
      return false;
    }
    if (!names.insert(segment.name).second) {
      reason = "duplicate segment name: " + segment.name;
      return false;
    }

    const YAML::Node params_node = segment_node["parameters"];
    if (!params_node || !params_node.IsMap()) {
      reason = "segment parameters must be an object";
      return false;
    }
    for (const auto & entry : params_node) {
      const std::string param_name = entry.first.as<std::string>();
      if (!entry.second.IsScalar()) {
        reason = param_name + " must be a number";
        return false;
      }
      double value = 0.0;
      try {
        value = entry.second.as<double>();
      } catch (const YAML::Exception &) {
        reason = param_name + " must be a number";
        return false;
      }
      if (!validate_segment_override_value(param_name, value, vehicle_max_steer_angle, reason)) {
        return false;
      }
      segment.parameters[param_name] = value;
    }

    parsed.push_back(std::move(segment));
  }

  out = std::move(parsed);
  return true;
}

const SegmentOverrideSet * find_segment_containing(
  const std::vector<SegmentOverrideSet> & segments, double s)
{
  if (!std::isfinite(s)) {
    return nullptr;
  }
  s = s - std::floor(s);
  for (const auto & segment : segments) {
    const bool contains = segment.s0 < segment.s1
      ? (s >= segment.s0 && s < segment.s1)
      : (s >= segment.s0 || s < segment.s1);
    if (contains) {
      return &segment;
    }
  }
  return nullptr;
}

EffectiveControlParams apply_segment_override(
  EffectiveControlParams params, const SegmentOverrideSet * active)
{
  if (!active) {
    return params;
  }
  for (const auto & [name, value] : active->parameters) {
    if (name == "target_speed_mps") params.target_speed_mps = value;
    else if (name == "ld_velocity_ratio") params.ld_velocity_ratio = value;
    else if (name == "ld_lateral_error_ratio") params.ld_lateral_error_ratio = value;
    else if (name == "ld_curvature_ratio") params.ld_curvature_ratio = value;
    else if (name == "throttle_kp") params.throttle_kp = value;
    else if (name == "throttle_ki") params.throttle_ki = value;
    else if (name == "brake_kp") params.brake_kp = value;
    else if (name == "brake_ki") params.brake_ki = value;
    else if (name == "max_throttle") params.max_throttle = value;
    else if (name == "max_brake") params.max_brake = value;
    else if (name == "max_steer_rad") params.max_steer_rad = value;
  }
  return params;
}

}  // namespace dv_path_follower
