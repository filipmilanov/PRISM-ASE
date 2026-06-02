# syntax=docker/dockerfile:1.7

FROM node:20-bookworm-slim AS frontend
WORKDIR /opt/fsds-monitor/frontend
COPY fsds-monitor/frontend/package*.json fsds-monitor/frontend/tsconfig.json fsds-monitor/frontend/vite.config.ts fsds-monitor/frontend/index.html ./
COPY fsds-monitor/frontend/src ./src
RUN npm ci && npm run build

FROM nginx:1.27-alpine
LABEL com.fsds.distributable="true"
RUN apk add --no-cache curl
COPY fsds-monitor/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /opt/fsds-monitor/frontend/dist /usr/share/nginx/html

EXPOSE 8088
CMD ["nginx", "-g", "daemon off;"]
