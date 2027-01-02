import { Prisma } from "@prisma/client";

export function publicListing(status: "ACTIVE" | "SOLD" = "ACTIVE"): Prisma.ListingWhereInput {
  return { status, city: { slug: "berde" }, user: { deletedAt: null, isBlocked: false },
    ...(status === "ACTIVE" ? { expiresAt: { gt: new Date() } } : {}) };
}
