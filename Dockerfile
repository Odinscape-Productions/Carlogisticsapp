FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=8080 RELAY_DATA_DIR=/app/data
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY server ./server
COPY public ./public
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node", "server/index.js"]
