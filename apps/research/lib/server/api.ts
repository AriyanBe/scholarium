import "server-only";
import { createApi } from "../../../../services/api/src/routes";
import { createWebHandler } from "../../../../services/api/src/web-handler";
const handler = createApi().then(createWebHandler);
export async function handleApi(request: Request) {
  return (await handler)(request);
}
