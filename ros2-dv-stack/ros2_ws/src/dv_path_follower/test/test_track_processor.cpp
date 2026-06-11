#include "dv_path_follower/track_processor.hpp"

#include <gtest/gtest.h>

#include <cmath>
#include <limits>
#include <vector>

using namespace dv_path_follower;

namespace
{

geometry_msgs::msg::Point point(double x, double y, double z = 0.0)
{
  geometry_msgs::msg::Point p;
  p.x = x;
  p.y = y;
  p.z = z;
  return p;
}

std::vector<geometry_msgs::msg::Point> square()
{
  return {
    point(0.0, 0.0),
    point(1.0, 0.0),
    point(1.0, 1.0),
    point(0.0, 0.0),
  };
}

}  // namespace

TEST(TrackProcessor, ValidClosedPolylineIsAccepted)
{
  EXPECT_EQ(
    validate_closed_polyline("fsds/map", square()),
    TrackValidationResult::OK);
}

TEST(TrackProcessor, ClosedPolylineRequiresMapFrame)
{
  EXPECT_EQ(
    validate_closed_polyline("map", square()),
    TrackValidationResult::WRONG_FRAME_ID);
}

TEST(TrackProcessor, ClosedPolylineRequiresAtLeastFourPoints)
{
  const std::vector<geometry_msgs::msg::Point> points = {
    point(0.0, 0.0),
    point(1.0, 0.0),
    point(0.0, 0.0),
  };

  EXPECT_EQ(
    validate_closed_polyline("fsds/map", points),
    TrackValidationResult::TOO_FEW_POINTS);
}

TEST(TrackProcessor, ClosedPolylineRejectsNonFiniteCoordinates)
{
  auto points = square();
  points[1].x = std::numeric_limits<double>::quiet_NaN();

  EXPECT_EQ(
    validate_closed_polyline("fsds/map", points),
    TrackValidationResult::NON_FINITE_COORDINATES);
}

TEST(TrackProcessor, ClosedPolylineRequiresClosure)
{
  auto points = square();
  points.back().x = 0.1;

  EXPECT_EQ(
    validate_closed_polyline("fsds/map", points),
    TrackValidationResult::NOT_CLOSED);
}

TEST(TrackProcessor, ClosedPolylineLengthUsesAllSegments)
{
  EXPECT_DOUBLE_EQ(closed_polyline_length(square()), 1.0 + std::sqrt(2.0) + 1.0);
}

TEST(TrackProcessor, CenterlineTrajectoryAliasMatchesClosedPolylineTrajectory)
{
  const auto points = square();
  const auto from_centerline = centerline_to_trajectory(points, 0.25, 3.0);
  const auto from_polyline = closed_polyline_to_trajectory(points, 0.25, 3.0);

  ASSERT_EQ(from_centerline.size(), from_polyline.size());
  ASSERT_FALSE(from_centerline.empty());
  EXPECT_DOUBLE_EQ(from_centerline.front().x, from_polyline.front().x);
  EXPECT_DOUBLE_EQ(from_centerline.front().y, from_polyline.front().y);
}
