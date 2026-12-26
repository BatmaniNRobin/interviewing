FROM node:26-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=4173 DATA_FILE=/data/interview-db.json
COPY package.json ./
COPY server.js ./
COPY src ./src
COPY public ./public
COPY star-stories ./star-stories
COPY *.txt ./
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4173/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
