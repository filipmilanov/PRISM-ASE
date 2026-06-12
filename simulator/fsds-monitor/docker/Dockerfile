# syntax=docker/dockerfile:1.7

FROM node:20-bookworm-slim AS frontend
WORKDIR /opt/simulator/fsds-monitor/frontend
COPY simulator/fsds-monitor/frontend/package*.json simulator/fsds-monitor/frontend/tsconfig.json simulator/fsds-monitor/frontend/vite.config.ts simulator/fsds-monitor/frontend/index.html ./
COPY simulator/fsds-monitor/frontend/src ./src
COPY ros2-dv-stack/contracts/protocol.json /opt/ros2-dv-stack/contracts/protocol.json
COPY frontend/src/lib/parameterCatalog.ts /opt/frontend/src/lib/parameterCatalog.ts
COPY frontend/src/constants.ts /opt/frontend/src/constants.ts
RUN npm ci && npm run build

FROM nginx:1.27-alpine
LABEL com.fsds.distributable="true"
RUN apk add --no-cache curl
COPY simulator/fsds-monitor/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /opt/simulator/fsds-monitor/frontend/dist /usr/share/nginx/html

EXPOSE 8088
CMD ["nginx", "-g", "daemon off;"]
