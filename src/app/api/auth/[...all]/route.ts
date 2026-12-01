import { getAuth } from "@/server/auth";

// Better Auth serves sign-in/up, OAuth callbacks, verification, password reset and admin endpoints.
export async function GET(request: Request) {
  return getAuth().handler(request);
}

export async function POST(request: Request) {
  return getAuth().handler(request);
}
