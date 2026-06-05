#pragma once

namespace dv_path_follower
{

struct ControlCommand
{
  double throttle{0.0};
  double steering{0.0};
  double brake{0.0};
};

class LongitudinalController
{
public:
  LongitudinalController();

  // Compute throttle/brake from speed error.
  // Positive u = throttle, negative u = brake (after deadband).
  ControlCommand computeControl(double target_speed_mps,
                                double current_speed_mps, double dt);
  ControlCommand computeControl(double target_speed_mps,
                                double current_speed_mps, double dt,
                                double throttle_kp, double throttle_ki,
                                double brake_kp, double brake_ki,
                                double max_throttle, double max_brake);

  void reset();

  // Parameter setters
  void setThrottleGains(double kp, double ki);
  void setBrakeGains(double kp, double ki);
  void setIMax(double i_max);
  void setBrakeDeadband(double deadband);
  void setMaxActuators(double max_throttle, double max_brake);

  // Telemetry getters
  double getLastSpeedError() const { return last_speed_error_; }
  double getIntegratorState() const { return integ_; }
  bool getLastSaturated() const { return last_saturated_; }

private:
  double throttle_kp_{0.30};
  double throttle_ki_{0.10};
  double brake_kp_{0.50};
  double brake_ki_{0.10};
  double i_max_{1.0};
  double brake_deadband_{0.20};
  double max_throttle_{0.35};
  double max_brake_{1.0};

  double integ_{0.0};
  double last_speed_error_{0.0};
  bool last_saturated_{false};
};

}  // namespace dv_path_follower
