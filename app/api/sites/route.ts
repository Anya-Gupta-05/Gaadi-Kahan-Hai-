import { getDb, listSites } from "@/lib/db";
import { handle, ok, readBody, readQuery } from "@/lib/http";
import { addSite } from "@/lib/trips/customers";
import { NewSiteBodySchema, SitesQuerySchema } from "@/lib/types";

export const runtime = "nodejs";

/** GET /api/sites?customerId= → Site[] */
export async function GET(req: Request): Promise<Response> {
  return handle(() => ok(listSites(getDb(), readQuery(req, SitesQuerySchema).customerId)));
}

/** POST /api/sites { customerId, name, nameHi?, aliases?, address, pin, stateCode?, repName?, repNameHi?, repPhone?, weighbridgeId?, routeId? } → Site */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => ok(addSite(getDb(), await readBody(req, NewSiteBodySchema)), 201));
}
