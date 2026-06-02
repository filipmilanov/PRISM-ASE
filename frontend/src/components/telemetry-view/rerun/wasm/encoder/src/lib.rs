use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine as _;
use re_chunk::{Chunk, RowId};
use re_log_encoding::{CrateVersion, Encoder, EncodingOptions};
use re_log_types::{LogMsg, SetStoreInfo, StoreId, StoreInfo, StoreKind, StoreSource, TimeCell, TimePoint};
use re_sdk_types::archetypes::{
    Asset3D, Boxes3D, InstancePoses3D, LineStrips3D, Pinhole, Points3D, RecordingInfo, Scalars,
    StateChange, TextLog, Transform3D, ViewCoordinates,
};
use re_sdk_types::components::Color;
use re_sdk_types::datatypes::Quaternion;
use serde::Deserialize;
use wasm_bindgen::prelude::*;

#[derive(Debug, Deserialize)]
#[serde(tag = "type")]
enum EncodeCommand {
    #[serde(rename = "points3d")]
    Points3D {
        entity_path: String,
        positions: Vec<[f32; 3]>,
        colors: Option<Vec<[u8; 4]>>,
        radii: Option<Vec<f32>>,
        static_: Option<bool>,
        timeline_ns: Option<i64>,
    },
    #[serde(rename = "line_strips3d")]
    LineStrips3D {
        entity_path: String,
        strips: Vec<Vec<[f32; 3]>>,
        colors: Option<Vec<[u8; 4]>>,
        radii: Option<Vec<f32>>,
        static_: Option<bool>,
        timeline_ns: Option<i64>,
    },
    #[serde(rename = "boxes3d")]
    Boxes3D {
        entity_path: String,
        centers: Vec<[f32; 3]>,
        sizes: Vec<[f32; 3]>,
        colors: Option<Vec<[u8; 4]>>,
        static_: Option<bool>,
        timeline_ns: Option<i64>,
    },
    #[serde(rename = "asset3d")]
    Asset3D {
        entity_path: String,
        blob_base64: String,
        media_type: Option<String>,
        static_: Option<bool>,
    },
    #[serde(rename = "instance_poses3d")]
    InstancePoses3D {
        entity_path: String,
        translations: Vec<[f32; 3]>,
        quaternions: Option<Vec<[f32; 4]>>,
        scales: Option<Vec<[f32; 3]>>,
        clear: Option<bool>,
        static_: Option<bool>,
        timeline_ns: Option<i64>,
    },
    #[serde(rename = "transform3d")]
    Transform3D {
        entity_path: String,
        translation: [f32; 3],
        yaw_rad: f32,
        rotation_axis: Option<String>,
        scale: Option<[f32; 3]>,
        static_: Option<bool>,
        timeline_ns: Option<i64>,
    },
    #[serde(rename = "pinhole")]
    Pinhole {
        entity_path: String,
        fov_y_rad: f32,
        aspect_ratio: f32,
        camera_xyz: Option<String>,
        static_: Option<bool>,
    },
    #[serde(rename = "view_coordinates")]
    ViewCoordinates {
        entity_path: String,
    },
    #[serde(rename = "scalar")]
    Scalar {
        entity_path: String,
        value: f64,
        timeline_ns: Option<i64>,
    },
    #[serde(rename = "text_log")]
    TextLog {
        entity_path: String,
        text: String,
        timeline_ns: Option<i64>,
    },
    #[serde(rename = "state_change")]
    StateChange {
        entity_path: String,
        state: String,
        timeline_ns: Option<i64>,
    },
}

#[wasm_bindgen]
pub struct RerunWasmEncoder {
    store_id: StoreId,
    recording_name: Option<String>,
}

#[wasm_bindgen]
impl RerunWasmEncoder {
    #[wasm_bindgen(constructor)]
    pub fn new(application_id: &str, recording_name: Option<String>) -> Result<RerunWasmEncoder, JsValue> {
        let store_id = match &recording_name {
            Some(name) => {
                StoreId::recording(application_id.to_owned(), name.clone())
            }
            None => StoreId::random(StoreKind::Recording, application_id.to_owned()),
        };
        Ok(Self { store_id, recording_name })
    }

    pub fn drain_initial_rrd(&self) -> Vec<u8> {
        Vec::new()
    }

    pub fn encode_json(&mut self, command_json: &str) -> Result<Vec<u8>, JsValue> {
        let command: EncodeCommand = serde_json::from_str(command_json).map_err(to_js_error)?;
        let message = self.build_message(command)?;

        self.encode_rrd_file([message])
    }

    pub fn encode_json_batch(&mut self, commands_json: &str) -> Result<Vec<u8>, JsValue> {
        let commands: Vec<EncodeCommand> = serde_json::from_str(commands_json).map_err(to_js_error)?;
        let messages = commands
            .into_iter()
            .map(|command| self.build_message(command))
            .collect::<Result<Vec<_>, _>>()?;

        self.encode_rrd_file(messages)
    }
}

impl RerunWasmEncoder {
    fn build_message(&mut self, command: EncodeCommand) -> Result<LogMsg, JsValue> {
        match command {
            EncodeCommand::Points3D {
                entity_path,
                positions,
                colors,
                radii,
                static_,
                timeline_ns,
            } => {
                let mut points = Points3D::new(positions);
                if let Some(colors) = colors {
                    points = points.with_colors(colors.into_iter().map(Color::from));
                }
                if let Some(radii) = radii {
                    points = points.with_radii(radii);
                }

                let timepoint = build_timepoint(static_.unwrap_or(false), timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &points)
            }
            EncodeCommand::LineStrips3D {
                entity_path,
                strips,
                colors,
                radii,
                static_,
                timeline_ns,
            } => {
                let mut lines = LineStrips3D::new(strips);
                if let Some(colors) = colors {
                    lines = lines.with_colors(colors.into_iter().map(Color::from));
                }
                if let Some(radii) = radii {
                    lines = lines.with_radii(radii);
                }
                let timepoint = build_timepoint(static_.unwrap_or(false), timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &lines)
            }
            EncodeCommand::Boxes3D {
                entity_path,
                centers,
                sizes,
                colors,
                static_,
                timeline_ns,
            } => {
                let mut boxes = Boxes3D::from_centers_and_sizes(centers, sizes);
                if let Some(colors) = colors {
                    boxes = boxes.with_colors(colors.into_iter().map(Color::from));
                }
                let timepoint = build_timepoint(static_.unwrap_or(false), timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &boxes)
            }
            EncodeCommand::Asset3D {
                entity_path,
                blob_base64,
                media_type,
                static_,
            } => {
                let contents = BASE64_STANDARD
                    .decode(blob_base64.as_bytes())
                    .map_err(to_js_error)?;
                let media_type = media_type
                    .as_deref()
                    .and_then(parse_media_type);
                let asset = Asset3D::from_file_contents(contents, media_type);
                let timepoint = build_timepoint(static_.unwrap_or(true), None);
                self.build_archetype_msg(entity_path, timepoint, &asset)
            }
            EncodeCommand::InstancePoses3D {
                entity_path,
                translations,
                quaternions,
                scales,
                clear,
                static_,
                timeline_ns,
            } => {
                let poses = if clear.unwrap_or(false) {
                    InstancePoses3D::clear_fields()
                } else {
                    let mut poses = InstancePoses3D::new().with_translations(translations);
                    if let Some(quaternions) = quaternions {
                        poses = poses.with_quaternions(quaternions);
                    }
                    if let Some(scales) = scales {
                        poses = poses.with_scales(scales);
                    }
                    poses
                };
                let timepoint = build_timepoint(static_.unwrap_or(false), timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &poses)
            }
            EncodeCommand::Transform3D {
                entity_path,
                translation,
                yaw_rad,
                rotation_axis,
                scale,
                static_,
                timeline_ns,
            } => {
                let half_yaw = yaw_rad * 0.5;
                let quaternion = match rotation_axis.as_deref() {
                    Some("x") => Quaternion::from_xyzw([half_yaw.sin(), 0.0, 0.0, half_yaw.cos()]),
                    Some("y") => Quaternion::from_xyzw([0.0, half_yaw.sin(), 0.0, half_yaw.cos()]),
                    _ => Quaternion::from_xyzw([0.0, 0.0, half_yaw.sin(), half_yaw.cos()]),
                };
                let mut transform = Transform3D::from_translation(translation).with_quaternion(quaternion);
                if let Some(scale) = scale {
                    transform = transform.with_scale(scale);
                }
                let timepoint = build_timepoint(static_.unwrap_or(false), timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &transform)
            }
            EncodeCommand::Pinhole {
                entity_path,
                fov_y_rad,
                aspect_ratio,
                camera_xyz,
                static_,
            } => {
                let pinhole = match camera_xyz.as_deref() {
                    Some("FLU") => Pinhole::from_fov_and_aspect_ratio(fov_y_rad, aspect_ratio)
                        .with_camera_xyz(re_sdk_types::components::ViewCoordinates::FLU),
                    _ => Pinhole::from_fov_and_aspect_ratio(fov_y_rad, aspect_ratio)
                        .with_camera_xyz(re_sdk_types::components::ViewCoordinates::RDF),
                };
                let timepoint = build_timepoint(static_.unwrap_or(true), None);
                self.build_archetype_msg(entity_path, timepoint, &pinhole)
            }
            EncodeCommand::ViewCoordinates { entity_path } => {
                let view_coordinates = ViewCoordinates::FLU();
                let timepoint = TimePoint::STATIC;
                self.build_archetype_msg(entity_path, timepoint, &view_coordinates)
            }
            EncodeCommand::Scalar {
                entity_path,
                value,
                timeline_ns,
            } => {
                let scalar = Scalars::single(value);
                let timepoint = build_timepoint(false, timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &scalar)
            }
            EncodeCommand::TextLog {
                entity_path,
                text,
                timeline_ns,
            } => {
                let text_log = TextLog::new(text);
                let timepoint = build_timepoint(false, timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &text_log)
            }
            EncodeCommand::StateChange {
                entity_path,
                state,
                timeline_ns,
            } => {
                let state_change = StateChange::new().with_state(state);
                let timepoint = build_timepoint(false, timeline_ns);
                self.build_archetype_msg(entity_path, timepoint, &state_change)
            }
        }
    }
}

impl RerunWasmEncoder {
    fn build_store_info_msg(&self) -> LogMsg {
        let info = StoreInfo::new(
            self.store_id.clone(),
            StoreSource::Other("prism-viz-rerun browser".to_owned()),
        );
        LogMsg::SetStoreInfo(SetStoreInfo {
            row_id: RowId::new().as_tuid(),
            info,
        })
    }

    fn build_recording_info_msg(&self) -> Result<LogMsg, JsValue> {
        use re_log_types::EntityPath;
        let mut info = RecordingInfo::new();
        if let Some(name) = &self.recording_name {
            info = info.with_name(name.as_str());
        }
        self.build_archetype_msg(
            EntityPath::properties().to_string(),
            TimePoint::STATIC,
            &info,
        )
    }

    fn build_chunk_msg(&self, chunk: Chunk) -> Result<LogMsg, JsValue> {
        let arrow_msg = chunk.to_arrow_msg().map_err(to_js_error)?;
        Ok(LogMsg::ArrowMsg(self.store_id.clone(), arrow_msg))
    }

    fn build_archetype_msg(
        &self,
        entity_path: String,
        timepoint: TimePoint,
        archetype: &dyn re_sdk_types::AsComponents,
    ) -> Result<LogMsg, JsValue> {
        let chunk = Chunk::builder(entity_path)
            .with_archetype_auto_row(timepoint, archetype)
            .build()
            .map_err(to_js_error)?;
        self.build_chunk_msg(chunk)
    }

    fn encode_rrd_file(&self, messages: impl IntoIterator<Item = LogMsg>) -> Result<Vec<u8>, JsValue> {
        let mut encoder = Encoder::new_eager(
            CrateVersion::LOCAL,
            EncodingOptions::PROTOBUF_COMPRESSED,
            Vec::new(),
        )
        .map_err(to_js_error)?;

        encoder.append(&self.build_store_info_msg()).map_err(to_js_error)?;
        if let Ok(msg) = self.build_recording_info_msg() {
            encoder.append(&msg).map_err(to_js_error)?;
        }
        for message in messages {
            encoder.append(&message).map_err(to_js_error)?;
        }
        encoder.finish().map_err(to_js_error)?;
        encoder.into_inner().map_err(to_js_error)
    }
}

fn build_timepoint(static_: bool, timeline_ns: Option<i64>) -> TimePoint {
    if static_ {
        TimePoint::STATIC
    } else if let Some(ns) = timeline_ns {
        TimePoint::default().with_index("ros_time", TimeCell::from_duration_nanos(ns))
    } else {
        TimePoint::default()
    }
}

fn parse_media_type(value: &str) -> Option<re_sdk_types::components::MediaType> {
    match value {
        "model/gltf-binary" | "glb" => Some(re_sdk_types::components::MediaType::glb()),
        "model/gltf+json" | "gltf" => Some(re_sdk_types::components::MediaType::gltf()),
        "model/obj" | "obj" => Some(re_sdk_types::components::MediaType::obj()),
        "model/stl" | "stl" => Some(re_sdk_types::components::MediaType::stl()),
        _ => None,
    }
}

fn to_js_error(error: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_encoded_payload_is_a_complete_rrd_stream() {
        let mut encoder = new_test_encoder();
        assert!(encoder.drain_initial_rrd().is_empty());

        let first = encode_test_json(
            &mut encoder,
            r#"{"type":"scalar","entity_path":"/telemetry/speed_mps","value":3.5,"timeline_ns":1}"#,
        );
        let second = encode_test_json(
            &mut encoder,
            r#"{"type":"text_log","entity_path":"/events/status","text":"ok","timeline_ns":2}"#,
        );

        assert_eq!(&first[..4], b"RRF2");
        assert_eq!(&second[..4], b"RRF2");
        assert_ne!(&second[..4], &[2, 0, 0, 0]);
    }

    fn new_test_encoder() -> RerunWasmEncoder {
        match RerunWasmEncoder::new("test", None) {
            Ok(encoder) => encoder,
            Err(error) => panic!("failed to construct encoder: {error:?}"),
        }
    }

    fn encode_test_json(encoder: &mut RerunWasmEncoder, json: &str) -> Vec<u8> {
        match encoder.encode_json(json) {
            Ok(bytes) => bytes,
            Err(error) => panic!("failed to encode json: {error:?}"),
        }
    }
}
