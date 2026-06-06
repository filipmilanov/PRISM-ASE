#include "dv_path_follower/longitudinal_controller.hpp"

#include <algorithm>
#include <cmath>

namespace dv_path_follower
{

LongitudinalController::LongitudinalController() = default;

ControlCommand LongitudinalController::computeControl(
    double target_speed_mps, double current_speed_mps, double dt)
{
  return computeControl(
    target_speed_mps, current_speed_mps, dt,
    throttle_kp_, throttle_ki_, brake_kp_, brake_ki_, max_throttle_, max_brake_);
}

ControlCommand LongitudinalController::computeControl(
    double target_speed_mps, double current_speed_mps, double dt,
    double throttle_kp, double throttle_ki, double brake_kp, double brake_ki,
    double max_throttle, double max_brake)
{
  ControlCommand cmd;

  // NaN guard: if any input is non-finite, reset integrator and return zero actuation
  if (!std::isfinite(target_speed_mps) || !std::isfinite(current_speed_mps) ||
      !std::isfinite(dt) || dt <= 0.0) {
    reset();
    cmd.throttle = 0.0;
    cmd.steering = 0.0;
    cmd.brake = 0.0;
    return cmd;
  }

  double e = target_speed_mps - current_speed_mps;
  last_speed_error_ = e;

  double kp = (e >= 0.0) ? throttle_kp : brake_kp;
  double ki = (e >= 0.0) ? throttle_ki : brake_ki;

  double u_raw = kp * e + ki * integ_;

  // Anti-windup: only freeze the integrator if it would increase
  // the error further in the direction of saturation.
  // The integrator is frozen when:
  //   - error > 0 (should accelerate) AND u_raw > max_throttle_ (already saturating throttle)
  //   - error < 0 (should brake)     AND -u_raw > max_brake_ (already saturating brake)
  bool saturated = false;
  if (e > 0.0 && u_raw > max_throttle) {
    saturated = true;
  } else if (e < 0.0 && -u_raw > max_brake) {
    saturated = true;
  }

  last_saturated_ = saturated;

  if (!saturated) {
    integ_ += e * dt;
  }

  integ_ = std::clamp(integ_, -i_max_, i_max_);
  if (!std::isfinite(integ_)) {
    integ_ = 0.0;
  }

  double u = kp * e + ki * integ_;

  if (u >= 0.0) {
    cmd.throttle = std::clamp(u, 0.0, max_throttle);
    cmd.brake = 0.0;
  } else {
    double abs_e = (e < 0.0) ? -e : e;
    if (abs_e < brake_deadband_) {
      cmd.throttle = 0.0;
      cmd.brake = 0.0;
    } else {
      cmd.throttle = 0.0;
      cmd.brake = std::clamp(-u, 0.0, max_brake);
    }
  }

  return cmd;
}

void LongitudinalController::reset()
{
  integ_ = 0.0;
}

void LongitudinalController::setThrottleGains(double kp, double ki)
{
  throttle_kp_ = kp;
  throttle_ki_ = ki;
}

void LongitudinalController::setBrakeGains(double kp, double ki)
{
  brake_kp_ = kp;
  brake_ki_ = ki;
}

void LongitudinalController::setIMax(double i_max)
{
  i_max_ = i_max;
  integ_ = std::clamp(integ_, -i_max_, i_max_);
}

void LongitudinalController::setBrakeDeadband(double deadband)
{
  brake_deadband_ = deadband;
}

void LongitudinalController::setMaxActuators(double max_throttle, double max_brake)
{
  max_throttle_ = max_throttle;
  max_brake_ = max_brake;
}

}  // namespace dv_path_follower
