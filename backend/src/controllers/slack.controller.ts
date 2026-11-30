import { Request, Response } from "express";
import {
  disconnectSlack,
  getSlackAuthUrl,
  getSlackStatus,
  handleSlackCallback,
} from "../services/slack.service";

export const connectSlack = (req: Request, res: Response) => {
  // Supports authenticated req.user?.id or ?userId= during Postman/pre-OAuth testing
  const userId = (req as any).user?.id || (req.query.userId as string);
  if (!userId) {
    return res.status(400).json({ success: false, message: "userId is required" });
  }

  const url = getSlackAuthUrl(userId);
  return res.json({ success: true, url });
};

export const slackCallback = async (req: Request, res: Response) => {
  const { code, state, error } = req.query as Record<string, string>;
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

  if (error || !code || !state) {
    return res.redirect(`${frontendUrl}?slack=error`);
  }

  try {
    await handleSlackCallback(code, state);
    return res.redirect(`${frontendUrl}?slack=connected`);
  } catch (err) {
    console.error("[Slack OAuth Callback Error]:", err);
    return res.redirect(`${frontendUrl}?slack=error`);
  }
};

export const slackStatus = async (req: Request, res: Response) => {
  const userId = (req as any).user?.id || (req.query.userId as string);
  if (!userId) {
    return res.status(400).json({ success: false, message: "userId is required" });
  }

  const status = await getSlackStatus(userId);
  return res.json({ success: true, ...status });
};

export const disconnectSlackHandler = async (req: Request, res: Response) => {
  const userId = (req as any).user?.id || req.body?.userId;
  if (!userId) {
    return res.status(400).json({ success: false, message: "userId is required" });
  }

  await disconnectSlack(userId);
  return res.json({ success: true, message: "Slack disconnected" });
};