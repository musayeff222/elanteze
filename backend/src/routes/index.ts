import { toolsRouter } from "./tools";
import { market } from "./market";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../middleware/asyncHandler";
import { optionalAuth } from "../middleware/auth";
import { searches } from "./searches";
import { storeRouter } from "./stores";
import { Router } from "express";
import { adminRouter } from "./admin";
import { authRouter } from "./auth";
import { catalogRouter } from "./catalog";
import { favoriteRouter } from "./favorites";
import { listingRouter } from "./listings";
import { conversationRouter, messageRouter } from "./messages";
import { notificationRouter } from "./notifications";
import { offerRouter } from "./offers";
import { reportRouter } from "./reports";
import { reviewRouter } from "./reviews";
import { uploadRouter } from "./uploads";

export const apiRouter = Router();

apiRouter.use(
  asyncHandler(async (req, res, next) => {
    if (
      ["/auth/login", "/auth/me", "/auth/refresh", "/auth/logout", "/settings"].includes(req.path) ||
      req.path.startsWith("/admin/")
    )
      return next();
    const switchOn = await prisma.siteSetting.findUnique({ where: { key: "maintenance" } });
    if (switchOn?.value !== "true") return next();
    return optionalAuth(req, res, () => {
      if (req.user && ["ADMIN", "SUPER_ADMIN", "MODERATOR"].includes(req.user.role)) return next();
      res.status(503).json({ message: "Texniki işlər gedir", maintenance: true });
    });
  }),
);
apiRouter.use("/auth", authRouter);
apiRouter.use("/market", market, toolsRouter);
apiRouter.use("/listings", listingRouter);
apiRouter.use("/favorites", favoriteRouter);
apiRouter.use("/messages", messageRouter);
apiRouter.use("/conversations", conversationRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/reports", reportRouter);
apiRouter.use("/reviews", reviewRouter);
apiRouter.use("/offers", offerRouter);
apiRouter.use("/uploads", uploadRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/stores", storeRouter);
apiRouter.use("/searches", searches);
apiRouter.use(catalogRouter);
