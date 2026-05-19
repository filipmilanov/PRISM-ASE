# syntax=docker/dockerfile:1.6

FROM denoland/deno:debian AS schemas

WORKDIR /opt/prism

COPY zenoh-cli /opt/prism/zenoh-cli
COPY ros2_ws/src/prism_msgs /opt/prism/ros2_ws/src/prism_msgs

WORKDIR /opt/prism/zenoh-cli
RUN deno task collect-schemas


FROM node:22-bookworm AS builder

WORKDIR /opt/prism

COPY viz-rerun/package.json viz-rerun/package-lock.json* /opt/prism/viz-rerun/
WORKDIR /opt/prism/viz-rerun
RUN npm install

WORKDIR /opt/prism
COPY viz-rerun /opt/prism/viz-rerun
COPY zenoh-cli /opt/prism/zenoh-cli
COPY --from=schemas /opt/prism/zenoh-cli/src/generated /opt/prism/zenoh-cli/src/generated
COPY contracts /opt/prism/contracts
COPY ros2_ws/src/prism_msgs /opt/prism/ros2_ws/src/prism_msgs

WORKDIR /opt/prism/viz-rerun
RUN mkdir -p public/contracts && cp /opt/prism/contracts/protocol.json public/contracts/protocol.json
RUN npm run typecheck
RUN npm run test
RUN npm run build

FROM node:22-bookworm-slim

WORKDIR /opt/prism/viz-rerun

COPY --from=builder /opt/prism/viz-rerun/package.json /opt/prism/viz-rerun/package.json
COPY --from=builder /opt/prism/viz-rerun/node_modules /opt/prism/viz-rerun/node_modules
COPY --from=builder /opt/prism/viz-rerun/dist /opt/prism/viz-rerun/dist

ENV PORT=8081

EXPOSE 8081

CMD ["npm", "run", "preview", "--", "--host", "0.0.0.0", "--port", "8081"]