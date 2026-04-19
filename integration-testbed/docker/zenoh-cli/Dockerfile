# syntax=docker/dockerfile:1.6

FROM denoland/deno:debian AS builder

WORKDIR /opt/prism

COPY --from=testbed zenoh-cli /opt/prism/zenoh-cli
COPY --from=testbed ros2_ws/src/prism_msgs /opt/prism/ros2_ws/src/prism_msgs
COPY --from=testbed contracts /opt/prism/contracts
COPY --from=testbed docs/zenoh-protocol-pins.md /opt/prism/docs/zenoh-protocol-pins.md

# Build precondition checks: docs/zenoh-protocol-pins.md must exist and
# contracts/protocol.json must not contain any PHASE0_REQUIRED sentinels.
RUN test -f /opt/prism/docs/zenoh-protocol-pins.md \
 && if grep -q '"PHASE0_REQUIRED"' /opt/prism/contracts/protocol.json; then \
      echo "contracts/protocol.json still has PHASE0_REQUIRED sentinels" >&2; exit 1; \
    fi

WORKDIR /opt/prism/zenoh-cli

ENV PRISM_PROTOCOL_CONTRACT_PATH=/opt/prism/contracts/protocol.json

RUN deno task collect-schemas
RUN deno task check
RUN deno task test
RUN mkdir -p /out && deno compile -A --output /out/zenoh-cli src/cli.ts

FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY --from=builder /out/zenoh-cli /usr/local/bin/zenoh-cli
COPY --from=testbed contracts /opt/prism/contracts

ENV PRISM_PROTOCOL_CONTRACT_PATH=/opt/prism/contracts/protocol.json

CMD ["tail", "-f", "/dev/null"]
