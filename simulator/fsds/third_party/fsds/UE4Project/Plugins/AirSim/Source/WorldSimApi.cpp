#include "WorldSimApi.h"
#include "AirBlueprintLib.h"
#include "TextureShuffleActor.h"
#include "common/common_utils/Utils.hpp"
#include "Weather/WeatherLib.h"
#include "DrawDebugHelpers.h"
#include "Referee.h"
#include "Components/StaticMeshComponent.h"
#include "Components/MeshComponent.h"
#include "Components/PrimitiveComponent.h"
#include "CollisionQueryParams.h"
#include "Engine/StaticMesh.h"
#include "Engine/StaticMeshActor.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "Camera/CameraComponent.h"
#include "WheeledVehicle.h"
#include "VehicleWheel.h"
#include "WheeledVehicleMovementComponent.h"
#include "HAL/PlatformMisc.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "TimerManager.h"
#include <limits>

namespace {

FVector rep103MapMetersToUnreal(const CoordFrameTransformer& map_transform, float x, float y, float z = 0.0f)
{
    // Boundary: track JSON/RPC uses ROS REP 103 ENU map meters (X forward/east,
    // Y left/north, Z up). UE actors use centimeters in AirSim's global world.
    // Route all track placement through AirSim's global ENU transform so loaded
    // tracks, simGetObjectPose(), and ROS /testing_only/odom share fsds/map.
    return map_transform.fromGlobalEnu(CoordFrameTransformer::Vector3r(x, y, z));
}

FRotator rep103YawToUnrealYaw(float yaw_rad)
{
    // Boundary: REP 103 yaw is positive counter-clockwise about +Z; UE yaw is
    // positive clockwise in the horizontal plane, so only the sign changes.
    return FRotator(0.0f, -FMath::RadiansToDegrees(yaw_rad), 0.0f);
}

msr::airlib::CarApiBase::Point2D unrealToRep103MapMeters(const CoordFrameTransformer& map_transform, const FVector& location)
{
    // Boundary: AReferee stores cone/start locations as UE actor positions.
    // getRefereeState() is an RPC consumed by ROS and test clients, so expose
    // those locations in REP 103 ENU map meters instead of raw UE centimeters.
    const auto point = map_transform.toGlobalEnu(location);
    msr::airlib::CarApiBase::Point2D out;
    out.x = point.x();
    out.y = point.y();
    return out;
}

float getEnvFloat(const TCHAR* name, float default_value)
{
    const FString value = FPlatformMisc::GetEnvironmentVariable(name);
    return value.IsEmpty() ? default_value : FCString::Atof(*value);
}

bool isRefereeActor(AActor* actor)
{
    return actor && actor->GetClass()
        && actor->GetClass()->GetName().Contains(TEXT("Referee"), ESearchCase::IgnoreCase);
}

bool isConeActor(AActor* actor)
{
    if (!actor) {
        return false;
    }

    const FString actor_name = actor->GetName();
    const FString class_name = actor->GetClass() ? actor->GetClass()->GetName() : FString();
    if (actor->ActorHasTag(TEXT("Cone"))
        || actor_name.Contains(TEXT("Cone"), ESearchCase::IgnoreCase)
        || actor_name.Contains(TEXT("trafficone"), ESearchCase::IgnoreCase)
        || actor_name.Contains(TEXT("StartFinishLine"), ESearchCase::IgnoreCase)
        || class_name.Contains(TEXT("custom_cones"), ESearchCase::IgnoreCase)
        || class_name.Contains(TEXT("spline_cones"), ESearchCase::IgnoreCase)
        || class_name.Contains(TEXT("StartFinishLine"), ESearchCase::IgnoreCase)) {
        return true;
    }

    TArray<UStaticMeshComponent*> mesh_components;
    actor->GetComponents<UStaticMeshComponent>(mesh_components);
    for (UStaticMeshComponent* component : mesh_components) {
        if (!component) {
            continue;
        }
        const FString component_name = component->GetName();
        const UStaticMesh* mesh = component->GetStaticMesh();
        const FString mesh_name = mesh ? mesh->GetName() : FString();
        const FString mesh_path = mesh ? mesh->GetPathName() : FString();
        if (component_name.Contains(TEXT("Cone"), ESearchCase::IgnoreCase)
            || component_name.Contains(TEXT("trafficone"), ESearchCase::IgnoreCase)
            || mesh_name.Contains(TEXT("Cone"), ESearchCase::IgnoreCase)
            || mesh_name.Contains(TEXT("trafficone"), ESearchCase::IgnoreCase)
            || mesh_path.Contains(TEXT("trafficones_scaled"), ESearchCase::IgnoreCase)) {
            return true;
        }
    }

    return false;
}

FString escapeJson(const FString& value)
{
    FString escaped;
    escaped.Reserve(value.Len());
    for (int32 i = 0; i < value.Len(); ++i) {
        const TCHAR ch = value[i];
        switch (ch) {
        case TEXT('\\'): escaped += TEXT("\\\\"); break;
        case TEXT('"'): escaped += TEXT("\\\""); break;
        case TEXT('\n'): escaped += TEXT("\\n"); break;
        case TEXT('\r'): escaped += TEXT("\\r"); break;
        case TEXT('\t'): escaped += TEXT("\\t"); break;
        default: escaped.AppendChar(ch); break;
        }
    }
    return escaped;
}

FString jsonString(const FString& value)
{
    return FString::Printf(TEXT("\"%s\""), *escapeJson(value));
}

FString actorLabel(const AActor* actor)
{
    return actor ? actor->GetName() : TEXT("");
}

FString componentLabel(const USceneComponent* component)
{
    return component ? component->GetName() : TEXT("");
}

FString modeName(ECameraDirectorMode mode)
{
    switch (mode) {
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_FPV: return TEXT("FPV");
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_GROUND_OBSERVER: return TEXT("GroundObserver");
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_FLY_WITH_ME: return TEXT("FlyWithMe");
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_MANUAL: return TEXT("Manual");
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_SPRINGARM_CHASE: return TEXT("SpringArmChase");
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_BACKUP: return TEXT("Backup");
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_NODISPLAY: return TEXT("NoDisplay");
    case ECameraDirectorMode::CAMERA_DIRECTOR_MODE_FRONT: return TEXT("Front");
    default: return TEXT("Unknown");
    }
}

FBox componentWorldBounds(UPrimitiveComponent* component)
{
    if (!component || !component->IsRegistered()) {
        return FBox(ForceInit);
    }

    component->UpdateComponentToWorld();
    component->UpdateBounds();
    return component->Bounds.GetBox();
}

UStaticMeshComponent* coneVisualComponent(AStaticMeshActor* actor)
{
    return actor ? actor->GetStaticMeshComponent() : nullptr;
}

bool isWheelLikeComponent(UPrimitiveComponent* component)
{
    if (!component) {
        return false;
    }

    const FString name = component->GetName();
    return name.Contains(TEXT("Wheel"), ESearchCase::IgnoreCase)
        || name.Contains(TEXT("Tire"), ESearchCase::IgnoreCase)
        || name.Contains(TEXT("Tyre"), ESearchCase::IgnoreCase);
}

bool componentHasRenderableMesh(UPrimitiveComponent* component)
{
    return component && component->IsRegistered() && component->IsVisible()
        && (component->IsA<UMeshComponent>() || component->IsA<UStaticMeshComponent>());
}

FBox contactBoundsForPawn(APawn* pawn, FString* source_component_name = nullptr)
{
    if (source_component_name) {
        *source_component_name = TEXT("");
    }

    if (!pawn) {
        return FBox(ForceInit);
    }

    TArray<UPrimitiveComponent*> components;
    pawn->GetComponents<UPrimitiveComponent>(components);

    FBox wheel_bounds(ForceInit);
    FString first_wheel_name;
    for (UPrimitiveComponent* component : components) {
        if (!componentHasRenderableMesh(component) || !isWheelLikeComponent(component)) {
            continue;
        }
        const FBox bounds = componentWorldBounds(component);
        if (bounds.IsValid) {
            if (first_wheel_name.IsEmpty()) {
                first_wheel_name = component->GetName();
            }
            wheel_bounds += bounds;
        }
    }
    if (wheel_bounds.IsValid) {
        if (source_component_name) {
            *source_component_name = first_wheel_name;
        }
        return wheel_bounds;
    }

    UPrimitiveComponent* largest_mesh_component = nullptr;
    float largest_volume = -1.0f;
    FBox largest_bounds(ForceInit);
    for (UPrimitiveComponent* component : components) {
        if (!componentHasRenderableMesh(component)) {
            continue;
        }
        const FBox bounds = componentWorldBounds(component);
        if (!bounds.IsValid) {
            continue;
        }
        const FVector extent = bounds.GetSize();
        const float volume = extent.X * extent.Y * extent.Z;
        if (volume > largest_volume) {
            largest_volume = volume;
            largest_mesh_component = component;
            largest_bounds = bounds;
        }
    }

    if (largest_mesh_component && source_component_name) {
        *source_component_name = largest_mesh_component->GetName();
    }
    return largest_bounds;
}

FBox wheelContactBoundsForPawn(APawn* pawn, FString* source_name = nullptr)
{
    if (source_name) {
        *source_name = TEXT("");
    }

    AWheeledVehicle* vehicle = Cast<AWheeledVehicle>(pawn);
    if (!vehicle || !vehicle->GetMesh() || !vehicle->GetVehicleMovement()) {
        return FBox(ForceInit);
    }

    FBox bounds(ForceInit);
    const FTransform mesh_transform = vehicle->GetMesh()->GetComponentTransform();
    for (UVehicleWheel* wheel : vehicle->GetVehicleMovement()->Wheels) {
        if (!wheel) {
            continue;
        }

        const FVector wheel_center = mesh_transform.TransformPosition(wheel->Location);
        const float radius = wheel->ShapeRadius > 0.0f ? wheel->ShapeRadius : 0.0f;
        const FVector contact(wheel_center.X, wheel_center.Y, wheel_center.Z - radius);
        bounds += contact;
        if (source_name && source_name->IsEmpty()) {
            *source_name = FString::Printf(TEXT("wheel:%s"), *wheel->GetName());
        }
    }

    return bounds;
}

FVector frontAxleMidpointForPawn(APawn* pawn)
{
    AWheeledVehicle* vehicle = Cast<AWheeledVehicle>(pawn);
    if (vehicle && vehicle->GetVehicleMovement()) {
        const auto& wheels = vehicle->GetVehicleMovement()->Wheels;

        // Pass 1: find the most forward wheel X (world-space, X-east).
        float max_forward = -std::numeric_limits<float>::max();
        bool any_wheel = false;
        for (UVehicleWheel* wheel : wheels) {
            if (!wheel) {
                continue;
            }
            any_wheel = true;
            if (wheel->Location.X > max_forward) {
                max_forward = wheel->Location.X;
            }
        }

        // Pass 2: collect all wheels within tolerance of max_forward.
        // Wheel->Location values are already in UE world-space centimeters
        // (updated each tick by the PhysX vehicle simulation).
        if (any_wheel) {
            constexpr float front_axle_tolerance_cm = 1.0f;
            TArray<FVector> front_wheel_centers;
            for (UVehicleWheel* wheel : wheels) {
                if (!wheel) {
                    continue;
                }
                if (FMath::Abs(wheel->Location.X - max_forward) <= front_axle_tolerance_cm) {
                    front_wheel_centers.Add(wheel->Location);
                }
            }

            if (front_wheel_centers.Num() > 0) {
                FVector midpoint = FVector::ZeroVector;
                for (const FVector& center : front_wheel_centers) {
                    midpoint += center;
                }
                return midpoint / static_cast<float>(front_wheel_centers.Num());
            }
        }
    }

    if (!pawn) {
        return FVector::ZeroVector;
    }
    return pawn->GetActorLocation() + pawn->GetActorForwardVector() * 77.5f;
}

FBox placementContactBoundsForPawn(APawn* pawn, FString* source_name = nullptr)
{
    const FBox wheel_bounds = wheelContactBoundsForPawn(pawn, source_name);
    if (wheel_bounds.IsValid) {
        return wheel_bounds;
    }

    FString fallback_source;
    const FBox mesh_bounds = contactBoundsForPawn(pawn, &fallback_source);
    if (source_name) {
        *source_name = fallback_source.IsEmpty() ? TEXT("mesh-fallback") : fallback_source;
    }
    return mesh_bounds;
}

float alignActorToBoundsMinZ(AActor* actor, const FBox& bounds, float ground_z)
{
    if (!actor || !bounds.IsValid) {
        return 0.0f;
    }

    const float z_delta = ground_z - bounds.Min.Z;
    actor->AddActorWorldOffset(
        FVector(0.0f, 0.0f, z_delta),
        false,
        nullptr,
        ETeleportType::TeleportPhysics);
    return z_delta;
}

struct GroundProbeResult {
    float z = 0.0f;
    bool hit = false;
    bool fallback = true;
    FString source = TEXT("fallback");
    FString actor_name;
};

GroundProbeResult probeGroundZ(UWorld* world, float x, float y, const TArray<AActor*>& ignored_actors, float fallback_z)
{
    GroundProbeResult result;
    result.z = fallback_z;
    if (!world) {
        return result;
    }

    const FVector trace_start(x, y, 100000.0f);
    const FVector trace_end(x, y, -100000.0f);
    FCollisionQueryParams query_params(TEXT("FSDSLoadTrackGroundTrace"), true);
    for (AActor* ignored_actor : ignored_actors) {
        if (ignored_actor) {
            query_params.AddIgnoredActor(ignored_actor);
        }
    }

    TArray<FHitResult> hits;
    auto collect_ground_hits = [](const TArray<FHitResult>& candidates, const FString& source,
                                   GroundProbeResult& best) {
        for (const FHitResult& hit : candidates) {
            AActor* hit_actor = hit.GetActor();
            if (!hit.bBlockingHit || !hit_actor || isConeActor(hit_actor) || isRefereeActor(hit_actor)) {
                continue;
            }
            if (hit.ImpactNormal.Z < 0.5f) {
                continue;
            }
            if (!best.hit || hit.Location.Z > best.z) {
                best.hit = true;
                best.fallback = false;
                best.z = hit.Location.Z;
                best.source = source;
                best.actor_name = hit_actor->GetName();
            }
        }
    };

    GroundProbeResult worldstatic_best;
    worldstatic_best.z = fallback_z;
    if (world->LineTraceMultiByObjectType(
        hits,
        trace_start,
        trace_end,
        FCollisionObjectQueryParams(ECC_WorldStatic),
        query_params)) {
        collect_ground_hits(hits, TEXT("worldstatic_trace"), worldstatic_best);
    }

    if (worldstatic_best.hit) {
        result = worldstatic_best;
    }
    else {
        hits.Reset();
        if (world->LineTraceMultiByChannel(hits, trace_start, trace_end, ECC_Visibility, query_params)) {
            collect_ground_hits(hits, TEXT("visibility_trace"), result);
        }
    }

    return result;
}

void writeRenderDebugState(ASimModeBase* simmode, const FString& reason, int32 cone_count, const GroundProbeResult& start_ground)
{
    if (!simmode) {
        return;
    }

    UWorld* world = simmode->GetWorld();
    ACameraDirector* camera_director = simmode->CameraDirector;
    APIPCamera* external_camera = camera_director ? camera_director->getExternalCamera() : nullptr;
    APlayerController* controller = world ? world->GetFirstPlayerController() : nullptr;
    AActor* view_target = controller ? controller->GetViewTarget() : nullptr;
    APawn* pawn = simmode->getVehicleSimApi() ? simmode->getVehicleSimApi()->getPawn() : nullptr;
    FString contact_source;
    const FBox pawn_contact_bounds = placementContactBoundsForPawn(pawn, &contact_source);
    const float pawn_contact_ground_error = pawn_contact_bounds.IsValid ? pawn_contact_bounds.Min.Z - start_ground.z : 0.0f;

    TArray<AActor*> actors;
    if (world) {
        UGameplayStatics::GetAllActorsOfClass(world, AActor::StaticClass(), actors);
    }

    int32 cone_contact_count = 0;
    float cone_contact_max_abs_error = 0.0f;
    float cone_contact_max_error = 0.0f;
    FString cone_contact_first_error_actor;
    for (AActor* actor : actors) {
        if (!isConeActor(actor)) {
            continue;
        }
        AStaticMeshActor* mesh_actor = Cast<AStaticMeshActor>(actor);
        UStaticMeshComponent* component = coneVisualComponent(mesh_actor);
        const FBox bounds = componentWorldBounds(component);
        if (!bounds.IsValid) {
            continue;
        }
        TArray<AActor*> ignored;
        if (pawn) {
            ignored.Add(pawn);
        }
        ignored.Add(actor);
        const GroundProbeResult sample_ground = probeGroundZ(world, actor->GetActorLocation().X, actor->GetActorLocation().Y, ignored, start_ground.z);
        const float error = bounds.Min.Z - sample_ground.z;
        const float abs_error = FMath::Abs(error);
        if (abs_error > cone_contact_max_abs_error) {
            cone_contact_max_abs_error = abs_error;
            cone_contact_max_error = error;
        }
        if (cone_contact_first_error_actor.IsEmpty() && abs_error > 1.0f) {
            cone_contact_first_error_actor = actor->GetName();
        }
        ++cone_contact_count;
    }

    const FString debug_path_env = FPlatformMisc::GetEnvironmentVariable(TEXT("FSDS_RENDER_DEBUG_FILE"));
    const FString debug_path = debug_path_env.IsEmpty()
        ? TEXT("/artifacts/logs/fsds-simulator/render-state.json")
        : debug_path_env;

    FString json;
    json += TEXT("{\n");
    json += FString::Printf(TEXT("  \"reason\": %s,\n"), *jsonString(reason));
    json += FString::Printf(TEXT("  \"command_line\": %s,\n"), *jsonString(FCommandLine::Get()));
    json += FString::Printf(TEXT("  \"fsds_map\": %s,\n"), *jsonString(FPlatformMisc::GetEnvironmentVariable(TEXT("FSDS_MAP"))));
    json += FString::Printf(TEXT("  \"ground_source\": %s,\n"), *jsonString(start_ground.source));
    json += FString::Printf(TEXT("  \"ground_z_cm\": %.3f,\n"), start_ground.z);
    json += FString::Printf(TEXT("  \"ground_fallback\": %s,\n"), start_ground.fallback ? TEXT("true") : TEXT("false"));
    json += FString::Printf(TEXT("  \"ground_hit_actor\": %s,\n"), *jsonString(start_ground.actor_name));
    json += FString::Printf(TEXT("  \"cone_count\": %d,\n"), cone_count);
    if (camera_director) {
        const ECameraDirectorMode mode = camera_director->getMode();
        json += FString::Printf(TEXT("  \"camera_mode\": %s,\n"), *jsonString(modeName(mode)));
        json += FString::Printf(TEXT("  \"camera_mode_id\": %d,\n"), static_cast<int32>(mode));
    }
    else {
        json += TEXT("  \"camera_mode\": \"\",\n  \"camera_mode_id\": -1,\n");
    }
    json += FString::Printf(TEXT("  \"view_target\": %s,\n"), *jsonString(actorLabel(view_target)));
    json += FString::Printf(TEXT("  \"external_camera\": %s,\n"), *jsonString(actorLabel(external_camera)));
    json += FString::Printf(TEXT("  \"external_camera_attach_parent\": %s,\n"),
        *jsonString(external_camera && external_camera->GetRootComponent()
            ? componentLabel(external_camera->GetRootComponent()->GetAttachParent())
            : TEXT("")));
    json += FString::Printf(TEXT("  \"spring_arm\": %s,\n"),
        *jsonString(camera_director && camera_director->SpringArm ? camera_director->SpringArm->GetName() : TEXT("")));
    json += FString::Printf(TEXT("  \"spring_arm_attach_parent\": %s,\n"),
        *jsonString(camera_director && camera_director->SpringArm
            ? componentLabel(camera_director->SpringArm->GetAttachParent())
            : TEXT("")));
    json += FString::Printf(TEXT("  \"pawn\": %s,\n"), *jsonString(actorLabel(pawn)));
    json += FString::Printf(TEXT("  \"pawn_contact_source\": %s,\n"), *jsonString(contact_source));
    json += FString::Printf(TEXT("  \"pawn_contact_min_z\": %.3f,\n"), pawn_contact_bounds.IsValid ? pawn_contact_bounds.Min.Z : 0.0f);
    json += FString::Printf(TEXT("  \"pawn_contact_ground_error_cm\": %.3f,\n"), pawn_contact_ground_error);
    json += FString::Printf(TEXT("  \"cone_contact_count\": %d,\n"), cone_contact_count);
    json += FString::Printf(TEXT("  \"cone_contact_max_abs_error_cm\": %.3f,\n"), cone_contact_max_abs_error);
    json += FString::Printf(TEXT("  \"cone_contact_max_error_cm\": %.3f,\n"), cone_contact_max_error);
    json += FString::Printf(TEXT("  \"cone_contact_first_error_actor\": %s,\n"), *jsonString(cone_contact_first_error_actor));

    json += TEXT("  \"cone_samples\": [\n");
    int32 written = 0;
    for (AActor* actor : actors) {
        if (written >= 8 || !isConeActor(actor)) {
            continue;
        }
        AStaticMeshActor* mesh_actor = Cast<AStaticMeshActor>(actor);
        UStaticMeshComponent* component = coneVisualComponent(mesh_actor);
        const FBox bounds = componentWorldBounds(component);
        if (written > 0) {
            json += TEXT(",\n");
        }
        TArray<AActor*> ignored;
        if (pawn) {
            ignored.Add(pawn);
        }
        ignored.Add(actor);
        const GroundProbeResult sample_ground = probeGroundZ(world, actor->GetActorLocation().X, actor->GetActorLocation().Y, ignored, start_ground.z);
        json += FString::Printf(
            TEXT("    {\"actor\": %s, \"component\": %s, \"mesh\": %s, \"actor_z\": %.3f, \"bounds_min_z\": %.3f, \"bounds_max_z\": %.3f, \"ground_trace_z\": %.3f, \"ground_source\": %s, \"ground_hit_actor\": %s, \"ground_delta_to_bounds_min_z\": %.3f}"),
            *jsonString(actorLabel(actor)),
            *jsonString(componentLabel(component)),
            *jsonString(component && component->GetStaticMesh() ? component->GetStaticMesh()->GetPathName() : TEXT("")),
            actor->GetActorLocation().Z,
            bounds.IsValid ? bounds.Min.Z : 0.0f,
            bounds.IsValid ? bounds.Max.Z : 0.0f,
            sample_ground.z,
            *jsonString(sample_ground.source),
            *jsonString(sample_ground.actor_name),
            bounds.IsValid ? bounds.Min.Z - sample_ground.z : 0.0f);
        ++written;
    }
    json += TEXT("\n  ]\n");
    json += TEXT("}\n");

    FFileHelper::SaveStringToFile(json, *debug_path);
    UAirBlueprintLib::LogMessageString("FSDS_RENDER_STATE: path=", TCHAR_TO_UTF8(*debug_path), LogDebugLevel::Informational);
}

} // namespace

WorldSimApi::WorldSimApi(ASimModeBase* simmode)
    : simmode_(simmode)
{
}

bool WorldSimApi::isPaused() const
{
    return simmode_->isPaused();
}

void WorldSimApi::reset()
{
    UAirBlueprintLib::RunCommandOnGameThread([this]() {
        simmode_->reset(); 
        }, true);
}

void WorldSimApi::pause(bool is_paused)
{
    simmode_->pause(is_paused);
}

void WorldSimApi::continueForTime(double seconds)
{
    simmode_->continueForTime(seconds);
}

void WorldSimApi::setTimeOfDay(bool is_enabled, const std::string& start_datetime, bool is_start_datetime_dst,
    float celestial_clock_speed, float update_interval_secs, bool move_sun)
{
    simmode_->setTimeOfDay(is_enabled, start_datetime, is_start_datetime_dst,
        celestial_clock_speed, update_interval_secs, move_sun);
}

bool WorldSimApi::setSegmentationObjectID(const std::string& mesh_name, int object_id, bool is_name_regex)
{
    bool success;
    UAirBlueprintLib::RunCommandOnGameThread([mesh_name, object_id, is_name_regex, &success]() {
        success = UAirBlueprintLib::SetMeshStencilID(mesh_name, object_id, is_name_regex);
    }, true);
    return success;
}

int WorldSimApi::getSegmentationObjectID(const std::string& mesh_name) const
{
    int result;
    UAirBlueprintLib::RunCommandOnGameThread([&mesh_name, &result]() {
        result = UAirBlueprintLib::GetMeshStencilID(mesh_name);
    }, true);
    return result;
}

void WorldSimApi::printLogMessage(const std::string& message,
    const std::string& message_param, unsigned char severity)
{
    UAirBlueprintLib::LogMessageString(message, message_param, static_cast<LogDebugLevel>(severity));
}

std::vector<std::string> WorldSimApi::listSceneObjects(const std::string& name_regex) const
{
    std::vector<std::string> result;
    UAirBlueprintLib::RunCommandOnGameThread([this, &name_regex, &result]() {
        result = UAirBlueprintLib::ListMatchingActors(simmode_, name_regex);
    }, true);
    return result;
}

WorldSimApi::Pose WorldSimApi::getObjectPose(const std::string& object_name) const
{
    Pose result;
    UAirBlueprintLib::RunCommandOnGameThread([this, &object_name, &result]() {
        AActor* actor = UAirBlueprintLib::FindActor<AActor>(simmode_, FString(object_name.c_str()));
        result = actor ? simmode_->getGlobalNedTransform().toGlobalEnu(FTransform(actor->GetActorRotation(), actor->GetActorLocation()))
            : Pose::nanPose();
    }, true);
    return result;
}

msr::airlib::CarApiBase::RefereeState WorldSimApi::getRefereeState() const
{
    msr::airlib::CarApiBase::RefereeState result;
    UAirBlueprintLib::RunCommandOnGameThread([this, &result]() {
        AReferee* referee = (AReferee*) UGameplayStatics::GetActorOfClass(simmode_, simmode_->refereeBP_class_);
        if (!referee) {
            result = msr::airlib::CarApiBase::RefereeState();
            return;
        }
        const auto& map_transform = simmode_->getGlobalNedTransform();
        APawn* pawn = simmode_->getVehicleSimApi()->getPawn();
        referee->UpdateLapProgress(unrealToRep103MapMeters(map_transform, frontAxleMidpointForPawn(pawn)));
        result = referee->getState();
        int cone_index = 0;
        for (auto& cone : result.cones) {
            cone.starting_location = unrealToRep103MapMeters(
                map_transform,
                FVector(cone.starting_location.x, cone.starting_location.y, 0.0f));
            const FString actor_name(
                FString::Printf(TEXT("fsds_cone_%04d"), cone_index));
AActor* actor = UAirBlueprintLib::FindActor<AActor>(
                simmode_, actor_name);
            if (!actor) {
                TArray<AActor*> actors;
                UGameplayStatics::GetAllActorsOfClass(simmode_, AActor::StaticClass(), actors);
                for (AActor* candidate : actors) {
                    if (candidate && candidate->ActorHasTag(FName(*actor_name))) {
                        actor = candidate;
                        break;
                    }
                }
            }
            if (actor) {
                const auto pose = simmode_->getGlobalNedTransform().toGlobalEnu(
                    FTransform(actor->GetActorRotation(), actor->GetActorLocation()));
                cone.position_x = pose.position.x();
                cone.position_y = pose.position.y();
                cone.position_z = pose.position.z();
                cone.orientation_x = pose.orientation.x();
                cone.orientation_y = pose.orientation.y();
                cone.orientation_z = pose.orientation.z();
                cone.orientation_w = pose.orientation.w();
            } else {
                cone.position_x = cone.starting_location.x;
                cone.position_y = cone.starting_location.y;
                cone.position_z = 0.0f;
                cone.orientation_x = 0.0f;
                cone.orientation_y = 0.0f;
                cone.orientation_z = 0.0f;
                cone.orientation_w = 1.0f;
            }
            ++cone_index;
        }
        result.car_start_location = unrealToRep103MapMeters(
            map_transform,
            FVector(result.car_start_location.x, result.car_start_location.y, 0.0f));
    }, true);
    return result;
}

void WorldSimApi::loadTrack(const std::vector<msr::airlib::CarApiBase::Cone>& cones,
    const msr::airlib::CarApiBase::Point2D& start_pos,
    float start_yaw,
    const std::vector<msr::airlib::CarApiBase::Point2D>& start_finish_line,
    const std::vector<msr::airlib::CarApiBase::Point2D>& centerline)
{
    UAirBlueprintLib::RunCommandOnGameThread([this, cones, start_pos, start_yaw, start_finish_line, centerline]() {
        UWorld* world = simmode_->GetWorld();
        if (!world) {
            return;
        }

        TArray<AActor*> actors;
        UGameplayStatics::GetAllActorsOfClass(world, AActor::StaticClass(), actors);
        for (AActor* actor : actors) {
            if (isConeActor(actor)) {
                actor->SetActorEnableCollision(false);
                actor->Destroy();
            }
        }

        AReferee* referee = (AReferee*) UGameplayStatics::GetActorOfClass(simmode_, simmode_->refereeBP_class_);
        if (referee) {
            referee->ClearCones();
            referee->LoadTrack(centerline, start_pos, start_yaw, start_finish_line);
        }

        APawn* pawn = simmode_->getVehicleSimApi()->getPawn();

        const float fallback_ground_z = getEnvFloat(TEXT("FSDS_TRACK_GROUND_Z_CM"), 100.0f);

        const float start_ground_z = 100.0f;

        GroundProbeResult start_ground;
        start_ground.z = start_ground_z;
        start_ground.hit = true;
        start_ground.fallback = false;
        start_ground.source = TEXT("hardcoded_zero");
        start_ground.actor_name = TEXT("none");

        UAirBlueprintLib::LogMessageString(
            "FSDS_LOAD_TRACK: ",
            std::string("cones=") + std::to_string(cones.size())
                + " start_ground_z_cm=0",
            LogDebugLevel::Informational);

        UStaticMesh* blue_mesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/RaceCourse/Model/Environment/trafficones_scaled/trafficone_mini_blue.trafficone_mini_blue"));
        UStaticMesh* yellow_mesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/RaceCourse/Model/Environment/trafficones_scaled/trafficone_mini_yellow.trafficone_mini_yellow"));
        UStaticMesh* small_orange_mesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/RaceCourse/Model/Environment/trafficones_scaled/trafficone_mini_orange.trafficone_mini_orange"));
        UStaticMesh* big_orange_mesh = LoadObject<UStaticMesh>(nullptr, TEXT("/Game/RaceCourse/Model/Environment/trafficones_scaled/trafficone_big_orange.trafficone_big_orange"));
        const auto& map_transform = simmode_->getGlobalNedTransform();

        int cone_idx = 0;
        auto spawn_cone = [world, &cone_idx](UStaticMesh* mesh, const FVector& ground_location) -> AStaticMeshActor* {
            if (!mesh) {
                return nullptr;
            }
            const FVector location(
                ground_location.X,
                ground_location.Y,
                ground_location.Z);
            AStaticMeshActor* actor = world->SpawnActor<AStaticMeshActor>(AStaticMeshActor::StaticClass(), location, FRotator::ZeroRotator);
            if (actor) {
                UStaticMeshComponent* comp = actor->GetStaticMeshComponent();
                actor->Tags.Add(TEXT("Cone"));
                const FString name_tag(FString::Printf(TEXT("fsds_cone_%04d"), cone_idx++));
                actor->Tags.Add(FName(*name_tag));
                comp->SetMobility(EComponentMobility::Movable);
                comp->SetStaticMesh(mesh);
                comp->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
                comp->SetNotifyRigidBodyCollision(true);
                comp->SetMassOverrideInKg(NAME_None, 5.0f, true);
                actor->UpdateComponentTransforms();
                alignActorToBoundsMinZ(actor, componentWorldBounds(comp), ground_location.Z);
                comp->SetSimulatePhysics(true);
                comp->SetEnableGravity(true);
                comp->SetPhysicsLinearVelocity(FVector::ZeroVector);
                comp->SetPhysicsAngularVelocityInDegrees(FVector::ZeroVector);
            }
            return actor;
        };

        for (const auto& cone : cones) {
            const FVector track_location = rep103MapMetersToUnreal(map_transform, cone.starting_location.x, cone.starting_location.y);
            const FVector ground_location(track_location.X, track_location.Y, start_ground_z);
            AStaticMeshActor* spawned = nullptr;
            switch (cone.color) {
            case msr::airlib::CarApiBase::ConeColor::Blue:
                spawned = spawn_cone(blue_mesh, ground_location);
                if (referee && spawned) {
                    referee->AppendBlueCone(FTransform(FRotator::ZeroRotator, spawned->GetActorLocation()));
                    referee->RegisterConeActor(spawned, cone_idx - 1);
                }
                break;
            case msr::airlib::CarApiBase::ConeColor::Yellow:
                spawned = spawn_cone(yellow_mesh, ground_location);
                if (referee && spawned) {
                    referee->AppendYellowCone(FTransform(FRotator::ZeroRotator, spawned->GetActorLocation()));
                    referee->RegisterConeActor(spawned, cone_idx - 1);
                }
                break;
            case msr::airlib::CarApiBase::ConeColor::OrangeSmall:
                spawned = spawn_cone(small_orange_mesh, ground_location);
                if (referee && spawned) {
                    referee->AppendSmallOrangeCone(FTransform(FRotator::ZeroRotator, spawned->GetActorLocation()));
                    referee->RegisterConeActor(spawned, cone_idx - 1);
                }
                break;
            default:
                break;
            }
        }

        for (const auto& point : start_finish_line) {
            const FVector track_location = rep103MapMetersToUnreal(map_transform, point.x, point.y);
            const FVector ground_location(track_location.X, track_location.Y, start_ground_z);
            AStaticMeshActor* spawned = spawn_cone(big_orange_mesh, ground_location);
            if (referee && spawned) {
                referee->AppendBigOrangeCone(FTransform(FRotator::ZeroRotator, spawned->GetActorLocation()));
                referee->RegisterConeActor(spawned, cone_idx - 1);
            }
        }

        if (pawn) {
            const FVector start_loc = rep103MapMetersToUnreal(map_transform, start_pos.x, start_pos.y);
            const FRotator start_rot = rep103YawToUnrealYaw(start_yaw);
            const FVector dest_loc(start_loc.X, start_loc.Y, start_ground_z);

            // Phase 0: freeze and reset PhysX vehicle state
            AWheeledVehicle* vehicle = Cast<AWheeledVehicle>(pawn);
            UWheeledVehicleMovementComponent* movement = vehicle ? vehicle->GetVehicleMovement() : nullptr;
            TArray<UPrimitiveComponent*> phys_comps;
            pawn->GetComponents<UPrimitiveComponent>(phys_comps);
            for (auto* comp : phys_comps) {
                if (comp->IsSimulatingPhysics()) {
                    comp->SetPhysicsAngularVelocityInDegrees(FVector::ZeroVector);
                    comp->SetPhysicsLinearVelocity(FVector::ZeroVector);
                    comp->SetSimulatePhysics(false);
                }
            }
            if (movement) {
                movement->ResetMoveState();
                movement->SetActive(false);
                movement->SetActive(true, true);
                auto pv = movement->PVehicle;
                if (pv) { pv->mWheelsDynData.setToRestState(); }
                auto pvd = movement->PVehicleDrive;
                if (pvd) { pvd->mDriveDynData.setToRestState(); }
            }

            // Phase 1: teleport
            pawn->SetActorLocationAndRotation(dest_loc, start_rot,
                false, nullptr, ETeleportType::TeleportPhysics);
            pawn->UpdateComponentTransforms();

            // Phase 2: re-enable physics
            for (auto* comp : phys_comps) {
                comp->SetSimulatePhysics(true);
            }

            if (referee) {
                referee->LoadStartPos(pawn->GetActorLocation());
            }
        }

        if (APlayerController* pc = world->GetFirstPlayerController()) {
            const bool has_spring_arm = pawn->FindComponentByClass<USpringArmComponent>() != nullptr;
            if (!has_spring_arm) {
                USpringArmComponent* spring_arm = NewObject<USpringArmComponent>(pawn, USpringArmComponent::StaticClass(), TEXT("FollowSpringArm"));
                spring_arm->RegisterComponent();
                spring_arm->AttachToComponent(pawn->GetRootComponent(), FAttachmentTransformRules::KeepRelativeTransform);
                spring_arm->SetRelativeLocation(FVector(-400.0f, 0.0f, 200.0f));
                spring_arm->TargetArmLength = 600.0f;
                spring_arm->bDoCollisionTest = false;
                spring_arm->bInheritPitch = true;
                spring_arm->bInheritYaw = true;
                spring_arm->bInheritRoll = false;

                UCameraComponent* follow_camera = NewObject<UCameraComponent>(spring_arm, UCameraComponent::StaticClass(), TEXT("FollowCamera"));
                follow_camera->RegisterComponent();
                follow_camera->AttachToComponent(spring_arm, FAttachmentTransformRules::KeepRelativeTransform);
                follow_camera->SetRelativeLocation(FVector::ZeroVector);
            }
            pc->SetViewTarget(pawn);
        }

        if (world) {
            ASimModeBase* simmode_for_debug = simmode_;
            const GroundProbeResult delayed_start_ground = start_ground;
            const int32 delayed_cone_count = static_cast<int32>(cones.size() + start_finish_line.size());
            world->GetTimerManager().SetTimerForNextTick(FTimerDelegate::CreateWeakLambda(simmode_for_debug, [simmode_for_debug, delayed_start_ground, delayed_cone_count]() {
                writeRenderDebugState(
                    simmode_for_debug,
                    TEXT("post_load_next_tick"),
                    delayed_cone_count,
                    delayed_start_ground);
            }));
        }

        writeRenderDebugState(
            simmode_,
            TEXT("loadTrack"),
            static_cast<int32>(cones.size() + start_finish_line.size()),
            start_ground);

        // If the simulation was paused when loadTrack was called, the newly
        // spawned physics bodies (cones, re-enabled vehicle) were registered
        // in a frozen PhysX scene and never received a proper initialization
        // step.  Briefly unpause so physics can settle — SimModeCar::Tick
        // automatically re-pauses after the requested duration.
        if (simmode_->isPaused()) {
            simmode_->continueForTime(0.1);
        }
    }, true);
}

bool WorldSimApi::setObjectPose(const std::string& object_name, const WorldSimApi::Pose& pose, bool teleport)
{
    bool result;
    UAirBlueprintLib::RunCommandOnGameThread([this, &object_name, &pose, teleport, &result]() {
        FTransform actor_transform = simmode_->getGlobalNedTransform().fromGlobalEnu(pose);
        AActor* actor = UAirBlueprintLib::FindActor<AActor>(simmode_, FString(object_name.c_str()));
        if (actor) {
            if (teleport) 
                result = actor->SetActorLocationAndRotation(actor_transform.GetLocation(), actor_transform.GetRotation(), false, nullptr, ETeleportType::TeleportPhysics);
            else
                result = actor->SetActorLocationAndRotation(actor_transform.GetLocation(), actor_transform.GetRotation(), true);
        }
        else
            result = false;
    }, true);
    return result;
}

void WorldSimApi::enableWeather(bool enable)
{
    UWeatherLib::setWeatherEnabled(simmode_->GetWorld(), enable);
}

void WorldSimApi::setWeatherParameter(WeatherParameter param, float val)
{
    unsigned char param_n = static_cast<unsigned char>(msr::airlib::Utils::toNumeric<WeatherParameter>(param));
    EWeatherParamScalar param_e = msr::airlib::Utils::toEnum<EWeatherParamScalar>(param_n);

    UWeatherLib::setWeatherParamScalar(simmode_->GetWorld(), param_e, val);
}

std::unique_ptr<std::vector<std::string>> WorldSimApi::swapTextures(const std::string& tag, int tex_id, int component_id, int material_id)
{
	auto swappedObjectNames = std::make_unique<std::vector<std::string>>();
	UAirBlueprintLib::RunCommandOnGameThread([this, &tag, tex_id, component_id, material_id, &swappedObjectNames]() {
		//Split the tag string into individual tags.
		TArray<FString> splitTags;
		FString notSplit = FString(tag.c_str());
		FString next = "";
		while (notSplit.Split(",", &next, &notSplit))
		{
			next.TrimStartInline();
			splitTags.Add(next);
		}
		notSplit.TrimStartInline();
		splitTags.Add(notSplit);

		//Texture swap on actors that have all of those tags.
		TArray<AActor*> shuffleables;
		UAirBlueprintLib::FindAllActor<ATextureShuffleActor>(simmode_, shuffleables);
		for (auto *shuffler : shuffleables)
		{
			bool invalidChoice = false;
			for (auto required_tag : splitTags)
			{
				invalidChoice |= !shuffler->ActorHasTag(FName(*required_tag));
				if (invalidChoice)
					break;
			}
			
			if (invalidChoice)
				continue;
			dynamic_cast<ATextureShuffleActor*>(shuffler)->SwapTexture(tex_id, component_id, material_id);
			swappedObjectNames->push_back(TCHAR_TO_UTF8(*shuffler->GetName()));
		}
	}, true);
	return swappedObjectNames;
}
//----------- Plotting APIs ----------/
void WorldSimApi::simFlushPersistentMarkers()
{
    FlushPersistentDebugLines(simmode_->GetWorld());
}

void WorldSimApi::simPlotPoints(const std::vector<Vector3r>& points, const std::vector<float>& color_rgba, float size, float duration, bool is_persistent)
{
    FLinearColor color {color_rgba[0], color_rgba[1], color_rgba[2], color_rgba[3]};
    for (const auto& point : points)
    {
        DrawDebugPoint(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(point), size, color.ToFColor(true), is_persistent, duration);
    }
}

// plot line for points 0-1, 1-2, 2-3
void WorldSimApi::simPlotLineStrip(const std::vector<Vector3r>& points, const std::vector<float>& color_rgba, float thickness, float duration, bool is_persistent)
{
    FLinearColor color {color_rgba[0], color_rgba[1], color_rgba[2], color_rgba[3]};
    for (size_t idx = 0; idx != points.size()-1; idx++)
    {
        DrawDebugLine(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(points[idx]), simmode_->getGlobalNedTransform().fromGlobalEnu(points[idx+1]), color.ToFColor(true), is_persistent, duration, 0, thickness);
    }
}

// plot line for points 0-1, 2-3, 4-5... must be even number of points
void WorldSimApi::simPlotLineList(const std::vector<Vector3r>& points, const std::vector<float>& color_rgba, float thickness, float duration, bool is_persistent)
{
    if (points.size() % 2)
    {

    }

    FLinearColor color {color_rgba[0], color_rgba[1], color_rgba[2], color_rgba[3]};
    for (int idx = 0; idx < points.size(); idx += 2)
    {
        DrawDebugLine(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(points[idx]), simmode_->getGlobalNedTransform().fromGlobalEnu(points[idx+1]), color.ToFColor(true), is_persistent, duration, 0, thickness);
    }
}

void WorldSimApi::simPlotArrows(const std::vector<Vector3r>& points_start, const std::vector<Vector3r>& points_end, const std::vector<float>& color_rgba, float thickness, float arrow_size, float duration, bool is_persistent)
{
    // assert points_start.size() == poinst_end.size()
    FLinearColor color {color_rgba[0], color_rgba[1], color_rgba[2], color_rgba[3]};
    for (int idx = 0; idx < points_start.size(); idx += 1)
    {
        DrawDebugDirectionalArrow(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(points_start[idx]), simmode_->getGlobalNedTransform().fromGlobalEnu(points_end[idx]), arrow_size, color.ToFColor(true), is_persistent, duration, 0, thickness);
    }
}

void WorldSimApi::simPlotStrings(const std::vector<std::string>& strings, const std::vector<Vector3r>& positions, float scale, const std::vector<float>& color_rgba, float duration)
{
    // assert positions.size() == strings.size()
    FLinearColor color {color_rgba[0], color_rgba[1], color_rgba[2], color_rgba[3]};
    for (int idx = 0; idx < positions.size(); idx += 1)
    {
        DrawDebugString(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(positions[idx]), FString(strings[idx].c_str()), NULL, color.ToFColor(true), duration, false, scale);
    }
}

void WorldSimApi::simPlotTransforms(const std::vector<Pose>& poses, float scale, float thickness, float duration, bool is_persistent)
{
    for (const auto& pose : poses)
    {
        DrawDebugCoordinateSystem(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(pose.position), simmode_->getGlobalNedTransform().fromEnu(pose.orientation).Rotator(), scale, is_persistent, duration, 0, thickness);
    }
}

void WorldSimApi::simPlotTransformsWithNames(const std::vector<Pose>& poses, const std::vector<std::string>& names, float tf_scale, float tf_thickness, float text_scale, const std::vector<float>& text_color_rgba, float duration)
{
    // assert poses.size() == names.size()
    FLinearColor color {text_color_rgba[0], text_color_rgba[1], text_color_rgba[2], text_color_rgba[3]};
    for (int idx = 0; idx < poses.size(); idx += 1)
    {
        DrawDebugCoordinateSystem(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(poses[idx].position), simmode_->getGlobalNedTransform().fromEnu(poses[idx].orientation).Rotator(), tf_scale, false, duration, 0, tf_thickness);
        DrawDebugString(simmode_->GetWorld(), simmode_->getGlobalNedTransform().fromGlobalEnu(poses[idx]).GetLocation(), FString(names[idx].c_str()), NULL, color.ToFColor(true), duration, false, text_scale);
    }
}

std::vector<WorldSimApi::MeshPositionVertexBuffersResponse> WorldSimApi::getMeshPositionVertexBuffers() const
{
	std::vector<WorldSimApi::MeshPositionVertexBuffersResponse> responses;
	UAirBlueprintLib::RunCommandOnGameThread([&responses]() {
		responses = UAirBlueprintLib::GetStaticMeshComponents();
	}, true);
	return responses;
}

std::string WorldSimApi::getSettingsString() const
{
    return msr::airlib::AirSimSettings::singleton().settings_text_;
}
