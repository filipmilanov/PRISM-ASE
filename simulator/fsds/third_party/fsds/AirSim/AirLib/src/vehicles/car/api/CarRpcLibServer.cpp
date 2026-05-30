// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT License.

//in header only mode, control library is not available
#ifndef AIRLIB_HEADER_ONLY
//RPC code requires C++14. If build system like Unreal doesn't support it then use compiled binaries
#ifndef AIRLIB_NO_RPC
//if using Unreal Build system then include precompiled header file first

#include "vehicles/car/api/CarRpcLibServer.hpp"


#include "common/Common.hpp"
STRICT_MODE_OFF

#ifndef RPCLIB_MSGPACK
#define RPCLIB_MSGPACK clmdep_msgpack
#endif // !RPCLIB_MSGPACK
#include "common/common_utils/MinWinDefines.hpp"
#undef NOUSER

#include "common/common_utils/WindowsApisCommonPre.hpp"
#undef FLOAT
#ifdef check
#pragma push_macro("check")
#undef check
#define AIRSIM_RESTORE_UE_CHECK
#endif
#include "rpc/server.h"
//TODO: HACK: UE4 defines macro with stupid names like "check" that conflicts with msgpack library
#ifndef check
#define check(expr) (static_cast<void>((expr)))
#define AIRSIM_DEFINED_DUMMY_CHECK
#endif
#include "common/common_utils/WindowsApisCommonPost.hpp"
#ifdef AIRSIM_DEFINED_DUMMY_CHECK
#undef check
#undef AIRSIM_DEFINED_DUMMY_CHECK
#endif
#ifdef AIRSIM_RESTORE_UE_CHECK
#pragma pop_macro("check")
#undef AIRSIM_RESTORE_UE_CHECK
#endif

#include "vehicles/car/api/CarRpcLibAdapators.hpp"


STRICT_MODE_ON


namespace msr { namespace airlib {

typedef msr::airlib_rpclib::CarRpcLibAdapators CarRpcLibAdapators;

CarRpcLibServer::CarRpcLibServer(ApiProvider* api_provider, string server_address, uint16_t port)
    : RpcLibServerBase(api_provider, server_address, port)
{
    (static_cast<rpc::server*>(getServer()))->
        bind("getCarState", [&](const std::string& vehicle_name) -> CarRpcLibAdapators::CarState {
        return CarRpcLibAdapators::CarState(getVehicleApi(vehicle_name)->getCarState());
    });

    (static_cast<rpc::server*>(getServer()))->
        bind("setCarControls", [&](const CarRpcLibAdapators::CarControls& controls, const std::string& vehicle_name) -> void {
        getVehicleApi(vehicle_name)->setCarControls(controls.to());
    });
    (static_cast<rpc::server*>(getServer()))->
        bind("getCarControls", [&](const std::string& vehicle_name) -> CarRpcLibAdapators::CarControls {
        return CarRpcLibAdapators::CarControls(getVehicleApi(vehicle_name)->getCarControls());
    });

    // competition specific bindings:
    (static_cast<rpc::server*>(getServer()))->
        bind("getRefereeState", [&]() -> CarRpcLibAdapators::RefereeState {
        return CarRpcLibAdapators::RefereeState(RpcLibServerBase::getWorldSimApi()->getRefereeState());
    });
    (static_cast<rpc::server*>(getServer()))->
        bind("loadTrack", [&](const CarRpcLibAdapators::TrackLoadRequest& request) -> void {
        std::vector<CarApiBase::Cone> cones;
        for (const auto& item : request.cones) {
            CarApiBase::Cone cone;
            cone.starting_location.x = item.starting_location_x;
            cone.starting_location.y = item.starting_location_y;
            cone.color = item.color;
            cones.push_back(cone);
        }
        CarApiBase::Point2D start_pos;
        start_pos.x = request.start_pos.x;
        start_pos.y = request.start_pos.y;
        std::vector<CarApiBase::Point2D> start_finish_line;
        for (const auto& item : request.start_finish_line) {
            CarApiBase::Point2D point;
            point.x = item.x;
            point.y = item.y;
            start_finish_line.push_back(point);
        }
        std::vector<CarApiBase::Point2D> centerline;
        for (const auto& item : request.centerline) {
            CarApiBase::Point2D point;
            point.x = item.x;
            point.y = item.y;
            centerline.push_back(point);
        }
        RpcLibServerBase::getWorldSimApi()->loadTrack(
            cones, start_pos, request.start_yaw, start_finish_line, centerline);
    });

}

//required for pimpl
CarRpcLibServer::~CarRpcLibServer()
{
}

}} //namespace


#endif
#endif
