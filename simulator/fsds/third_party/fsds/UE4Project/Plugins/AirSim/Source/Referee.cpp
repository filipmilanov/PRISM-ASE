// This program is free software; you can redistribute it and/ormodify it under the terms of the GNU General Public License as published by the Free Software Foundation

#include "Referee.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <limits>

// Sets default values
AReferee::AReferee()
{
     // Set this actor to call Tick() every frame.  You can turn this off to improve performance if you don't need it.
    PrimaryActorTick.bCanEverTick = true;

}

// Called when the game starts or when spawned
void AReferee::BeginPlay()
{
    Super::BeginPlay();

}

msr::airlib::CarApiBase::RefereeState AReferee::getState() {
    return this->state;
}

// Called every frame
void AReferee::Tick(float DeltaTime)
{
    Super::Tick(DeltaTime);

}

int32 AReferee::ConeHit(FString coneName)
{
    AActor* actor = nullptr;
    if (TWeakObjectPtr<AActor>* registered_actor = cone_name_to_actor_.Find(coneName)) {
        actor = registered_actor->Get();
    }
    return MarkConeDoo(coneName, actor);
}

void AReferee::ConeActorHit(AActor* selfActor, AActor* otherActor, FVector normalImpulse, const FHitResult& hit)
{
    if (!selfActor) {
        return;
    }
    ConeHit(selfActor->GetName());
}

int32 AReferee::LapCompleted(float lapTime)
{
    return static_cast<int32>(std::floor(state.laps));
}

void AReferee::LoadTrack(
    const std::vector<msr::airlib::CarApiBase::Point2D>& centerline,
    const msr::airlib::CarApiBase::Point2D& start_pos,
    float start_yaw,
    const std::vector<msr::airlib::CarApiBase::Point2D>& start_finish_line)
{
    centerline_vertices_.clear();
    centerline_length_ = 0.0f;
    centerline_kd_root_.reset();
    // The car spawns in the staging area BEHIND the start/finish line. Treat
    // that as "lap -1 in progress, about to complete on the first SF
    // crossing", so the published state.laps starts slightly below 0.0 and
    // ticks up through 0.0 the moment the car crosses SF.
    state.laps = -1.0f;
    completed_laps_ = -1;
    current_lap_progress_ = 0.0f;
    lap_progress_initialized_ = false;
    has_prev_front_axle_ = false;
    prev_arclength_ = 0.0f;
    // Seed the debounce accumulator with a full lap so the FIRST SF crossing
    // (~6 m after spawn) is not blocked by the half-lap debounce.
    arc_since_increment_ = 0.0f;
    sf_line_valid_ = false;
    sf_arclength_ = 0.0f;

    if (centerline.size() < 4) {
        return;
    }

    const size_t closed_size = centerline.size();
    size_t vertex_count = closed_size;
    const auto& first = centerline.front();
    const auto& last = centerline.back();
    if (std::fabs(first.x - last.x) < 1e-4f && std::fabs(first.y - last.y) < 1e-4f) {
        vertex_count = closed_size - 1;
    }
    if (vertex_count < 3) {
        return;
    }

    // The centerline is required to be in forward progression order:
    // centerline[0] == start_pos, and centerline[0] -> centerline[1] -> ...
    // advances along start_yaw. The track-generator output guarantees this
    // (random_track_generator/track_generator.py sets
    //  track.start_position = track.centerline[0]; the polygon exterior is
    //  traversed in a single consistent direction; start_orientation is
    //  rotated to match the centerline tangent at index 0).
    const std::vector<msr::airlib::CarApiBase::Point2D> ordered(
        centerline.begin(), centerline.begin() + static_cast<int>(vertex_count));

    std::vector<float> cumulative(vertex_count, 0.0f);
    float total_length = 0.0f;
    for (size_t i = 1; i < vertex_count; ++i) {
        const float dx = ordered[i].x - ordered[i - 1].x;
        const float dy = ordered[i].y - ordered[i - 1].y;
        total_length += std::sqrt(dx * dx + dy * dy);
        cumulative[i] = total_length;
    }
    const float close_dx = ordered[0].x - ordered[vertex_count - 1].x;
    const float close_dy = ordered[0].y - ordered[vertex_count - 1].y;
    total_length += std::sqrt(close_dx * close_dx + close_dy * close_dy);
    if (total_length <= 1e-4f) {
        return;
    }
    centerline_length_ = total_length;
    // Seed the debounce so the first SF crossing after spawn counts.
    arc_since_increment_ = total_length;

    centerline_vertices_.reserve(vertex_count);
    for (size_t i = 0; i < vertex_count; ++i) {
        CenterlineVertex vertex;
        vertex.point = ordered[i];
        vertex.cumulative_distance = cumulative[i];
        vertex.progress = cumulative[i] / total_length;
        vertex.index = static_cast<int>(i);
        centerline_vertices_.push_back(vertex);
    }

    std::vector<int> indices(centerline_vertices_.size());
    for (size_t i = 0; i < indices.size(); ++i) {
        indices[i] = static_cast<int>(i);
    }
    centerline_kd_root_ = BuildVertexKdTree(indices, 0, static_cast<int>(indices.size()), 0);

    BuildStartFinishSegment(start_finish_line, start_yaw);
    if (sf_line_valid_) {
        sf_arclength_ = ComputeStartFinishArclength();
    }
}

void AReferee::BuildStartFinishSegment(
    const std::vector<msr::airlib::CarApiBase::Point2D>& start_finish_line,
    float start_yaw)
{
    sf_line_valid_ = false;
    if (start_finish_line.size() != 4) {
        return;
    }

    // Pair-by-distance clustering: among the 3 distinct pairings of 4 points
    // into two pairs of two, pick the pairing that minimises the sum of
    // within-pair squared distances. Each pair represents the two big-orange
    // cones on one side of the track; the SF segment is the segment between
    // the two pair midpoints (i.e. across the track).
    const std::array<std::array<int, 4>, 3> pairings = {{
        {{0, 1, 2, 3}}, // (0,1) & (2,3)
        {{0, 2, 1, 3}}, // (0,2) & (1,3)
        {{0, 3, 1, 2}}, // (0,3) & (1,2)
    }};

    auto sq_dist = [](const msr::airlib::CarApiBase::Point2D& p,
                      const msr::airlib::CarApiBase::Point2D& q) {
        const float dx = p.x - q.x;
        const float dy = p.y - q.y;
        return dx * dx + dy * dy;
    };

    int best_pairing = 0;
    float best_cost = std::numeric_limits<float>::max();
    for (int i = 0; i < 3; ++i) {
        const auto& pr = pairings[i];
        const float c =
            sq_dist(start_finish_line[pr[0]], start_finish_line[pr[1]]) +
            sq_dist(start_finish_line[pr[2]], start_finish_line[pr[3]]);
        if (c < best_cost) {
            best_cost = c;
            best_pairing = i;
        }
    }

    const auto& pr = pairings[best_pairing];
    msr::airlib::CarApiBase::Point2D mid_a;
    mid_a.x = 0.5f * (start_finish_line[pr[0]].x + start_finish_line[pr[1]].x);
    mid_a.y = 0.5f * (start_finish_line[pr[0]].y + start_finish_line[pr[1]].y);
    msr::airlib::CarApiBase::Point2D mid_b;
    mid_b.x = 0.5f * (start_finish_line[pr[2]].x + start_finish_line[pr[3]].x);
    mid_b.y = 0.5f * (start_finish_line[pr[2]].y + start_finish_line[pr[3]].y);

    sf_a_ = mid_a;
    sf_b_ = mid_b;
    sf_forward_normal_.x = std::cos(start_yaw);
    sf_forward_normal_.y = std::sin(start_yaw);
    sf_line_valid_ = true;
}

float AReferee::ComputeStartFinishArclength() const
{
    if (!sf_line_valid_ || centerline_vertices_.size() < 3) {
        return 0.0f;
    }

    const int n = static_cast<int>(centerline_vertices_.size());
    // Walk every edge of the closed centerline, including the wrap edge from
    // vertex n-1 back to vertex 0. Pick the first edge whose midpoint
    // (foot-of-perpendicular) is closest to the SF segment to disambiguate
    // multiple intersections (the SF segment should only cross the centerline
    // once in practice, but be defensive).
    float best_distance = std::numeric_limits<float>::max();
    float best_arclength = 0.0f;
    bool found = false;

    for (int i = 0; i < n; ++i) {
        const int j = (i + 1) % n;
        const auto& a = centerline_vertices_[i].point;
        const auto& b = centerline_vertices_[j].point;
        if (!SegmentsIntersect(a, b, sf_a_, sf_b_)) {
            continue;
        }

        // Compute exact intersection parameter on edge a->b.
        const float rx = b.x - a.x;
        const float ry = b.y - a.y;
        const float sx = sf_b_.x - sf_a_.x;
        const float sy = sf_b_.y - sf_a_.y;
        const float denom = rx * sy - ry * sx;
        if (std::fabs(denom) < 1e-9f) {
            continue;
        }
        const float qx = sf_a_.x - a.x;
        const float qy = sf_a_.y - a.y;
        const float t = (qx * sy - qy * sx) / denom;
        if (t < 0.0f || t > 1.0f) {
            continue;
        }

        const float edge_length =
            (j == 0)
                ? (centerline_length_ - centerline_vertices_[i].cumulative_distance)
                : (centerline_vertices_[j].cumulative_distance -
                   centerline_vertices_[i].cumulative_distance);
        const float arclength = centerline_vertices_[i].cumulative_distance + t * edge_length;

        // Tie-break: prefer the intersection closest to sf_a_ to sf_b_ midpoint
        // (purely defensive; usually only one edge intersects).
        const float ix = a.x + t * rx;
        const float iy = a.y + t * ry;
        const float midx = 0.5f * (sf_a_.x + sf_b_.x);
        const float midy = 0.5f * (sf_a_.y + sf_b_.y);
        const float dx = ix - midx;
        const float dy = iy - midy;
        const float d = dx * dx + dy * dy;
        if (!found || d < best_distance) {
            best_distance = d;
            best_arclength = arclength;
            found = true;
        }
    }

    // Wrap arclength to [0, centerline_length_). An intersection at the
    // wrap edge (n-1 -> 0) with t=1.0 gives arclength == centerline_length_,
    // which represents the same physical point as arclength 0.
    if (found && centerline_length_ > 0.0f) {
        best_arclength = std::fmod(best_arclength, centerline_length_);
    }
    return found ? best_arclength : 0.0f;
}

float AReferee::NearestSegmentArclength(const msr::airlib::CarApiBase::Point2D& point, int nearest_vertex_index) const
{
    const int n = static_cast<int>(centerline_vertices_.size());
    if (n < 2 || nearest_vertex_index < 0 || nearest_vertex_index >= n) {
        return 0.0f;
    }

    auto eval_edge = [&](int i, int j, float& out_dist_sq, float& out_arclength) {
        const auto& a = centerline_vertices_[i].point;
        const auto& b = centerline_vertices_[j].point;
        const float rx = b.x - a.x;
        const float ry = b.y - a.y;
        const float edge_len_sq = rx * rx + ry * ry;
        float t = 0.0f;
        if (edge_len_sq > 1e-12f) {
            t = ((point.x - a.x) * rx + (point.y - a.y) * ry) / edge_len_sq;
            if (t < 0.0f) t = 0.0f;
            else if (t > 1.0f) t = 1.0f;
        }
        const float fx = a.x + t * rx;
        const float fy = a.y + t * ry;
        const float dx = point.x - fx;
        const float dy = point.y - fy;
        out_dist_sq = dx * dx + dy * dy;

        const float edge_length =
            (j == 0)
                ? (centerline_length_ - centerline_vertices_[i].cumulative_distance)
                : (centerline_vertices_[j].cumulative_distance -
                   centerline_vertices_[i].cumulative_distance);
        out_arclength = centerline_vertices_[i].cumulative_distance + t * edge_length;
    };

    const int prev_index = (nearest_vertex_index - 1 + n) % n;
    const int next_index = (nearest_vertex_index + 1) % n;

    float prev_dist_sq = 0.0f, prev_arclength = 0.0f;
    float next_dist_sq = 0.0f, next_arclength = 0.0f;
    eval_edge(prev_index, nearest_vertex_index, prev_dist_sq, prev_arclength);
    eval_edge(nearest_vertex_index, next_index, next_dist_sq, next_arclength);

    return (prev_dist_sq <= next_dist_sq) ? prev_arclength : next_arclength;
}

bool AReferee::SegmentsIntersect(
    const msr::airlib::CarApiBase::Point2D& a1,
    const msr::airlib::CarApiBase::Point2D& a2,
    const msr::airlib::CarApiBase::Point2D& b1,
    const msr::airlib::CarApiBase::Point2D& b2)
{
    auto cross = [](float ux, float uy, float vx, float vy) {
        return ux * vy - uy * vx;
    };
    const float rx = a2.x - a1.x;
    const float ry = a2.y - a1.y;
    const float sx = b2.x - b1.x;
    const float sy = b2.y - b1.y;
    const float denom = cross(rx, ry, sx, sy);
    if (std::fabs(denom) < 1e-9f) {
        return false; // Parallel or collinear; treat as no crossing.
    }
    const float qx = b1.x - a1.x;
    const float qy = b1.y - a1.y;
    const float t = cross(qx, qy, sx, sy) / denom;
    const float u = cross(qx, qy, rx, ry) / denom;
    return (t >= 0.0f && t <= 1.0f && u >= 0.0f && u <= 1.0f);
}

void AReferee::UpdateLapProgress(const msr::airlib::CarApiBase::Point2D& frontAxleMidpoint)
{
    const VertexProjection projection = ProjectNearestVertex(frontAxleMidpoint);
    if (!projection.valid) {
        state.laps = lap_progress_initialized_ ? static_cast<float>(completed_laps_) + current_lap_progress_ : 0.0f;
        return;
    }

    // Refine nearest-vertex hit to nearest-segment foot for a continuous
    // arclength reading that doesn't jitter along Voronoi ridges.
    const float arclength = NearestSegmentArclength(frontAxleMidpoint, projection.vertex_index);
    const float origin = sf_line_valid_ ? sf_arclength_ : 0.0f;
    float relative = arclength - origin;
    if (centerline_length_ > 0.0f) {
        relative = std::fmod(relative + centerline_length_, centerline_length_);
        if (relative < 0.0f) {
            relative += centerline_length_;
        }
        current_lap_progress_ = relative / centerline_length_;
    } else {
        current_lap_progress_ = 0.0f;
    }

    if (!has_prev_front_axle_) {
        prev_front_axle_ = frontAxleMidpoint;
        prev_arclength_ = arclength;
        // Note: we deliberately keep arc_since_increment_ at its LoadTrack
        // seed value (== centerline_length_) so the first forward SF crossing
        // after spawn counts despite the staging area being only ~6 m.
        has_prev_front_axle_ = true;
        lap_progress_initialized_ = true;
        state.laps = static_cast<float>(completed_laps_) + current_lap_progress_;
        return;
    }

    // Accumulate signed arclength delta since the last lap increment, with
    // cyclic unwrap. At odom rate the per-tick motion is far less than L/2,
    // so the sign of any wrap is unambiguous.
    if (centerline_length_ > 0.0f) {
        float delta = arclength - prev_arclength_;
        const float half_L = 0.5f * centerline_length_;
        if (delta > half_L) {
            delta -= centerline_length_;
        } else if (delta < -half_L) {
            delta += centerline_length_;
        }
        arc_since_increment_ += delta;
    }
    prev_arclength_ = arclength;

    // Lap counter: detect a forward, debounced crossing of the SF segment by
    // testing the strict intersection of the motion segment
    // (prev_front_axle_ -> frontAxleMidpoint) with (sf_a_ -> sf_b_). Gating on
    // net forward arclength since the last increment (>= half a lap) prevents
    // a forward+reverse oscillation across SF from double-counting.
    if (sf_line_valid_) {
        const float dx = frontAxleMidpoint.x - prev_front_axle_.x;
        const float dy = frontAxleMidpoint.y - prev_front_axle_.y;
        const float forward_dot = dx * sf_forward_normal_.x + dy * sf_forward_normal_.y;

        if (forward_dot > 0.0f
            && arc_since_increment_ >= lap_debounce_threshold_ * centerline_length_
            && SegmentsIntersect(prev_front_axle_, frontAxleMidpoint, sf_a_, sf_b_)) {
            ++completed_laps_;
            arc_since_increment_ = 0.0f;
        }
    }

    prev_front_axle_ = frontAxleMidpoint;
    state.laps = static_cast<float>(completed_laps_) + current_lap_progress_;
}

std::unique_ptr<AReferee::KdNode> AReferee::BuildVertexKdTree(std::vector<int>& indices, int begin, int end, int depth)
{
    if (begin >= end) {
        return nullptr;
    }

    const int axis = depth % 2;
    const int mid = begin + (end - begin) / 2;
    std::nth_element(indices.begin() + begin, indices.begin() + mid, indices.begin() + end,
        [this, axis](int lhs, int rhs) {
            const CenterlineVertex& left = centerline_vertices_[lhs];
            const CenterlineVertex& right = centerline_vertices_[rhs];
            return axis == 0 ? left.point.x < right.point.x : left.point.y < right.point.y;
        });

    std::unique_ptr<KdNode> node(new KdNode());
    node->vertex_index = indices[mid];
    node->axis = axis;
    node->left = BuildVertexKdTree(indices, begin, mid, depth + 1);
    node->right = BuildVertexKdTree(indices, mid + 1, end, depth + 1);

    const CenterlineVertex& vertex = centerline_vertices_[node->vertex_index];
    node->min_x = vertex.point.x;
    node->max_x = vertex.point.x;
    node->min_y = vertex.point.y;
    node->max_y = vertex.point.y;
    auto include_child_bounds = [node_ptr = node.get()](const std::unique_ptr<KdNode>& child) {
        if (!child) {
            return;
        }
        node_ptr->min_x = FMath::Min(node_ptr->min_x, child->min_x);
        node_ptr->max_x = FMath::Max(node_ptr->max_x, child->max_x);
        node_ptr->min_y = FMath::Min(node_ptr->min_y, child->min_y);
        node_ptr->max_y = FMath::Max(node_ptr->max_y, child->max_y);
    };
    include_child_bounds(node->left);
    include_child_bounds(node->right);
    return node;
}

void AReferee::SearchVertexKdTree(const KdNode* node, const msr::airlib::CarApiBase::Point2D& point, VertexProjection& best) const
{
    if (!node || BoundsDistanceSq(node, point) > best.distance_sq) {
        return;
    }

    const CenterlineVertex& vertex = centerline_vertices_[node->vertex_index];
    const float dx = point.x - vertex.point.x;
    const float dy = point.y - vertex.point.y;
    const float distance_sq = dx * dx + dy * dy;
    if (distance_sq < best.distance_sq) {
        best.valid = true;
        best.vertex_index = node->vertex_index;
        best.distance_sq = distance_sq;
    }

    const float left_dist_sq = node->left ? BoundsDistanceSq(node->left.get(), point) : std::numeric_limits<float>::max();
    const float right_dist_sq = node->right ? BoundsDistanceSq(node->right.get(), point) : std::numeric_limits<float>::max();
    if (left_dist_sq < right_dist_sq) {
        if (left_dist_sq <= best.distance_sq) SearchVertexKdTree(node->left.get(), point, best);
        if (right_dist_sq <= best.distance_sq) SearchVertexKdTree(node->right.get(), point, best);
    }
    else {
        if (right_dist_sq <= best.distance_sq) SearchVertexKdTree(node->right.get(), point, best);
        if (left_dist_sq <= best.distance_sq) SearchVertexKdTree(node->left.get(), point, best);
    }
}

AReferee::VertexProjection AReferee::ProjectNearestVertex(const msr::airlib::CarApiBase::Point2D& point) const
{
    VertexProjection best;
    if (!centerline_kd_root_ || centerline_vertices_.empty()) {
        return best;
    }

    SearchVertexKdTree(centerline_kd_root_.get(), point, best);
    return best;
}

float AReferee::BoundsDistanceSq(const KdNode* node, const msr::airlib::CarApiBase::Point2D& point) const
{
    const float dx = point.x < node->min_x ? node->min_x - point.x : (point.x > node->max_x ? point.x - node->max_x : 0.0f);
    const float dy = point.y < node->min_y ? node->min_y - point.y : (point.y > node->max_y ? point.y - node->max_y : 0.0f);
    return dx * dx + dy * dy;
}

int32 AReferee::AppendCone(FTransform transform, msr::airlib::CarApiBase::ConeColor color)
{
    msr::airlib::CarApiBase::Cone cone;
    cone.starting_location.x = transform.GetTranslation().X;
    cone.starting_location.y = transform.GetTranslation().Y;
    cone.position_x = transform.GetTranslation().X;
    cone.position_y = transform.GetTranslation().Y;
    cone.position_z = transform.GetTranslation().Z;
    cone.color = color;
    state.cones.push_back(cone);
    return static_cast<int32>(state.cones.size() - 1);
}

void AReferee::AppendYellowCone(FTransform transform) {
    AppendCone(transform, msr::airlib::CarApiBase::ConeColor::Yellow);
}

void AReferee::AppendBlueCone(FTransform transform) {
    AppendCone(transform, msr::airlib::CarApiBase::ConeColor::Blue);
}

void AReferee::AppendBigOrangeCone(FTransform transform){
    AppendCone(transform, msr::airlib::CarApiBase::ConeColor::OrangeLarge);
}

void AReferee::AppendSmallOrangeCone(FTransform transform){
    AppendCone(transform, msr::airlib::CarApiBase::ConeColor::OrangeSmall);
}

void AReferee::RegisterConeActor(AActor* actor, int32 cone_index)
{
    if (!actor || cone_index < 0 || static_cast<size_t>(cone_index) >= state.cones.size()) {
        return;
    }
    const FString cone_name = actor->GetName();
    cone_name_to_index_.Add(cone_name, cone_index);
    cone_name_to_actor_.Add(cone_name, actor);
    actor->OnActorHit.AddDynamic(this, &AReferee::ConeActorHit);
}

int32 AReferee::MarkConeDoo(const FString& cone_name, AActor* actor)
{
    if (counted_doo_cones_.Contains(cone_name)) {
        return state.doo_counter;
    }

    const int32* cone_index = cone_name_to_index_.Find(cone_name);
    if (!cone_index || *cone_index < 0 || static_cast<size_t>(*cone_index) >= state.cones.size() || !actor) {
        return state.doo_counter;
    }

    const FVector location = actor->GetActorLocation();
    const auto& cone = state.cones[*cone_index];
    const float dx = location.X - cone.starting_location.x;
    const float dy = location.Y - cone.starting_location.y;
    constexpr float doo_threshold_cm = 1.0f;
    if (dx * dx + dy * dy <= doo_threshold_cm * doo_threshold_cm) {
        return state.doo_counter;
    }

    counted_doo_cones_.Add(cone_name);
    return ++state.doo_counter;
}

void AReferee::ClearCones() {
    state.cones.clear();
    state.doo_counter = 0;
    state.laps = -1.0f;
    completed_laps_ = -1;
    current_lap_progress_ = 0.0f;
    lap_progress_initialized_ = false;
    has_prev_front_axle_ = false;
    prev_arclength_ = 0.0f;
    arc_since_increment_ = 0.0f;
    sf_line_valid_ = false;
    sf_arclength_ = 0.0f;
    cone_name_to_index_.Empty();
    cone_name_to_actor_.Empty();
    counted_doo_cones_.Empty();
}

void AReferee::LoadStartPos(FVector pos) {
    msr::airlib::CarApiBase::Point2D point;
    point.x = pos.X;
    point.y = pos.Y;
    state.car_start_location = point;
}
