FROM rust:1.93-bookworm AS builder

ARG ZENOH_TS_COMMIT=178df70de81ae808ba27e519440139d008ab28c7

RUN apt-get -o Acquire::ForceIPv4=true update \
 && apt-get -o Acquire::ForceIPv4=true install -y --no-install-recommends git ca-certificates pkg-config libssl-dev \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /src
RUN git clone https://github.com/eclipse-zenoh/zenoh-ts.git . \
 && git checkout --detach "${ZENOH_TS_COMMIT}"

RUN cargo build --release --locked -p zenoh-bridge-remote-api

FROM debian:bookworm-slim

RUN apt-get -o Acquire::ForceIPv4=true update \
 && apt-get -o Acquire::ForceIPv4=true install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY --from=builder /src/target/release/zenoh-bridge-remote-api /usr/local/bin/zenoh-bridge-remote-api

ENTRYPOINT ["/usr/local/bin/zenoh-bridge-remote-api"]
CMD ["--config", "/etc/zenoh/zenohd-config.json5"]
