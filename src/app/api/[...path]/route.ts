import { dispatch } from "@/server/http/api";
import { routes } from "@/server/http/routes";

export const dynamic = "force-dynamic";

const handle = (request: Request) => dispatch(routes, request);

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
