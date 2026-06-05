#include "dv_path_follower/longitudinal_controller.hpp"

#include <gtest/gtest.h>

using namespace dv_path_follower;

TEST(LongitudinalController, ZeroErrorProducesNoActuation)
{
  LongitudinalController ctrl;
  auto cmd = ctrl.computeControl(5.0, 5.0, 0.02);
  EXPECT_DOUBLE_EQ(cmd.throttle, 0.0);
  EXPECT_DOUBLE_EQ(cmd.brake, 0.0);
}

TEST(LongitudinalController, PositiveErrorProducesThrottle)
{
  LongitudinalController ctrl;
  ctrl.setThrottleGains(1.0, 0.0);
  ctrl.setIMax(100.0);
  ctrl.setMaxActuators(1.0, 1.0);

  // With kp=1.0, e=1.0 -> u=1.0 throttle
  auto cmd = ctrl.computeControl(6.0, 5.0, 0.02);
  EXPECT_GT(cmd.throttle, 0.0);
  EXPECT_DOUBLE_EQ(cmd.brake, 0.0);
}

TEST(LongitudinalController, NegativeErrorProducesBrake)
{
  LongitudinalController ctrl;
  ctrl.setBrakeGains(1.0, 0.0);
  ctrl.setIMax(100.0);
  ctrl.setMaxActuators(1.0, 1.0);
  ctrl.setBrakeDeadband(0.0);  // No deadband for this test

  auto cmd = ctrl.computeControl(4.0, 5.0, 0.02);
  EXPECT_GT(cmd.brake, 0.0);
  EXPECT_DOUBLE_EQ(cmd.throttle, 0.0);
}

TEST(LongitudinalController, BrakeDeadbandSuppressesSmallError)
{
  LongitudinalController ctrl;
  ctrl.setBrakeGains(1.0, 0.0);
  ctrl.setIMax(100.0);
  ctrl.setMaxActuators(1.0, 1.0);
  ctrl.setBrakeDeadband(0.5);

  // Error = -0.2, abs < 0.5 deadband -> coast
  auto cmd = ctrl.computeControl(5.0, 5.2, 0.02);
  EXPECT_DOUBLE_EQ(cmd.throttle, 0.0);
  EXPECT_DOUBLE_EQ(cmd.brake, 0.0);
}

TEST(LongitudinalController, ResetClearsIntegrator)
{
  LongitudinalController ctrl;
  ctrl.setThrottleGains(0.0, 1.0);  // Pure integrator
  ctrl.setIMax(100.0);
  ctrl.setMaxActuators(1.0, 1.0);

  // Accumulate some integral
  ctrl.computeControl(10.0, 0.0, 0.1);
  ctrl.computeControl(10.0, 0.0, 0.1);

  ctrl.reset();

  // After reset, only proportional term active
  ctrl.setThrottleGains(1.0, 0.0);
  auto cmd = ctrl.computeControl(6.0, 5.0, 0.02);
  EXPECT_DOUBLE_EQ(cmd.throttle, 1.0);
}

TEST(LongitudinalController, AntiWindupFreezesIntegratorAtSaturation)
{
  LongitudinalController ctrl;
  ctrl.setThrottleGains(0.0, 10.0);  // Pure integrator, high gain
  ctrl.setIMax(2.0);                  // Clamp at 2.0
  ctrl.setMaxActuators(1.0, 1.0);    // Saturate at 1.0

  // u = 0 + 10*integ, saturates at 1.0 when integ >= 0.1
  // Each tick: integ += e*dt = 0.5 * 0.02 = 0.01
  // After ~10 ticks integ = 0.1, u = 1.0
  for (int i = 0; i < 20; ++i) {
    ctrl.computeControl(5.5, 5.0, 0.02);
  }

  // Integ should be frozen near 0.1 (not at i_max = 2.0)
  // Verify by changing gains to read out integrator state indirectly
  ctrl.setThrottleGains(0.0, 1.0);
  ctrl.setIMax(0.2);
  ctrl.setMaxActuators(1.0, 1.0);
  auto cmd = ctrl.computeControl(5.5, 5.0, 0.02);
  // If integ was frozen near 0.1, u = 1.0 * 0.11 ≈ 0.11
  EXPECT_NEAR(cmd.throttle, 0.11, 0.04);
}

TEST(LongitudinalController, ClampedOutput)
{
  LongitudinalController ctrl;
  ctrl.setThrottleGains(10.0, 0.0);  // Very high gain
  ctrl.setMaxActuators(0.35, 1.0);

  auto cmd = ctrl.computeControl(100.0, 0.0, 0.02);
  EXPECT_DOUBLE_EQ(cmd.throttle, 0.35);  // Clamped to max
  EXPECT_DOUBLE_EQ(cmd.brake, 0.0);
}
