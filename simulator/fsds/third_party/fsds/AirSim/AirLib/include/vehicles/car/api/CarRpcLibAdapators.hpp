// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT License.

#ifndef air_CarRpcLibAdapators_hpp
#define air_CarRpcLibAdapators_hpp

#include "common/Common.hpp"
#include "common/CommonStructs.hpp"
#include "api/RpcLibAdapatorsBase.hpp"
#include "common/ImageCaptureBase.hpp"
#include "vehicles/car/api/CarApiBase.hpp"

#include "common/common_utils/WindowsApisCommonPre.hpp"
#include "rpc/msgpack.hpp"
#include "common/common_utils/WindowsApisCommonPost.hpp"

MSGPACK_ADD_ENUM(msr::airlib::CarApiBase::ConeColor);

namespace msr { namespace airlib_rpclib {

class CarRpcLibAdapators : public RpcLibAdapatorsBase {
public:
    struct CarControls {
        float throttle = 0;
        float steering = 0;
        float brake = 0;
        bool handbrake = false;
        bool is_manual_gear = false;
        int manual_gear = 0;
        bool gear_immediate = true;

        MSGPACK_DEFINE_MAP(throttle, steering, brake, handbrake, is_manual_gear, manual_gear, gear_immediate);

        CarControls()
        {}

        CarControls(const msr::airlib::CarApiBase::CarControls& s)
        {
            throttle = s.throttle;
            steering = s.steering;
            brake = s.brake;
            handbrake = s.handbrake;
            is_manual_gear = s.is_manual_gear;
            manual_gear = s.manual_gear;
            gear_immediate = s.gear_immediate;
        }
        msr::airlib::CarApiBase::CarControls to() const
        {
            return msr::airlib::CarApiBase::CarControls(throttle, steering, brake, handbrake,
                is_manual_gear, manual_gear, gear_immediate);
        }
    };

    struct CarState {
        float speed;
        int gear;
        float rpm;
        float maxrpm;
        bool handbrake;
        KinematicsState kinematics_estimated;
        uint64_t timestamp;

        MSGPACK_DEFINE_MAP(speed, gear, rpm, maxrpm, handbrake, kinematics_estimated, timestamp);

        CarState()
        {}

        CarState(const msr::airlib::CarApiBase::CarState& s)
        {
            speed = s.speed;
            gear = s.gear;
            rpm = s.rpm;
            maxrpm = s.maxrpm;
            handbrake = s.handbrake;
            timestamp = s.timestamp;
            kinematics_estimated = s.kinematics_estimated;
        }
        msr::airlib::CarApiBase::CarState to() const
        {
            return msr::airlib::CarApiBase::CarState(
                speed, gear, rpm, maxrpm, handbrake, kinematics_estimated.to(), timestamp);
        }
    };

    struct Cone {
        float starting_location_x = 0.0f;
        float starting_location_y = 0.0f;
        msr::airlib::CarApiBase::ConeColor color = msr::airlib::CarApiBase::ConeColor::Unknown;
        float position_x = 0.0f;
        float position_y = 0.0f;
        float position_z = 0.0f;
        float orientation_x = 0.0f;
        float orientation_y = 0.0f;
        float orientation_z = 0.0f;
        float orientation_w = 1.0f;
        MSGPACK_DEFINE_MAP(starting_location_x, starting_location_y, color,
            position_x, position_y, position_z,
            orientation_x, orientation_y, orientation_z, orientation_w);
    };

    struct Point2D {
        float x;
        float y;
        MSGPACK_DEFINE_MAP(x, y);
    };

    struct RefereeState {
        int doo_counter = 0;
        float laps = -1.0f;
        std::vector<Cone> cones;
        Point2D initial_position;

        MSGPACK_DEFINE_MAP(doo_counter, laps, cones, initial_position);

        RefereeState() {}
        RefereeState(const msr::airlib::CarApiBase::RefereeState& s) {
            doo_counter = s.doo_counter;
	        laps = s.laps;
            initial_position.x = s.car_start_location.x;
            initial_position.y = s.car_start_location.y;

            for (size_t i = 0; i < s.cones.size(); i++) {
                Cone cone;
                cone.starting_location_x = s.cones[i].starting_location.x;
                cone.starting_location_y = s.cones[i].starting_location.y;
                cone.color = s.cones[i].color;
                cone.position_x = s.cones[i].position_x;
                cone.position_y = s.cones[i].position_y;
                cone.position_z = s.cones[i].position_z;
                cone.orientation_x = s.cones[i].orientation_x;
                cone.orientation_y = s.cones[i].orientation_y;
                cone.orientation_z = s.cones[i].orientation_z;
                cone.orientation_w = s.cones[i].orientation_w;
                cones.push_back(cone);
            }
        }

        msr::airlib::CarApiBase::RefereeState to() const
        {
            msr::airlib::CarApiBase::Point2D initial_position_api_base;
            initial_position_api_base.x = initial_position.x;
            initial_position_api_base.y = initial_position.y;
            std::vector<msr::airlib::CarApiBase::Cone> cones_api_base;
            for (size_t i = 0; i < cones.size(); i++) {
                msr::airlib::CarApiBase::Cone cone_api_base;
                cone_api_base.starting_location.x = cones[i].starting_location_x;
                cone_api_base.starting_location.y = cones[i].starting_location_y;
                cone_api_base.color = cones[i].color;
                cone_api_base.position_x = cones[i].position_x;
                cone_api_base.position_y = cones[i].position_y;
                cone_api_base.position_z = cones[i].position_z;
                cone_api_base.orientation_x = cones[i].orientation_x;
                cone_api_base.orientation_y = cones[i].orientation_y;
                cone_api_base.orientation_z = cones[i].orientation_z;
                cone_api_base.orientation_w = cones[i].orientation_w;
                cones_api_base.push_back(cone_api_base);
            }
            return msr::airlib::CarApiBase::RefereeState(doo_counter, laps, cones_api_base, initial_position_api_base);
        }

    };

    struct TrackLoadRequest {
        std::vector<Cone> cones;
        Point2D start_pos;
        float start_yaw;
        std::vector<Point2D> start_finish_line;
        std::vector<Point2D> centerline;
        MSGPACK_DEFINE_MAP(cones, start_pos, start_yaw, start_finish_line, centerline);
    };
};

}} //namespace


#endif
