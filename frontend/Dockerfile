FROM node:20-slim
WORKDIR /app
EXPOSE 5173
ENTRYPOINT ["bash", "-c", "npm install && exec npm run dev -- --host 0.0.0.0"]
