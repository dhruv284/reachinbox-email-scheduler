import esClient, { EMAIL_INDEX, ensureEmailIndex } from "../config/elasticsearch";
import prisma from "../config/database";

export async function indexEmailById(emailId: string): Promise<void> {
  try {
    const email = await prisma.email.findUnique({
      where: { id: emailId },
      include: { sender: { select: { email: true } } },
    });

    if (!email) return;

    await esClient.index({
      index: EMAIL_INDEX,
      id: email.id,
      document: {
        id: email.id,
        userId: email.userId,
        senderId: email.senderId,
        senderEmail: email.sender.email,
        toEmail: email.toEmail,
        subject: email.subject,
        body: email.body,
        status: email.status,
        scheduledAt: email.scheduledAt.toISOString(),
        sentAt: email.sentAt ? email.sentAt.toISOString() : null,
        createdAt: email.createdAt.toISOString(),
      },
      refresh: "wait_for",
    });
  } catch (err) {
    // Non-blocking: never fail email scheduling/sending if ES is temporarily unavailable
    console.error(`[Elasticsearch] Failed to index email ${emailId}:`, err);
  }
}

export async function syncAllEmailsToElasticsearch(): Promise<void> {
  await ensureEmailIndex();
  try {
    const emails = await prisma.email.findMany({
      include: { sender: { select: { email: true } } },
    });

    if (emails.length === 0) return;

    const operations = emails.flatMap((email) => [
      { index: { _index: EMAIL_INDEX, _id: email.id } },
      {
        id: email.id,
        userId: email.userId,
        senderId: email.senderId,
        senderEmail: email.sender.email,
        toEmail: email.toEmail,
        subject: email.subject,
        body: email.body,
        status: email.status,
        scheduledAt: email.scheduledAt.toISOString(),
        sentAt: email.sentAt ? email.sentAt.toISOString() : null,
        createdAt: email.createdAt.toISOString(),
      },
    ]);

    await esClient.bulk({ refresh: true, operations });
    console.log(`[Elasticsearch] Synced ${emails.length} emails`);
  } catch (err) {
    console.error("[Elasticsearch] Bulk sync warning:", err);
  }
}

export async function searchEmails(params: {
  query?: string;
  status?: string;
  userId?: string;
}) {
  const { query, status, userId } = params;
  const must: any[] = [];
  const filter: any[] = [];

  if (userId) {
    filter.push({ term: { userId } });
  }

  if (status) {
    filter.push({ term: { status: status.toUpperCase() } });
  }

  if (query && query.trim().length > 0) {
    must.push({
      multi_match: {
        query: query.trim(),
        fields: ["subject^3", "toEmail^2", "body", "senderEmail"],
        fuzziness: "AUTO",
      },
    });
  }

  const result = await esClient.search({
    index: EMAIL_INDEX,
    size: 100,
    sort: [{ scheduledAt: { order: "desc" } }],
    query: {
      bool: {
        must: must.length > 0 ? must : [{ match_all: {} }],
        filter,
      },
    },
  });

  return result.hits.hits.map((hit: any) => hit._source);
}