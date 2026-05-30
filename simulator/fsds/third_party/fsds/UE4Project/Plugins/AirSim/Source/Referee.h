// This program is free software; you can redistribute it and/ormodify it under the terms of the GNU General Public License as published by the Free Software Foundation

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "vehicles/car/api/CarApiBase.hpp"
#include <limits>
#include <memory>
#include <vector>
#include "Referee.generated.h"

UCLASS()
class AIRSIM_API AReferee : public AActor
{
    GENERATED_BODY()

public:
    // Sets default values for this actor's properties
    AReferee();

    msr::airlib::CarApiBase::RefereeState getState();

protected:
    // Called when the game starts or when spawned
    virtual void BeginPlay() override;
    msr::airlib::CarApiBase::RefereeState state;

public:
    // Called every frame
    virtual void Tick(float DeltaTime) override;


    UFUNCTION(BlueprintCallable, Category="Referee")
    int32 ConeHit(FString coneName);

    UFUNCTION()
    void ConeActorHit(AActor* selfActor, AActor* otherActor, FVector normalImpulse, const FHitResult& hit);

    UFUNCTION(BlueprintCallable, Category="Referee")
    int32 LapCompleted(float lapTime);

    void LoadTrack(
        const std::vector<msr::airlib::CarApiBase::Point2D>& centerline,
        const msr::airlib::CarApiBase::Point2D& start_pos,
        float start_yaw,
        const std::vector<msr::airlib::CarApiBase::Point2D>& start_finish_line);
    void UpdateLapProgress(const msr::airlib::CarApiBase::Point2D& frontAxleMidpoint);
    void RegisterConeActor(AActor* actor, int32 cone_index);

    UFUNCTION(BlueprintCallable, Category="Referee")
    void AppendYellowCone(FTransform cone);

    UFUNCTION(BlueprintCallable, Category="Referee")
    void AppendBlueCone(FTransform cone);

    UFUNCTION(BlueprintCallable, Category="Referee")
    void AppendBigOrangeCone(FTransform cone);

    UFUNCTION(BlueprintCallable, Category="Referee")
    void AppendSmallOrangeCone(FTransform cone);

    UFUNCTION(BlueprintCallable, Category="Referee")
    void ClearCones();

    UFUNCTION(BlueprintCallable, Category="Referee")
    void LoadStartPos(FVector pos);

private:
    struct CenterlineVertex {
        msr::airlib::CarApiBase::Point2D point;
        float cumulative_distance = 0.0f;
        float progress = 0.0f;
        int index = 0;
    };

    struct KdNode {
        int vertex_index = 0;
        int axis = 0;
        float min_x = 0.0f;
        float max_x = 0.0f;
        float min_y = 0.0f;
        float max_y = 0.0f;
        std::unique_ptr<KdNode> left;
        std::unique_ptr<KdNode> right;
    };

    std::vector<CenterlineVertex> centerline_vertices_;
    std::unique_ptr<KdNode> centerline_kd_root_;
    float centerline_length_ = 0.0f;
    int completed_laps_ = 0;
    float current_lap_progress_ = 0.0f;
    bool lap_progress_initialized_ = false;

    // Start/finish line state. The lap counter increments when the front-axle
    // midpoint crosses the segment sf_a_ -> sf_b_ in the forward direction
    // (positive dot with sf_forward_normal_). sf_arclength_ is the centerline
    // arclength at which the SF segment intersects the centerline; it is the
    // origin of current_lap_progress_.
    msr::airlib::CarApiBase::Point2D sf_a_;
    msr::airlib::CarApiBase::Point2D sf_b_;
    msr::airlib::CarApiBase::Point2D sf_forward_normal_;
    float sf_arclength_ = 0.0f;
    bool sf_line_valid_ = false;

    msr::airlib::CarApiBase::Point2D prev_front_axle_;
    bool has_prev_front_axle_ = false;
    // Tracks net signed arclength traveled along the centerline since the
    // last lap increment. Forward motion contributes positive delta, reverse
    // motion negative. Gating lap increments on this accumulator (rather than
    // on the previous tick's progress) prevents a forward+reverse oscillation
    // across the SF line from double-counting laps.
    float prev_arclength_ = 0.0f;
    float arc_since_increment_ = 0.0f;
    static constexpr float lap_debounce_threshold_ = 0.5f;

    TMap<FString, int32> cone_name_to_index_;
    TMap<FString, TWeakObjectPtr<AActor>> cone_name_to_actor_;
    TSet<FString> counted_doo_cones_;

    int32 AppendCone(FTransform transform, msr::airlib::CarApiBase::ConeColor color);
    int32 MarkConeDoo(const FString& cone_name, AActor* actor);
    std::unique_ptr<KdNode> BuildVertexKdTree(std::vector<int>& indices, int begin, int end, int depth);

    struct VertexProjection {
        bool valid = false;
        int vertex_index = -1;
        float distance_sq = std::numeric_limits<float>::max();
    };
    VertexProjection ProjectNearestVertex(const msr::airlib::CarApiBase::Point2D& point) const;
    void SearchVertexKdTree(const KdNode* node, const msr::airlib::CarApiBase::Point2D& point, VertexProjection& best) const;
    float BoundsDistanceSq(const KdNode* node, const msr::airlib::CarApiBase::Point2D& point) const;

    // Refines a nearest-vertex hit to the nearest centerline segment by
    // evaluating parametric projections t in [0,1] on both incident edges
    // around the nearest vertex (wrapping for the closed loop). Returns the
    // arclength on the centerline.
    float NearestSegmentArclength(const msr::airlib::CarApiBase::Point2D& point, int nearest_vertex_index) const;

    // Returns true iff segments (a1->a2) and (b1->b2) strictly intersect.
    static bool SegmentsIntersect(
        const msr::airlib::CarApiBase::Point2D& a1,
        const msr::airlib::CarApiBase::Point2D& a2,
        const msr::airlib::CarApiBase::Point2D& b1,
        const msr::airlib::CarApiBase::Point2D& b2);

    // Builds the canonical SF segment from the four big-orange cone points by
    // pair-by-distance clustering and midpoint reduction. Sets sf_line_valid_.
    void BuildStartFinishSegment(
        const std::vector<msr::airlib::CarApiBase::Point2D>& start_finish_line,
        float start_yaw);

    // Walks the (closed) centerline edges to find the arclength at which the
    // SF segment intersects the centerline. Returns 0.0 and leaves
    // sf_arclength_ unset if no intersection is found.
    float ComputeStartFinishArclength() const;
};
