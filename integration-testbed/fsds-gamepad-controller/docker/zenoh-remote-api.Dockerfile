# syntax=docker/dockerfile:1.7

FROM rust:1.93-bookworm AS builder

ARG ZENOH_TS_COMMIT=178df70de81ae808ba27e519440139d008ab28c7

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates pkg-config libssl-dev

WORKDIR /src
RUN git clone https://github.com/eclipse-zenoh/zenoh-ts.git . \
 && git checkout --detach "${ZENOH_TS_COMMIT}"

RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,target=/src/target,sharing=locked \
    cargo build --release --locked -p zenoh-bridge-remote-api \
 && cp /src/target/release/zenoh-bridge-remote-api /tmp/zenoh-bridge-remote-api

FROM debian:bookworm-slim

LABEL com.fsds.distributable="true"

RUN apt-get update \
 && apt-get install -y --no-install-recommends bash ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

COPY --from=builder /tmp/zenoh-bridge-remote-api /usr/local/bin/zenoh-bridge-remote-api
COPY config/zenoh-remote-api.json5 /etc/zenoh/zenoh-remote-api.json5

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/zenoh-bridge-remote-api"]
CMD ["--config", "/etc/zenoh/zenoh-remote-api.json5"]
