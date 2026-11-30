import { Request, Response } from "express";
import prisma from "../config/database";
import { emailQueue } from "../queues/email.queue";
import { indexEmailById } from "../services/search.service";

export async function bulkScheduleController(
  req: Request,
  res: Response
) {
  try {
    const {
      senderId,
      recipients,
      subject,
      body,
      scheduledAt,
      idempotencyKey,
      minDelaySeconds,
      hourlyLimit,
    } = req.body;

    if (
      !senderId ||
      !Array.isArray(recipients) ||
      recipients.length === 0 ||
      recipients.length > 10000 ||
      !subject ||
      !body ||
      !scheduledAt ||
      !idempotencyKey
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid bulk scheduling request",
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

    // Apply custom delay/hourly limit if provided from Compose UI
    const updateData: { minDelaySeconds?: number; hourlyLimit?: number } = {};
    if (typeof minDelaySeconds === "number" && minDelaySeconds >= 0) {
      updateData.minDelaySeconds = minDelaySeconds;
    }
    if (typeof hourlyLimit === "number" && hourlyLimit >= 1) {
      updateData.hourlyLimit = hourlyLimit;
    }

    if (Object.keys(updateData).length > 0) {
      await prisma.sender.update({
        where: { id: sender.id },
        data: updateData,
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

    const normalized = [
      ...new Set(
        recipients
          .filter((item: unknown) => typeof item === "string")
          .map((item: string) => item.trim().toLowerCase())
      ),
    ];

    const validRecipients = normalized.filter(
      (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    );

    if (validRecipients.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid email addresses found",
      });
    }

    const invalidCount = recipients.length - validRecipients.length;

    // Create records in a single database transaction.
    const emails = await prisma.$transaction(
      validRecipients.map((recipient) =>
        prisma.email.create({
          data: {
            userId: sender.userId,
            senderId: sender.id,
            toEmail: recipient,
            subject,
            body,
            scheduledAt: date,
            idempotencyKey: `${idempotencyKey}:${recipient}`,
          },
        })
      )
    );

    // Add jobs in bulk.
    const jobs = await emailQueue.addBulk(
      emails.map((email) => ({
        name: "send-email",
        data: { emailId: email.id },
        opts: {
          jobId: `email-${email.id}`,
          delay: Math.max(
            0,
            email.scheduledAt.getTime() - Date.now()
          ),
        },
      }))
    );

    // Store the BullMQ job IDs and capture the updated email records.
    const updatedEmails = await prisma.$transaction(
      emails.map((email, index) =>
        prisma.email.update({
          where: { id: email.id },
          data: {
            bullJobId: String(jobs[index].id),
          },
        })
      )
    );

    // Index scheduled emails in Elasticsearch asynchronously without crashing on ES warnings/errors
    for (const email of updatedEmails) {
      void indexEmailById(email.id).catch((err) =>
        console.error(`Failed to index email ${email.id}:`, err)
      );
    }

    return res.status(201).json({
      success: true,
      message: "Bulk emails scheduled successfully",
      totalScheduled: updatedEmails.length,
      invalidOrDuplicateCount: invalidCount,
      emails: updatedEmails,
    });
  } catch (error) {
    console.error("Bulk scheduling error:", error);

    return res.status(500).json({
      success: false,
      message: "Bulk scheduling failed",
    });
  }
}