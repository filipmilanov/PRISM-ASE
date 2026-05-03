# syntax=docker/dockerfile:1.7

FROM denoland/deno:debian AS builder

WORKDIR /opt/fsds-gamepad-controller
COPY . .

RUN deno task build

FROM debian:bookworm-slim

LABEL com.fsds.distributable="true"

RUN apt-get update \
 && apt-get install -y --no-install-recommends bash ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt/fsds-gamepad-controller/dist/fsds-gamepad-controller /usr/local/bin/fsds-gamepad-controller
COPY config /opt/fsds-gamepad-controller/config
COPY docker/entrypoint.sh /entrypoint.sh

WORKDIR /opt/fsds-gamepad-controller
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
