#include "dv_path_follower/segment_overrides.hpp"

#include <nlohmann/json-schema.hpp>
#include <nlohmann/json.hpp>

#include <cmath>
#include <cstdlib>
#include <fstream>
#include <set>
#include <stdexcept>
#include <string>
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

std::string schema_path()
{
  if (const char * env_path = std::getenv("DV_PATH_FOLLOWER_SEGMENT_OVERRIDES_SCHEMA")) {
    if (env_path[0] != '\0') {
      return env_path;
    }
  }
#ifdef DV_PATH_FOLLOWER_SOURCE_SCHEMA_DIR
  {
    const std::string source_path =
      std::string(DV_PATH_FOLLOWER_SOURCE_SCHEMA_DIR) + "/segment-overrides.schema.json";
    std::ifstream source_schema(source_path);
    if (source_schema.good()) {
      return source_path;
    }
  }
#endif
  return "/opt/dv/schemas/segment-overrides.schema.json";
}

nlohmann::json read_json_file(const std::string & path)
{
  std::ifstream input(path);
  if (!input) {
    throw std::runtime_error("unable to open " + path);
  }
  return nlohmann::json::parse(input);
}

bool validate_segment_overrides_schema(const nlohmann::json & document, std::string & reason)
{
  try {
    const nlohmann::json schema = read_json_file(schema_path());
    nlohmann::json_schema::json_validator validator(schema);
    validator.validate(document);
    return true;
  } catch (const std::exception & ex) {
    reason = std::string("segment_overrides_json schema validation failed: ") + ex.what();
    return false;
  }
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
  nlohmann::json root;
  try {
    root = nlohmann::json::parse(json);
  } catch (const nlohmann::json::parse_error & ex) {
    reason = std::string("segment_overrides_json is malformed: ") + ex.what();
    return false;
  }

  if (!validate_segment_overrides_schema(root, reason)) {
    return false;
  }

  std::vector<SegmentOverrideSet> parsed;
  std::set<std::string> names;
  for (const auto & segment_node : root) {
    SegmentOverrideSet segment;
    segment.s0 = segment_node.at("s0").get<double>();
    segment.s1 = segment_node.at("s1").get<double>();
    if (segment.s0 == segment.s1) {
      reason = "s0 and s1 must not be equal";
      return false;
    }

    segment.name = segment_node.at("name").get<std::string>();
    if (!names.insert(segment.name).second) {
      reason = "duplicate segment name: " + segment.name;
      return false;
    }

    const auto & params_node = segment_node.at("parameters");
    for (const auto & entry : params_node.items()) {
      const std::string param_name = entry.key();
      const double value = entry.value().get<double>();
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
