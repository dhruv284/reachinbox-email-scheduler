import { Router } from "express";
import prisma from "../config/database";
import { scheduleEmailController } from "../controllers/email.controller";
import { bulkScheduleController } from "../controllers/bulkEmail.controller";
import { searchEmails } from "../services/search.service";

const router = Router();

// List emails for Scheduled / Sent dashboard tabs
router.get("/", async (req, res) => {
  try {
    const status = req.query.status as string | undefined;
    const userId = (req as any).user?.id || (req.query.userId as string | undefined);

    const where: any = {};
    if (userId) where.userId = userId;
    if (status) {
      const normalized = status.toUpperCase();
      where.status =
        normalized === "SENT"
          ? { in: ["SENT", "FAILED"] }
          : { in: ["SCHEDULED", "PROCESSING"] };
    }

    const emails = await prisma.email.findMany({
      where,
      orderBy: { scheduledAt: "desc" },
      include: { sender: { select: { name: true, email: true } } },
    });

    return res.json({ success: true, count: emails.length, data: emails });
  } catch (err) {
    console.error("[List Emails Error]:", err);
    return res.status(500).json({ success: false, message: "Failed to fetch emails" });
  }
});

// Elasticsearch full-text search across scheduled and sent emails
router.get("/search", async (req, res) => {
  try {
    const q = (req.query.q as string) || "";
    const status = req.query.status as string | undefined;
    const userId = (req as any).user?.id || (req.query.userId as string | undefined);

    const results = await searchEmails({ query: q, status, userId });
    return res.json({ success: true, count: results.length, data: results });
  } catch (err) {
    console.error("[Search Error]:", err);
    return res.status(500).json({ success: false, message: "Search failed" });
  }
});

router.post("/schedule", scheduleEmailController);
router.post("/bulk-schedule", bulkScheduleController);

export default router;