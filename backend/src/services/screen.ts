import { prisma } from "../lib/prisma";
import { foldAz, sanitizeText } from "../lib/text";

export async function screen(
  userId: string,
  title: string,
  description: string,
  price: number,
  phone: string,
  id?: string,
  urls: string[] = [],
) {
  const clean = sanitizeText(title);
  const body = sanitizeText(description);
  const similar = await prisma.listing.findFirst({
    where: {
      id: id ? { not: id } : undefined,
      status: { in: ["PENDING", "ACTIVE"] },
      expiresAt: { gt: new Date() },
      OR: [
        { title: { equals: clean, mode: "insensitive" }, OR: [{ userId }, { phone }] },
        {
          description: { equals: body, mode: "insensitive" },
          price,
          title: { equals: clean, mode: "insensitive" },
        },
      ],
    },
    select: { publicNumber: true },
  });
  const reasons: string[] = [];
  if (similar) reasons.push("Oxşar elan #" + similar.publicNumber);
  const text = foldAz(clean + " " + body);
  if (
    /(beh|avans|evvelceden odenis|ilkin odenis).{0,32}(gonder|kocur|teleb|odeyin)|kart(in)? (pin|cvv)|sms kodu(nu)? (ver|gonder)/i.test(
      text,
    )
  )
    reasons.push("Öncədən ödəniş və ya məxfi kod tələbi");
  if (/https?:\/\/(bit\.ly|tinyurl\.com|t\.co)\//.test(text)) reasons.push("Qısaldılmış keçid");
  const words = await prisma.siteSetting.findUnique({ where: { key: "blockedWords" } });
  if (words?.value.split("\n").some((w) => w.trim() && text.includes(foldAz(w.trim()))))
    reasons.push("Qadağan olunmuş ifadə");
  if (urls.length) {
    const hashes = await prisma.fingerprint.findMany({ where: { url: { in: urls } } });
    const matches = hashes.length
      ? await prisma.fingerprint.findMany({
          where: { digest: { in: hashes.map((h) => h.digest) } },
          select: { url: true },
        })
      : [];
    const match = await prisma.listingImage.findFirst({
      where: {
        url: { in: [...urls, ...matches.map((m) => m.url)] },
        listing: {
          id: id ? { not: id } : undefined,
          status: { in: ["ACTIVE", "PENDING"] },
          expiresAt: { gt: new Date() },
        },
      },
      select: { listing: { select: { publicNumber: true } } },
    });
    if (match) reasons.push("Eyni şəkil #" + match.listing.publicNumber);
  }
  return reasons.join(" · ") || null;
}
