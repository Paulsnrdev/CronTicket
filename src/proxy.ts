import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Fast redirect to sign-in when there's no session cookie at all. This is UX only: the real
// check (is the session valid, is the role allowed) runs in each area's layout and in every action.
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/account/:path*", "/organizer/:path*", "/admin/:path*", "/scan/:path*"],
};
