import { handleApi } from "../../../lib/server/api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;
export { handleApi as GET, handleApi as POST, handleApi as DELETE, handleApi as HEAD, handleApi as OPTIONS };
