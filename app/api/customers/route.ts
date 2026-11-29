import { getDb, listCustomersWithSites } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { addCustomer } from "@/lib/trips/customers";
import { NewCustomerBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** GET /api/customers → CustomerWithSites[] */
export async function GET(): Promise<Response> {
  return handle(() => ok(listCustomersWithSites(getDb())));
}

/** POST /api/customers { name, nameHi?, aliases?, gstin?, mainPhone, defaultRepName, defaultRepNameHi?, defaultRepPhone } → Customer */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => ok(addCustomer(getDb(), await readBody(req, NewCustomerBodySchema)), 201));
}
