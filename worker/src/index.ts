import { createApp } from "./app";
import type { Env } from "./env";

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> | Response {
    const app = createApp({ env });
    return app.fetch(request, env, ctx);
  },
};
