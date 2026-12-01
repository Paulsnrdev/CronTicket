import { bigint, customType, timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid().primaryKey().defaultRandom();

export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const timestamps = {
  createdAt: createdAt(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// Money is always an integer in kobo (minor units). "number" mode is exact up to 2^53 kobo.
export const money = () => bigint({ mode: "number" });

export const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});
