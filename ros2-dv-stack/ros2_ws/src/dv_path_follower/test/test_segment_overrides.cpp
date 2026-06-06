#include "dv_path_follower/segment_overrides.hpp"

#include <gtest/gtest.h>

using namespace dv_path_follower;

TEST(SegmentOverrides, ValidJsonIsAcceptedAndParsed)
{
  std::vector<SegmentOverrideSet> parsed;
  std::string reason;

  const bool ok = parse_segment_overrides_json(
    R"([{"s0":0.1,"s1":0.2,"name":"corner","parameters":{"target_speed_mps":2.5,"max_brake":0.8}}])",
    0.6, parsed, reason);

  ASSERT_TRUE(ok) << reason;
  ASSERT_EQ(parsed.size(), 1U);
  EXPECT_DOUBLE_EQ(parsed[0].s0, 0.1);
  EXPECT_DOUBLE_EQ(parsed[0].s1, 0.2);
  EXPECT_EQ(parsed[0].name, "corner");
  EXPECT_DOUBLE_EQ(parsed[0].parameters["target_speed_mps"], 2.5);
  EXPECT_DOUBLE_EQ(parsed[0].parameters["max_brake"], 0.8);
}

TEST(SegmentOverrides, MalformedJsonIsRejected)
{
  std::vector<SegmentOverrideSet> parsed;
  std::string reason;

  EXPECT_FALSE(parse_segment_overrides_json("[", 0.6, parsed, reason));
  EXPECT_FALSE(reason.empty());
}

TEST(SegmentOverrides, UnsafeParamIsRejected)
{
  std::vector<SegmentOverrideSet> parsed;
  std::string reason;

  EXPECT_FALSE(parse_segment_overrides_json(
    R"([{"s0":0.1,"s1":0.2,"name":"corner","parameters":{"control_rate_hz":100.0}}])",
    0.6, parsed, reason));
  EXPECT_NE(reason.find("schema validation failed"), std::string::npos);
}

TEST(SegmentOverrides, UnknownSegmentFieldIsRejected)
{
  std::vector<SegmentOverrideSet> parsed;
  std::string reason;

  EXPECT_FALSE(parse_segment_overrides_json(
    R"([{"s0":0.1,"s1":0.2,"name":"corner","color":"red","parameters":{}}])",
    0.6, parsed, reason));
  EXPECT_NE(reason.find("schema validation failed"), std::string::npos);
}

TEST(SegmentOverrides, MissingRequiredFieldIsRejected)
{
  std::vector<SegmentOverrideSet> parsed;
  std::string reason;

  EXPECT_FALSE(parse_segment_overrides_json(
    R"([{"s0":0.1,"s1":0.2,"name":"corner"}])",
    0.6, parsed, reason));
  EXPECT_NE(reason.find("schema validation failed"), std::string::npos);
}

TEST(SegmentOverrides, RangeValidationRejectsInvalidAllowedValues)
{
  std::vector<SegmentOverrideSet> parsed;
  std::string reason;

  EXPECT_FALSE(parse_segment_overrides_json(
    R"([{"s0":0.1,"s1":0.2,"name":"corner","parameters":{"max_throttle":1.2}}])",
    0.6, parsed, reason));
  EXPECT_NE(reason.find("schema validation failed"), std::string::npos);

  EXPECT_FALSE(parse_segment_overrides_json(
    R"([{"s0":0.1,"s1":0.2,"name":"corner","parameters":{"max_steer_rad":0.7}}])",
    0.6, parsed, reason));
  EXPECT_NE(reason.find("max_steer_rad"), std::string::npos);
}

TEST(SegmentOverrides, EffectiveParamsFallBackToGlobalsOutsideSegments)
{
  EffectiveControlParams globals;
  globals.target_speed_mps = 3.0;

  std::vector<SegmentOverrideSet> segments = {
    {0.2, 0.4, "corner", {{"target_speed_mps", 1.5}}},
  };

  const SegmentOverrideSet * active = find_segment_containing(segments, 0.6);
  EffectiveControlParams effective = apply_segment_override(globals, active);
  EXPECT_DOUBLE_EQ(effective.target_speed_mps, 3.0);
}

TEST(SegmentOverrides, ActiveOverrideAppliesValues)
{
  EffectiveControlParams globals;
  globals.target_speed_mps = 3.0;
  globals.max_throttle = 0.35;

  std::vector<SegmentOverrideSet> segments = {
    {0.2, 0.4, "corner", {{"target_speed_mps", 1.5}, {"max_throttle", 0.2}}},
  };

  const SegmentOverrideSet * active = find_segment_containing(segments, 0.3);
  EffectiveControlParams effective = apply_segment_override(globals, active);
  EXPECT_DOUBLE_EQ(effective.target_speed_mps, 1.5);
  EXPECT_DOUBLE_EQ(effective.max_throttle, 0.2);
}

TEST(SegmentOverrides, WrapAroundSegmentLookup)
{
  std::vector<SegmentOverrideSet> segments = {
    {0.8, 0.2, "start_finish", {{"target_speed_mps", 2.0}}},
  };

  EXPECT_NE(find_segment_containing(segments, 0.9), nullptr);
  EXPECT_NE(find_segment_containing(segments, 0.1), nullptr);
  EXPECT_EQ(find_segment_containing(segments, 0.5), nullptr);
}
