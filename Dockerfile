FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json pnpm-lock.yaml ./
RUN npm install -g pnpm@10 && pnpm install --frozen-lockfile --ignore-scripts
COPY *.mjs ./
COPY public ./public
COPY app ./app
COPY lib ./lib
COPY next.config.mjs ./
RUN pnpm build && chown -R node:node .next
ENV NODE_ENV=production
RUN mkdir data && chown node data
ENV HOST=0.0.0.0 PORT=3000 COOKIE_SECURE=1
USER node
EXPOSE 3000
CMD ["node","tree.mjs"]