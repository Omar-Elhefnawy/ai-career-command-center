process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://career:career@localhost:5432/career_test";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-123456";
process.env.CRAWLER_MIN_GAP_MS = "0";
process.env.LLM_PROVIDER = "none";
process.env.SMTP_TRANSPORT = "json";
(process.env as Record<string, string>).NODE_ENV = "test";
