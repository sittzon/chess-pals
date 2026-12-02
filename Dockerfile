# Chess Pals: no dependencies and no build step, so the image is Node and the source.
FROM node:22-alpine

ENV NODE_ENV=production PORT=8080 CHESS_CONTAINER=1
WORKDIR /app

# only what the server serves or runs (see .dockerignore)
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node shared ./shared
COPY --chown=node:node app ./app
COPY --chown=node:node public ./public
COPY --chown=node:node fieldkit ./fieldkit

USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1

CMD ["node", "server.js"]
