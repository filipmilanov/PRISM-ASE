# Zenoh Protocol Pins

Date: 2026-04-19

This document records the compatibility probe results for the custom `zenohd` image and the Deno-side `@eclipse-zenoh/zenoh-ts` client path. These values are the normative pins reflected in `contracts/protocol.json` and consumed by `zenoh-cli/`. Reproduction is documented in [scripts/zenoh-protocol-probe/README.md](../scripts/zenoh-protocol-probe/README.md).

## Pinned Inputs

| Item | Value |
| --- | --- |
| Custom router binary | `zenoh-bridge-remote-api` |
| Custom image source repo | `https://github.com/eclipse-zenoh/zenoh-ts` |
| Custom image source commit | `178df70de81ae808ba27e519440139d008ab28c7` |
| Workspace version at that commit | `1.9.0` |
| Deno client package | `@eclipse-zenoh/zenoh-ts@1.9.0` |
| Rust builder image in custom router Dockerfile | `rust:1.93-bookworm` |
| ROS runtime used for the probe | `ros:kilted` with `rmw_zenoh_cpp` |
| ROS domain used for all observations | `42` |

## Probe Setup

The compatibility probe used:

- a temporary `rclpy` stub node advertising `/prism/test_trigger` as `std_srvs/Trigger`
- a temporary `rclpy` publisher on `/prism/test_topic`
- Deno scripts using `@eclipse-zenoh/zenoh-ts@1.9.0` over the router WebSocket listener at `ws://zenohd:10000`

The end-to-end service round trip succeeded from Deno to the ROS stub service. The ROS stub logged receipt of the request, and the Deno client received the serialized `Trigger` response.

## Normative Pins

### Topic key-expression normalization

Observed topic sample:

```text
42/prism/test_topic/std_msgs::msg::dds_::String_/RIHS01_df668c740482bbd48fb39d76a70dfd4bd59db1288021743503259e948f6b1a18
```

Normalization rule:

- the key-expression format is `<domain_id>/<fully_qualified_name without leading slash>/<dds_type_name>/<type_hash>`
- the ROS leading slash is stripped, so `/prism/test_topic` becomes `prism/test_topic`

### Service key-expression

Observed service request and reply key-expression:

```text
42/prism/test_trigger/std_srvs::srv::dds_::Trigger_/RIHS01_eeff2cd6fa5ad9d27cdf4dec64818317839b62f212a91e6b5304b634b2062c5f
```

Pins:

- service requests use the same `<domain>/<normalized name>/<dds service type>/<service type hash>` pattern as topics
- the DDS service type for `std_srvs/Trigger` is `std_srvs::srv::dds_::Trigger_`
- the reply key-expression observed on the successful round trip was the same as the service key-expression above

### Request framing

Observed `std_srvs/Trigger` request payload:

```text
0001000000
```

Observed request attachment sample:

```text
0100000000000000077e4ac1a8aea71810aa28f39541db8041e39e21c86d716618
```

Interpretation:

- payload is the serialized ROS request body emitted by `rmw_zenoh_cpp`
- attachment carries `sequence_number`, `source_timestamp`, and client GID
- the attachment bytes on the wire follow Zenoh ext serialization as implemented in `rmw_zenoh_cpp::AttachmentData::serialize_to_zbytes()`

Important pin:

- the captured request attachment above is 33 bytes long
- the observed layout matches fixed-width little-endian `sequence_number` and `source_timestamp`, followed by a one-byte GID length and the 16-byte client GID
- for the captured request above, that means `8-byte sequence + 8-byte timestamp + 1-byte GID length + 16-byte GID`
- the exact attachment bytes vary across runs because they include timestamp and GID-derived data

### Reply framing

Observed `std_srvs/Trigger` reply payload:

```text
00010000010000001d0000007a656e6f682d70726f746f636f6c2d736572766963652d70726f626500
```

Observed reply attachment sample:

```text
0100000000000000b53ccca9a8aea71810aa28f39541db8041e39e21c86d716618
```

Interpretation:

- payload is the serialized ROS response body with `success = true`
- payload includes the probe response message string
- reply attachment preserves the original client sequence number and client GID, and replaces the timestamp with the service reply timestamp

## Additional Observations

Observed topic sample payload for `std_msgs/String`:

```text
000100001b0000007a656e6f682d70726f746f636f6c2d746f7069632d70726f626500
```

Observed topic sample attachment sample:

```text
2d00000000000000779e5dd7aaaea71810f785b08c7d1183b3cc955b738d00eadf
```

This confirms that topic publications use the same attachment field set as requests and replies: sequence number, timestamp, and publisher GID.

## Evidence Summary

These live checks were completed:

- `docker compose --env-file .env.example up -d zenohd`
- a temporary `rclpy` probe node advertised `/prism/test_trigger` and published `/prism/test_topic`
- a temporary Deno queryable captured a real ROS-emitted `Trigger` request, which established the exact request payload and attachment encoding
- a temporary Deno client replayed the captured request framing to the ROS stub service and received a successful reply over the custom router WebSocket path

Reproduction details for the Docker-based probe flow are documented in [scripts/zenoh-protocol-probe/README.md](../scripts/zenoh-protocol-probe/README.md).

## Downstream Use

The pinned values in this document are now reflected in `contracts/protocol.json`
for the runtime topics, services, and request/reply framing fields.
