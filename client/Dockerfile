FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
EXPOSE 5173
# Development server with hot reload (the compose file bind-mounts ./client).
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
