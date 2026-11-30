import prisma from "../config/database";
import connection from "../config/redis";

const SLACK_OAUTH_URL = "https://slack.com/api/oauth.v2.access";
const SLACK_POST_MESSAGE_URL = "https://slack.com/api/chat.postMessage";

export function getSlackAuthUrl(userId: string): string {
  const params = new URLSearchParams({
    client_id: process.env.SLACK_CLIENT_ID || "",
    scope: "incoming-webhook,chat:write",
    redirect_uri: process.env.SLACK_REDIRECT_URI || "",
    state: userId, // In production, sign this with JWT/HMAC
  });

  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function handleSlackCallback(code: string, userId: string) {
  const body = new URLSearchParams({
    client_id: process.env.SLACK_CLIENT_ID || "",
    client_secret: process.env.SLACK_CLIENT_SECRET || "",
    code,
    redirect_uri: process.env.SLACK_REDIRECT_URI || "",
  });

  const res = await fetch(SLACK_OAUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const data = (await res.json()) as any;
  if (!data.ok) {
    throw new Error(`Slack OAuth error: ${data.error || "unknown_error"}`);
  }

  return prisma.slackIntegration.upsert({
    where: { userId },
    update: {
      teamId: data.team?.id || "",
      teamName: data.team?.name || null,
      accessToken: data.access_token,
      channelId: data.incoming_webhook?.channel_id || null,
      channelName: data.incoming_webhook?.channel || null,
      webhookUrl: data.incoming_webhook?.url || null,
      isActive: true,
    },
    create: {
      userId,
      teamId: data.team?.id || "",
      teamName: data.team?.name || null,
      accessToken: data.access_token,
      channelId: data.incoming_webhook?.channel_id || null,
      channelName: data.incoming_webhook?.channel || null,
      webhookUrl: data.incoming_webhook?.url || null,
      isActive: true,
    },
  });
}

export async function disconnectSlack(userId: string) {
  await prisma.slackIntegration.updateMany({
    where: { userId },
    data: { isActive: false },
  });
}

export async function getSlackStatus(userId: string) {
  const integration = await prisma.slackIntegration.findUnique({
    where: { userId },
    select: {
      isActive: true,
      teamName: true,
      channelName: true,
      updatedAt: true,
    },
  });

  if (!integration || !integration.isActive) {
    return { connected: false };
  }

  return {
    connected: true,
    teamName: integration.teamName,
    channelName: integration.channelName,
    updatedAt: integration.updatedAt,
  };
}

export async function notifyRateLimitHit(params: {
  senderId: string;
  hourWindowStart: number;
  nextAvailableSlot: number;
}): Promise<void> {
  const { senderId, hourWindowStart, nextAvailableSlot } = params;

  try {
    // 1. Deduplicate: notify at most once per sender per hour window
    const dedupKey = `slack:ratelimit:notified:${senderId}:${hourWindowStart}`;
    const acquired = await connection.set(dedupKey, "1", "EX", 7200, "NX");
    if (!acquired) return;

    // 2. Fetch sender + active Slack integration
    const sender = await prisma.sender.findUnique({
      where: { id: senderId },
      include: {
        user: {
          include: { slackIntegration: true },
        },
      },
    });

    const slack = sender?.user?.slackIntegration;
    if (!sender || !slack || !slack.isActive) {
      return; // User hasn't connected Slack -> silently skip (no crash)
    }

    const nextWindowIso = new Date(nextAvailableSlot).toISOString();
    const text =
      `⚠️ *Hourly Rate Limit Reached*\n` +
      `• *Sender:* ${sender.name} (\`${sender.email}\`)\n` +
      `• *Hourly Limit:* ${sender.hourlyLimit} emails/hr\n` +
      `• *Action:* Remaining emails automatically delayed to next window starting \`${nextWindowIso}\``;

    if (slack.webhookUrl) {
      await fetch(slack.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
    } else if (slack.channelId && slack.accessToken) {
      await fetch(SLACK_POST_MESSAGE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${slack.accessToken}`,
        },
        body: JSON.stringify({ channel: slack.channelId, text }),
      });
    }
  } catch (err) {
    // Never fail email jobs due to a Slack network/API hiccup
    console.error("[Slack] Failed to send rate-limit alert:", err);
  }
}