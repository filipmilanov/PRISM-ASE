#include "dv_path_follower/pure_pursuit.hpp"

#include <gtest/gtest.h>

using namespace dv_path_follower;

Trajectory make_straight_trajectory(double len, double ds, double speed)
{
  Trajectory traj;
  int n = static_cast<int>(len / ds);
  for (int i = 0; i <= n; ++i) {
    TrajectoryPoint tp;
    tp.x = i * ds;
    tp.y = 0.0;
    tp.z = 0.0;
    tp.yaw = 0.0;
    tp.longitudinal_velocity_mps = speed;
    tp.arc_length_from_start = i * ds;
    traj.push_back(tp);
  }
  return traj;
}

TEST(PurePursuit, StraightLineZeroSteering)
{
  PurePursuit pp;
  pp.setWheelBase(1.55);
  pp.setLookaheadGains(1.0, 0.0, 0.0);  // LD = speed
  pp.setLookaheadBounds(0.5, 100.0);     // Wide bounds

  auto traj = make_straight_trajectory(100.0, 0.5, 3.0);
  pp.setTrajectory(traj);
  ASSERT_TRUE(pp.hasTrajectory());

  // Vehicle on path, facing forward
  double delta = pp.computeSteering(5.0, 0.0, 0.0, 3.0);
  EXPECT_NEAR(delta, 0.0, 0.02);
}

TEST(PurePursuit, OffsetProducesCorrectingSteering)
{
  PurePursuit pp;
  pp.setWheelBase(1.55);
  pp.setLookaheadGains(1.0, 0.0, 0.0);
  pp.setLookaheadBounds(0.5, 100.0);

  auto traj = make_straight_trajectory(100.0, 0.5, 3.0);
  pp.setTrajectory(traj);

  // Vehicle offset to the left of path should produce a right-turn geometric
  // steering angle. The ROS/FSDS command mapping inverts this later because
  // FSDS ControlCommand uses +1 for right.
  double delta = pp.computeSteering(5.0, 1.0, 0.0, 3.0);
  EXPECT_LT(delta, 0.0);
}
