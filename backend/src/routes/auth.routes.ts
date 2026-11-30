import { Router } from "express";
import { OAuth2Client } from "google-auth-library";
import nodemailer from "nodemailer";
import prisma from "../config/database";
import { requireAuth, signUserToken } from "../middleware/auth.middleware";

const router = Router();

const oauth2Client = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI || "http://localhost:5000/api/auth/google/callback"
);

// 1. Redirect user to Google's real OAuth consent screen
router.get("/google", (_req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: ["profile", "email"],
    prompt: "select_account",
  });
  res.redirect(url);
});

// 2. Google OAuth callback
router.get("/google/callback", async (req, res) => {
  const code = req.query.code as string;
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

  if (!code) {
    return res.redirect(`${frontendUrl}/login?error=missing_code`);
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const ticket = await oauth2Client.verifyIdToken({
      idToken: tokens.id_token!,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload?.email) {
      return res.redirect(`${frontendUrl}/login?error=no_email`);
    }

    // Upsert user in PostgreSQL
    const user = await prisma.user.upsert({
      where: { email: payload.email },
      update: {
        googleId: payload.sub,
        name: payload.name || payload.email.split("@")[0],
        avatar: payload.picture || null,
      },
      create: {
        googleId: payload.sub,
        email: payload.email,
        name: payload.name || payload.email.split("@")[0],
        avatar: payload.picture || null,
      },
    });

    // Auto-provision an Ethereal SMTP sender if user doesn't have one yet
    const existingSenders = await prisma.sender.count({ where: { userId: user.id } });
    if (existingSenders === 0) {
      const testAccount = await nodemailer.createTestAccount();
      await prisma.sender.create({
        data: {
          userId: user.id,
          name: user.name || "ReachInbox Sender",
          email: testAccount.user,
          smtpHost: testAccount.smtp.host,
          smtpPort: testAccount.smtp.port,
          smtpUser: testAccount.user,
          smtpPassword: testAccount.pass,
          hourlyLimit: Number(process.env.MAX_EMAILS_PER_HOUR_PER_SENDER || 50),
          minDelaySeconds: Number(process.env.MIN_DELAY_SECONDS || 2),
        },
      });
    }

    const token = signUserToken({
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
    });

    const isProd = process.env.NODE_ENV === "production";
    res.cookie("token", token, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.redirect(`${frontendUrl}/?token=${token}`);
  } catch (err) {
    console.error("[Google OAuth Error]:", err);
    return res.redirect(`${frontendUrl}/login?error=oauth_failed`);
  }
});

// 3. Get currently logged-in user + their senders
router.get("/me", requireAuth, async (req, res) => {
  const authUser = (req as any).user;
  const user = await prisma.user.findUnique({
    where: { id: authUser.id },
    include: {
      senders: true,
      slackIntegration: {
        select: { isActive: true, teamName: true, channelName: true },
      },
    },
  });

  if (!user) {
    return res.status(404).json({ success: false, message: "User not found" });
  }

  return res.json({ success: true, user });
});

// 4. Logout
router.post("/logout", (_req, res) => {
  res.clearCookie("token");
  return res.json({ success: true, message: "Logged out" });
});

export default router;