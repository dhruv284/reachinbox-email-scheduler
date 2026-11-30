
import { Request, Response } from "express";
import prisma from "../config/database";
import { scheduleExistingEmail } from "../services/scheduler.service";

export async function scheduleEmailController(
  req: Request,
  res: Response
) {
  try {
    const {
      senderId,
      toEmail,
      subject,
      body,
      scheduledAt,
      idempotencyKey,
    } = req.body;

    if (
      !senderId ||
      !toEmail ||
      !subject ||
      !body ||
      !scheduledAt ||
      !idempotencyKey
    ) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const recipient = String(toEmail).trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return res.status(400).json({
        success: false,
        message: "Invalid recipient email",
      });
    }

    const date = new Date(scheduledAt);

    if (
      Number.isNaN(date.getTime()) ||
      date.getTime() < Date.now() - 5000
    ) {
      return res.status(400).json({
        success: false,
        message: "Scheduled time must be in the future",
      });
    }

    const sender = await prisma.sender.findUnique({
      where: { id: senderId },
    });

    if (!sender) {
      return res.status(404).json({
        success: false,
        message: "Sender not found",
      });
    }

    // Idempotency: return an existing request if already created.
    const existing = await prisma.email.findUnique({
      where: { idempotencyKey },
    });

    if (existing) {
      return res.status(200).json({
        success: true,
        message: "Email already scheduled",
        email: existing,
      });
    }

    const email = await prisma.email.create({
      data: {
        userId: sender.userId,
        senderId: sender.id,
        toEmail: recipient,
        subject,
        body,
        scheduledAt: date,
        idempotencyKey,
      },
    });

    try {
      await scheduleExistingEmail(email.id);
    } catch (error) {
      // Keep the database record for startup recovery.
      console.error("Queue insertion failed:", error);

      return res.status(503).json({
        success: false,
        message: "Email saved but queue scheduling failed. Recovery will retry.",
        emailId: email.id,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Email scheduled successfully",
      email,
    });

  } catch (error) {
    // Handles concurrent requests with the same idempotency key.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      const key = req.body.idempotencyKey;

      const existing = await prisma.email.findUnique({
        where: { idempotencyKey: key },
      });

      if (existing) {
        return res.status(200).json({
          success: true,
          message: "Email already scheduled",
          email: existing,
        });
      }
    }

    console.error("Scheduling error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to schedule email",
    });
  }
}
