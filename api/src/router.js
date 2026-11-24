import { HttpError } from './http.js';

/** Routing by exact path and method: the API is a handful of fixed addresses. */
export class Router {
  #routes = new Map(); // path → Map(method → handler)

  on(method, path, handler) {
    if (!this.#routes.has(path)) this.#routes.set(path, new Map());
    this.#routes.get(path).set(method, handler);
    return this;
  }

  /** Run the handler for this request: handler(request, context). */
  handle(request, context) {
    const methods = this.#routes.get(context.url.pathname);
    if (!methods) throw new HttpError(404, 'not_found', 'There is no such API address.');
    const handler = methods.get(request.method);
    if (!handler) {
      const allow = [...methods.keys()].join(', ');
      throw new HttpError(405, 'method_not_allowed', `This address takes ${allow}.`, { headers: { allow } });
    }
    return handler(request, context);
  }
}
