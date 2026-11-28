FROM oven/bun:1-alpine
WORKDIR /app
COPY package.json index.ts ./
EXPOSE 3000
CMD ["bun", "run", "index.ts"]
