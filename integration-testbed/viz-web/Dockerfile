# syntax=docker/dockerfile:1.6

FROM denoland/deno:debian AS builder

WORKDIR /opt/prism

COPY viz-web /opt/prism/viz-web
COPY zenoh-cli /opt/prism/zenoh-cli
COPY contracts /opt/prism/contracts
COPY ros2_ws/src/prism_msgs /opt/prism/ros2_ws/src/prism_msgs

WORKDIR /opt/prism/zenoh-cli
RUN deno task collect-schemas

WORKDIR /opt/prism/viz-web
RUN deno task check
RUN deno task test
RUN deno task build

FROM denoland/deno:debian

WORKDIR /opt/prism/viz-web

COPY --from=builder /opt/prism/viz-web/dist /opt/prism/viz-web/dist
COPY --from=builder /opt/prism/viz-web/serve.ts /opt/prism/viz-web/serve.ts
COPY --from=builder /opt/prism/viz-web/deno.json /opt/prism/viz-web/deno.json

ENV PORT=8080

EXPOSE 8080

CMD ["deno", "run", "--allow-net=0.0.0.0:8080", "--allow-read=/opt/prism/viz-web/dist", "--allow-env=PORT", "serve.ts"]
