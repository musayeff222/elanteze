import { Router } from "express";
import { config } from "../config";
import { resetPasswordTemplate, verifyEmailTemplate } from "../emails/templates";
import { setAuthCookies, clearAuthCookies } from "../lib/cookies";
import { HttpError } from "../lib/errors";
import { sendMail } from "../lib/mailer";
import { hashPassword, phoneCode, randomToken, sha256, verifyPassword } from "../lib/password";
import { prisma } from "../lib/prisma";
import { normalizePhone, sanitizeText } from "../lib/text";
import { verifyAccessToken, signAccessToken, signRefreshToken, verifyRefreshToken } from "../lib/tokens";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { forgotSchema, loginSchema, passwordChangeSchema, profileSchema, registerSchema, resetSchema, verifyPhoneSchema } from "../schemas";
import { isOnline } from "../lib/presence";

export const authRouter = Router();

function sessionUser(user: {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: string;
  avatarUrl: string | null;
  bio: string | null;
  cityId: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: Date;
  city?: { id: string; name: string; slug: string } | null;
}) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    cityId: user.cityId,
    city: user.city ?? null,
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    createdAt: user.createdAt,
    isOnline: isOnline(user.id),
  };
}

async function issueSession(userId: string, role: "USER" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN", res: import("express").Response) {
  const device = (res.req.get("user-agent") || "Naməlum cihaz").slice(0,240);
  const refresh = signRefreshToken(userId);
  const session = await prisma.refreshToken.create({
    data: {
      userId,
      device, tokenHash: sha256(refresh),
      expiresAt: new Date(Date.now() + config.refreshTtlSec * 1000),
    },
  });
  setAuthCookies(res, signAccessToken({sub:userId,role,sid:session.id}), refresh);
}

authRouter.post(
  "/register",
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      firstName: string;
      lastName: string;
      phone: string;
      email: string;
      password: string;
    };
    let phone: string;
    try {
      phone = normalizePhone(body.phone);
    } catch {
      throw new HttpError(400, "Telefon nömrəsi düzgün deyil");
    }
    const email = body.email.toLowerCase();
    const exists = await prisma.user.findFirst({ where: { OR: [{ email }, { phone }] } });
    if (exists) throw new HttpError(409, "Bu e-poçt və ya telefon artıq qeydiyyatdadır");

    const emailToken = randomToken();
    const user = await prisma.user.create({
      data: {
        firstName: sanitizeText(body.firstName),
        lastName: sanitizeText(body.lastName),
        phone,
        email,
        passwordHash: await hashPassword(body.password),
        emailVerifyToken: sha256(emailToken),

      },
    });

    const verifyLink = `${config.frontendUrl}/email-tesdiq?token=${emailToken}`;
    const sent = await sendMail(user.email, verifyEmailTemplate(verifyLink)).then(r=>r.delivered).catch(()=>false);

    await issueSession(user.id, user.role, res);
    res.status(201).json({
      message: sent ? "Qeydiyyat tamamlandı. E-poçtunuzu yoxlayın." : process.env.STAGING_MODE === "true" ? "Test hesabı yaradıldı. Elanlar admin təsdiqinə göndərilir." : "Hesab yaradıldı. E-poçt göndərilmədi. Hesabdan yenidən cəhd edin.",
      user: sessionUser(user),
      ...(config.exposeDevTokens ? { devEmailToken: emailToken, devVerifyLink: verifyLink } : {}),
    });
  }),
);

authRouter.post(
  "/login",
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as { email: string; password: string };
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, include: { city: true } });
    if (!user || user.deletedAt) throw new HttpError(401, "E-poçt və ya şifrə yanlışdır");
    if (user.isBlocked || (user.suspendedUntil && user.suspendedUntil>new Date())) throw new HttpError(403, "Hesabınız bloklanıb");
    const ok = await verifyPassword(password, user.passwordHash);
    if(user.role!=="USER")await prisma.auditLog.create({data:{actorId:ok?user.id:null,entity:"User",entityId:user.id,action:ok?"STAFF_LOGIN":"STAFF_LOGIN_FAILED"}});
    if (!ok) throw new HttpError(401, "E-poçt və ya şifrə yanlışdır");
    await loginSession(user,req,res);
    res.json({ message: "Giriş uğurludur", user: sessionUser(user) });
  }),
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const refresh = req.cookies?.alver_refresh as string | undefined;
    if (refresh) {
      await prisma.refreshToken.updateMany({ where: { tokenHash: sha256(refresh) }, data: { revoked: true } });
    }
    clearAuthCookies(res);
    res.json({ message: "Çıxış edildi" });
  }),
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const refresh = req.cookies?.alver_refresh as string | undefined;
    if (!refresh) throw new HttpError(401, "Sessiya tapılmadı");
    let userId = "";
    try {
      userId = verifyRefreshToken(refresh).sub;
    } catch {
      clearAuthCookies(res);
      throw new HttpError(401, "Sessiya etibarsızdır");
    }
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refresh) } });
    if (!stored || stored.userId !== userId) {
      clearAuthCookies(res);
      throw new HttpError(401, "Sessiya etibarsızdır");
    }
    if (stored.revoked || stored.expiresAt < new Date()) {

      clearAuthCookies(res);
      throw new HttpError(401, "Sessiya etibarsızdır");
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.isBlocked || user.deletedAt || (user.suspendedUntil && user.suspendedUntil>new Date())) throw new HttpError(401, "Hesab aktiv deyil");
    const fresh=signRefreshToken(user.id);
    const changed=await prisma.refreshToken.updateMany({where:{id:stored.id,tokenHash:stored.tokenHash,revoked:false},data:{tokenHash:sha256(fresh),expiresAt:new Date(Date.now()+config.refreshTtlSec*1000)}});
    if(!changed.count) throw new HttpError(401,"Sessiya etibarsızdır");
    setAuthCookies(res,signAccessToken({sub:user.id,role:user.role,sid:stored.id}),fresh);
    res.json({ message: "Sessiya yeniləndi" });
  }),
);

authRouter.post(
  "/forgot-password",
  validate(forgotSchema),
  asyncHandler(async (req, res) => {
    if (config.isProd && !config.smtp.host) throw new HttpError(503,"Şifrə bərpası üçün e-poçt xidməti hələ qoşulmayıb.");
    const email = String(req.body.email).toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    let devResetLink: string | undefined;
    if (user && !user.deletedAt && !user.isBlocked) {
      const token = randomToken();
      await prisma.user.update({
        where: { id: user.id },
        data: { resetTokenHash: sha256(token), resetTokenExp: new Date(Date.now() + 30 * 60 * 1000) },
      });
      const link = `${config.frontendUrl}/sifre-yenile?token=${token}`;
      await sendMail(user.email, resetPasswordTemplate(link));
      if (config.exposeDevTokens) devResetLink = link;
    }
    res.json({
      message: "Əgər e-poçt ünvanı mövcuddursa, bərpa linki göndərildi.",
      ...(devResetLink ? { devResetLink } : {}),
    });
  }),
);

authRouter.post(
  "/reset-password",
  validate(resetSchema),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body as { token: string; password: string };
    const user = await prisma.user.findFirst({
      where: { resetTokenHash: sha256(token), resetTokenExp: { gt: new Date() } },
    });
    if (!user) throw new HttpError(400, "Bərpa linki etibarsızdır və ya vaxtı bitib");
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(password),
        resetTokenHash: null,
        resetTokenExp: null,
      },
    });
    await prisma.refreshToken.updateMany({ where: { userId: user.id }, data: { revoked: true } });
    res.json({ message: "Şifrə yeniləndi. İndi daxil ola bilərsiniz." });
  }),
);

authRouter.get(
  "/verify-email",
  asyncHandler(async (req, res) => {
    const token = String(req.query.token || "");
    if (!token) throw new HttpError(400, "Təsdiq tokeni yoxdur");
    const user = await prisma.user.findFirst({ where: { emailVerifyToken: sha256(token) } });
    if (!user) throw new HttpError(400, "Təsdiq linki etibarsızdır");
    await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true, emailVerifyToken: null } });
    res.json({ message: "E-poçt təsdiqləndi" });
  }),
);

authRouter.post(
  "/resend-email",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (user.emailVerified) {
      res.json({ message: "E-poçt artıq təsdiqlənib" });
      return;
    }
    if (config.isProd && !config.smtp.host) throw new HttpError(503,"E-poçt xidməti hələ qoşulmayıb.");
    const emailToken = randomToken();
    await prisma.user.update({ where: { id: user.id }, data: { emailVerifyToken: sha256(emailToken) } });
    const verifyLink = `${config.frontendUrl}/email-tesdiq?token=${emailToken}`;
    await sendMail(user.email, verifyEmailTemplate(verifyLink));
    res.json({
      message: "Təsdiq linki göndərildi",
      ...(config.exposeDevTokens ? { devEmailToken: emailToken, devVerifyLink: verifyLink } : {}),
    });
  }),
);

authRouter.post(
  "/verify-phone",
  requireAuth,
  validate(verifyPhoneSchema),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!user.phoneVerifyHash || !user.phoneVerifyExp || user.phoneVerifyExp < new Date()) {
      throw new HttpError(400, "Təsdiq kodunun vaxtı bitib. Yenidən kod istəyin.");
    }
    if (sha256(req.body.code) !== user.phoneVerifyHash) throw new HttpError(400, "Təsdiq kodu yanlışdır");
    await prisma.user.update({
      where: { id: user.id },
      data: { phoneVerified: true, phoneVerifyHash: null, phoneVerifyExp: null },
    });
    res.json({ message: "Telefon təsdiqləndi" });
  }),
);

authRouter.post(
  "/resend-phone",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (config.isProd && (!process.env.SMS_GATEWAY_URL?.startsWith("https://") || !process.env.SMS_GATEWAY_TOKEN)) throw new HttpError(503,"SMS xidməti qoşulmayıb");
    if (user.phoneVerifyExp && user.phoneVerifyExp.getTime()>Date.now()+540000) throw new HttpError(429,"Bir dəqiqə sonra yenidən cəhd edin");
    if (user.phoneVerified) {
      res.json({ message: "Telefon artıq təsdiqlənib" });
      return;
    }
    const code = phoneCode();
    await prisma.user.update({
      where: { id: user.id },
      data: { phoneVerifyHash: sha256(code), phoneVerifyExp: new Date(Date.now() + 10 * 60 * 1000) },
    });
    if (config.isProd) {
      const response = await fetch(process.env.SMS_GATEWAY_URL!, {
        method: "POST", redirect:"error", signal:AbortSignal.timeout(8000),
        headers: {Authorization:"Bearer "+process.env.SMS_GATEWAY_TOKEN,"Content-Type":"application/json"},
        body:JSON.stringify({to:user.phone, text:"Bərdədə.az təsdiq kodu: "+code})
      }).catch(()=>null);
      if (!response?.ok) {
        await prisma.user.updateMany({where:{id:user.id,phoneVerifyHash:sha256(code)},data:{phoneVerifyHash:null,phoneVerifyExp:null}});
        throw new HttpError(503,"SMS göndərilmədi. Yenidən cəhd edin.");
      }
    }
    res.json({
      message: "Təsdiq kodu göndərildi",
      ...(config.exposeDevTokens ? { devPhoneCode: code } : {}),
    });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      include: { city: { select: { id: true, name: true, slug: true } } },
    });
    res.json({ user: sessionUser(user) });
  }),
);

authRouter.patch(
  "/me",
  requireAuth,
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      firstName?: string;
      lastName?: string;
      bio?: string | null;
      cityId?: string | null;
      avatarUrl?: string | null;
    };
    if (body.cityId) {
      const city = await prisma.city.findUnique({ where: { id: body.cityId } });
      if (city?.slug !== "berde") throw new HttpError(400, "Yalnız Bərdə seçilə bilər");
    }
    if (body.avatarUrl && !body.avatarUrl.startsWith("/uploads/")) {
      throw new HttpError(400, "Profil şəkli etibarsızdır");
    }
    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        firstName: body.firstName ? sanitizeText(body.firstName) : undefined,
        lastName: body.lastName ? sanitizeText(body.lastName) : undefined,
        bio: body.bio === undefined ? undefined : body.bio ? sanitizeText(body.bio) : null,
        cityId: body.cityId === undefined ? undefined : body.cityId,
        avatarUrl: body.avatarUrl === undefined ? undefined : body.avatarUrl,
      },
      include: { city: true },
    });
    res.json({ message: "Profil yeniləndi", user: sessionUser(user) });
  }),
);

authRouter.patch(
  "/password",
  requireAuth,
  validate(passwordChangeSchema),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) throw new HttpError(400, "Cari şifrə yanlışdır");
    const sid=verifyAccessToken(req.cookies.alver_access).sid;
    await prisma.$transaction([
      prisma.user.update({where:{id:user.id,passwordHash:user.passwordHash},data:{passwordHash:await hashPassword(newPassword),resetTokenExp:null,resetTokenHash:null}}),
      prisma.refreshToken.updateMany({where:{userId:user.id,id:{not:sid}},data:{revoked:true}})
    ]);
    res.json({ message: "Şifrə dəyişdirildi" });
  }),
);

async function loginSession(user:{id:string;role:import("@prisma/client").Role},req:import("express").Request,res:import("express").Response){
    const previous=await prisma.refreshToken.findMany({where:{userId:user.id},select:{device:true},orderBy:{createdAt:"desc"},take:20});
    if(previous.length && !previous.some(r=>r.device===(req.get("user-agent")||"Naməlum cihaz").slice(0,240))){
      await prisma.notification.create({data:{userId:user.id,type:"ANNOUNCEMENT",title:"Yeni cihazdan giriş",body:"Bu siz deyilsinizsə bütün cihazlardan çıxın və şifrənizi dəyişin.",link:"/hesab"}});
    }
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
    await issueSession(user.id, user.role, res);
}

authRouter.get("/google",runGoogle());
function runGoogle(){
 return asyncHandler(async(req,res)=>{
 const client=process.env.GOOGLE_CLIENT_ID,secret=process.env.GOOGLE_CLIENT_SECRET;
 if(!client||!secret) throw new HttpError(503,"Google girişi aktiv deyil");
 const redirect_uri=new URL("/api/auth/google",config.frontendUrl).href;
 const opts={httpOnly:true,sameSite:"lax" as const,path:"/api/auth/google",secure:config.isProd};
 if(req.query.error)return res.redirect("/giris?google=cancel");
 if(!req.query.code){
 const state=randomToken();
 res.cookie("oauth_state",state,{...opts,maxAge:300000});
 return res.redirect("https://accounts.google.com/o/oauth2/v2/auth?"+new URLSearchParams({client_id:client,redirect_uri,response_type:"code",scope:"openid email",state,prompt:"select_account"}));
 }
 if(typeof req.query.code!=="string"||!req.cookies.oauth_state||req.query.state!==req.cookies.oauth_state) throw new HttpError(400,"Sessiya etibarsızdır");
 res.clearCookie("oauth_state",opts);
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({code:req.query.code,client_id:client,client_secret:secret,redirect_uri,grant_type:"authorization_code"}),signal:AbortSignal.timeout(8000)});
 if(!response.ok)return res.redirect("/giris?google=error");
 const token=await response.json() as {access_token?:string};
 if(!token.access_token)return res.redirect("/giris?google=error");
 const profile=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:"Bearer "+token.access_token},signal:AbortSignal.timeout(8000)});
 if(!profile.ok)return res.redirect("/giris?google=error");
 const info=await profile.json() as {email?:string;email_verified?:boolean;hd?:string};
 if(info.email_verified!==true||!info.email||(!info.hd&&!info.email.endsWith("@gmail.com")))return res.redirect("/giris?google=error");
 const user=await prisma.user.findFirst({where:{email:info.email.toLowerCase(),emailVerified:true,role:"USER",isBlocked:false,deletedAt:null}});
 if(!user||user.suspendedUntil&&user.suspendedUntil>new Date())return res.redirect("/giris?google=error");
 await loginSession(user,req,res);
 res.redirect("/hesab");
 });
}
