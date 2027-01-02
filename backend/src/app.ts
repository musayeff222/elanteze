import { publicListing } from "./services/visibility";
import compression from "compression";
import path from "path";
import fs from "fs";
import { prisma } from "./lib/prisma";
import { asyncHandler } from "./middleware/asyncHandler";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { config } from "./config";
import { errorHandler, notFound } from "./middleware/error";
import { openApiDocument } from "./openapi";
import { apiRouter } from "./routes";

import {preview} from "./services/preview";
export function createApp(shell?: string) {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    }),
  );
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  if (process.env.STAGING_MODE === "true") app.use((_req, res, next) => { res.setHeader("X-Robots-Tag", "noindex, nofollow"); next(); });
  if (process.env.UPLOAD_STORAGE === "database") {
    app.get("/uploads/:filename", asyncHandler(async (req, res) => {
      const filename = req.params.filename;
      if (!/^[a-f0-9]{32}(_thumb)?\.(webp|mp4|webm)$/.test(filename)) { res.sendStatus(404); return; }
      const file = await prisma.stagingUpload.findUnique({ where: { name: filename } });
      if (!file) { res.sendStatus(404); return; }
      res.set("Cache-Control", "public, max-age=86400").type(file.contentType).send(Buffer.from(file.data));
    }));
  } else {
    app.use("/uploads", express.static(config.uploadDir, { index: false, dotfiles: "deny", fallthrough: false }));
  }
  app.get("/health", (_req, res) => { res.json({ status: "ok" }); });

  if (process.env.NODE_ENV !== "test") {
    app.use(
      "/api",
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 400,
        standardHeaders: true,
        legacyHeaders: false,
        message: { message: "Çox sayda sorğu göndərdiniz. Bir az sonra yenidən cəhd edin." },
      }),
    );
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      standardHeaders: true,
      legacyHeaders: false,
      message: { message: "Çox sayda cəhd edildi. Bir az gözləyin." },
    });
    app.use("/api/auth/login", authLimiter);
    app.use("/api/auth/register", authLimiter);
    app.use("/api/auth/forgot-password", authLimiter);
    app.use(["/api/auth/verify-phone","/api/auth/resend-phone","/api/auth/resend-email"], authLimiter);
  }

  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument, { customSiteTitle: "Bərdədə.az API" }));
  app.get("/api/openapi.json", (_req, res) => res.json(openApiDocument));
  app.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const { prisma } = await import("./lib/prisma");
      const listings = await prisma.listing.findMany({
        where: publicListing(),
        select: { slug: true, updatedAt: true },
        take: 48999,
        orderBy: { updatedAt: "desc" },
      });
      const categories=await prisma.category.findMany({where:{isActive:true,parentId:null},select:{slug:true},take:1000});
      const root=config.frontendUrl.replace(/\/$/,"");
      const pages=[root+"/",...categories.map(c=>root+"/kateqoriya/"+encodeURIComponent(c.slug))].map(url=>"<url><loc>"+url+"</loc></url>").join("");
      const urls = pages+listings
        .map(
          (listing) =>
            `<url><loc>${root}/elan/${encodeURIComponent(listing.slug)}</loc><lastmod>${listing.updatedAt.toISOString()}</lastmod></url>`,
        )
        .join("");
      res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
    } catch (error) {
      next(error);
    }
  });
  if (process.env.VERCEL) {
    let nextCheck=0;
    app.get(["/api/home","/api/listings/mine","/api/admin/listings"], asyncHandler(async (_req,_res,next)=>{
      if(Date.now()>nextCheck){
        nextCheck=Date.now()+15*60*1000;
        try { await (await import("./services/listings")).runExpiryJob(); }
        catch { nextCheck=0; console.error("Listing expiry job failed"); }
      }
      next();
    }));
  }
  app.get("/api/jobs/expiry",asyncHandler(async(req,res)=>{
    if(!process.env.CRON_SECRET||req.get("authorization")!=="Bearer "+process.env.CRON_SECRET)return res.sendStatus(403);
    await (await import("./services/listings")).runExpiryJob();
    res.set("Cache-Control","no-store").json({ok:true});
  }));
  app.use("/api", apiRouter);
  if(shell || process.env.SERVE_FRONTEND==="true"){
    const page=shell||fs.readFileSync(path.resolve(process.env.FRONTEND_DIST||"../frontend/dist","index.html"),"utf8");
    app.get("/elan/:slug",asyncHandler(async(req,res)=>{
      const result=await preview(req.params.slug,page);
      res.set("Cache-Control","private, no-store").status(result.status).type("html").send(result.html);
    }));
  }
  if (process.env.SERVE_FRONTEND === "true") {
    const frontendDir = path.resolve(process.env.FRONTEND_DIST || "../frontend/dist");
    if (!fs.existsSync(path.join(frontendDir, "index.html"))) throw new Error("Frontend build not found");
    app.use(express.static(frontendDir, { index: false }));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/uploads") || req.path.startsWith("/socket.io") || path.extname(req.path)) { next(); return; }
      res.sendFile(path.join(frontendDir, "index.html"));
    });
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
