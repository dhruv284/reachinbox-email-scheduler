import prisma from "../config/database";

async function main() {
  const senderEmail = process.argv[2];

  if (!senderEmail) {
    throw new Error("Pass the sender email as an argument");
  }

  const sender = await prisma.sender.findFirst({
    where: {
      email: senderEmail,
    },
  });

  if (!sender) {
    throw new Error("Sender not found");
  }

  await prisma.sender.update({
    where: {
      id: sender.id,
    },
    data: {
      hourlyLimit: 3,
      minDelaySeconds: 2,
    },
  });

  console.log("Sender limits updated:");
  console.log({
    senderId: sender.id,
    hourlyLimit: 3,
    minDelaySeconds: 2,
  });
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });