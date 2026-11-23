// Framework-independent contracts; import only from server entry points.
export interface ApiRequest {
  headers: { authorization?: string };
  query: unknown;
  body: unknown;
  log: { warn(fields: object, message: string): void };
}
export interface ApiReply {
  header(name: string, value: string): ApiReply;
  code(status: number): ApiReply;
  type(value: string): ApiReply;
  send(value: unknown): unknown;
  raw: {
    destroyed: boolean;
    once(event: string, listener: () => void): unknown;
    off(event: string, listener: () => void): unknown;
  };
}
export type ApiHandler = (
  request: ApiRequest,
  reply: ApiReply,
) => Promise<unknown>;
export type ApiOptions = {
  bodyLimit?: number;
  exposeHeadRoute?: boolean;
  config?: { rateLimit: { max: number; timeWindow: string } };
};
export class ApiRouter {
  readonly routes: {
    method: "GET" | "POST" | "DELETE";
    path: string;
    options: ApiOptions;
    handler: ApiHandler;
  }[] = [];
  errorHandler!: (
    error: unknown,
    request: ApiRequest,
    reply: ApiReply,
  ) => unknown;
  setErrorHandler(handler: ApiRouter["errorHandler"]) {
    this.errorHandler = handler;
  }
  private add(
    method: "GET" | "POST" | "DELETE",
    path: string,
    options: ApiOptions | ApiHandler,
    handler?: ApiHandler,
  ) {
    this.routes.push({
      method,
      path,
      options: typeof options === "function" ? {} : options,
      handler: typeof options === "function" ? options : handler!,
    });
  }
  get(path: string, handler: ApiHandler): void;
  get(path: string, options: ApiOptions, handler: ApiHandler): void;
  get(path: string, options: ApiOptions | ApiHandler, handler?: ApiHandler) {
    this.add("GET", path, options, handler);
  }
  post(path: string, handler: ApiHandler): void;
  post(path: string, options: ApiOptions, handler: ApiHandler): void;
  post(path: string, options: ApiOptions | ApiHandler, handler?: ApiHandler) {
    this.add("POST", path, options, handler);
  }
  delete(path: string, handler: ApiHandler): void;
  delete(path: string, options: ApiOptions, handler: ApiHandler): void;
  delete(path: string, options: ApiOptions | ApiHandler, handler?: ApiHandler) {
    this.add("DELETE", path, options, handler);
  }
}
