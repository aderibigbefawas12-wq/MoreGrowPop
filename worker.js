// Cloudflare Worker entry for Pop Quiz Live.
// This is the front door: a Durable Object that starts your Node server
// (running in a Container) and forwards every request to it.
//
// Your actual app logic lives unchanged in server.js / public/ — this file
// only bridges Cloudflare's network to your container.

import { Container } from "cloudflare:containers";

export class PopQuizContainer extends Container {
  // defaultPort is the port your Node server listens on inside the container
  // (set via PORT=8080 in the Dockerfile). Cloudflare blocks requests until
  // the container is listening on it, so there's no race on startup.
  get defaultPort() {
    return 8080;
  }

  // Forward every HTTP request straight to the running Node server.
  async fetch(request) {
    return this.container.fetch(request);
  }
}

// The Worker's top-level fetch routes all traffic to a single container
// instance (one quiz event = one live server holding all the state).
export default {
  async fetch(request, env, ctx) {
    const id = ctx.durableObjectId;
    const container = new PopQuizContainer(id, env.POPQUIZ_CONTAINER);
    return container.fetch(request);
  }
};
