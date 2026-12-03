CREATE TABLE "MessageEmbedding" (
    "messageId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "messageRevision" TIMESTAMP(3) NOT NULL,
    "vectors" REAL[] NOT NULL,
    CONSTRAINT "MessageEmbedding_pkey" PRIMARY KEY ("messageId"),
    CONSTRAINT "MessageEmbedding_messageId_fkey" FOREIGN KEY ("messageId")
        REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Message_userId_idx" ON "Message"("userId");
