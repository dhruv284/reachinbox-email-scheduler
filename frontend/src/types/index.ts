export type EmailStatus = "SCHEDULED" | "PROCESSING" | "SENT" | "FAILED" | "CANCELLED";

export interface Sender {
  id: string;
  name: string;
  email: string;
  hourlyLimit: number;
  minDelaySeconds: number;
}

export interface User {
  id: string;
  name: string | null;
  email: string;
  avatar: string | null;
  senders: Sender[];
  slackIntegration?: {
    isActive: boolean;
    teamName?: string | null;
    channelName?: string | null;
  } | null;
}

export interface EmailItem {
  id: string;
  toEmail: string;
  subject: string;
  body: string;
  status: EmailStatus;
  scheduledAt: string;
  sentAt?: string | null;
  sender?: { name: string; email: string };
  senderEmail?: string;
}