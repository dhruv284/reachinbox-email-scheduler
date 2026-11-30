import { Client } from "@elastic/elasticsearch";

const esNode =
  process.env.ELASTICSEARCH_URL ||
  process.env.ELASTICSEARCH_NODE ||
  "http://localhost:9200";

export const esClient = new Client({
  node: esNode,
  ...(process.env.ELASTICSEARCH_API_KEY
    ? {
        auth: {
          apiKey: process.env.ELASTICSEARCH_API_KEY,
        },
      }
    : {}),
});

export const EMAIL_INDEX = "reachinbox-emails";

export async function ensureEmailIndex(): Promise<void> {
  try {
    const exists = await esClient.indices.exists({ index: EMAIL_INDEX });
    if (!exists) {
      await esClient.indices.create({
        index: EMAIL_INDEX,
        mappings: {
          properties: {
            id: { type: "keyword" },
            userId: { type: "keyword" },
            senderId: { type: "keyword" },
            senderEmail: { type: "keyword" },
            toEmail: { type: "text", fields: { keyword: { type: "keyword" } } },
            subject: { type: "text" },
            body: { type: "text" },
            status: { type: "keyword" },
            scheduledAt: { type: "date" },
            sentAt: { type: "date" },
            createdAt: { type: "date" },
          },
        },
      });
      console.log(`[Elasticsearch] Created index: ${EMAIL_INDEX}`);
    }
  } catch (err) {
    console.error("[Elasticsearch] Index initialization warning:", err);
  }
}

export default esClient;