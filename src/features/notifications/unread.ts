import "server-only";

import { cache } from "react";

import { getDb } from "@/db";

import { countUnread } from "./queries";

// Cached per request: the header and the account nav both show it.
export const getUnreadCount = cache((userId: string) => countUnread(getDb(), userId));
