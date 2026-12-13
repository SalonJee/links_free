FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN chmod +x scripts/docker-dev.sh

EXPOSE 8787

CMD ["sh", "./scripts/docker-dev.sh"]
