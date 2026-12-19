import { control } from "@/server/http/control";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  return control(request, (await context.params).action);
}
