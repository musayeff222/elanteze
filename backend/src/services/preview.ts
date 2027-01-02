import { prisma } from "../lib/prisma";
import { config } from "../config";
import { publicListing } from "./visibility";

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function preview(slug: string, html: string) {
  const maintenance = await prisma.siteSetting.findUnique({ where: { key: "maintenance" } });
  if (maintenance?.value === "true") return { html, status: 503 };
  const item = await prisma.listing.findFirst({
    where: { slug, ...publicListing() },
    select: {
      slug: true,
      title: true,
      description: true,
      price: true,
      currency: true,
      condition: true,
      images: { select: { url: true }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1 },
    },
  });
  // Private listings still need the app shell for authenticated owner views.
  if (!item)
    return { html: html.replace("</head>", '<meta name="robots" content="noindex"></head>'), status: 404 };
  const origin = new URL(config.frontendUrl).origin,
    url = origin + "/elan/" + item.slug;
  const title = item.title + " · " + item.price + " AZN | Bərdədə.az",
    description = item.description.slice(0, 160);
  const image = item.images[0]?.url ? origin + item.images[0].url : undefined;
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: item.title,
    description,
    image,
    url,
    offers: {
      "@type": "Offer",
      price: item.price.toString(),
      priceCurrency: item.currency,
      url,
      availability: "https://schema.org/InStock",
      itemCondition:
        item.condition === "NEW" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
    },
  };
  const tags = Object.entries({ title, description, url, image, type: "product" })
    .filter(([, v]) => v)
    .map(([k, v]) => '<meta property="og:' + k + '" content="' + escapeHtml(v!) + '">')
    .join("");
  const head =
    "<title>" +
    escapeHtml(title) +
    '</title><meta name="description" content="' +
    escapeHtml(description) +
    '"><link rel="canonical" href="' +
    escapeHtml(url) +
    '">' +
    tags +
    '<script id="product-schema" type="application/ld+json">' +
    JSON.stringify(product).replace(/</g, "\\u003c") +
    "</script>";
  return {
    status: 200,
    html: html
      .replace(/<title>.*?<\/title>|<meta name="description"[^>]*>/g, "")
      .replace("</head>", () => head + "</head>"),
  };
}
