# Dockerfile for Cloudflare Containers
# Builds your Pop Quiz Live Node server into a container image.
# Zero npm dependencies — just Node's built-in modules.

FROM node:20-alpine

WORKDIR /app

# Copy only what the server needs to run.
COPY package.json ./
COPY server.js ./
COPY public ./public

# Cloudflare Containers expect the app to listen on port 8080.
ENV PORT=8080
ENV HOST=0.0.0.0
# Set your host code here, or override it later in the Cloudflare dashboard
# (Settings → Variables) for a more secret value than the default.
# ENV ADMIN_CODE=YourSecretHostCode

EXPOSE 8080

# Start the server. It binds 0.0.0.0 and reads PORT/ADMIN_CODE from the env.
CMD ["node", "server.js"]
