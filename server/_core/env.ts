export const ENV = {
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  isProduction: process.env.NODE_ENV === "production",
  notificationWebhookUrl: process.env.NOTIFICATION_WEBHOOK_URL ?? "",
  uploadDir: process.env.UPLOAD_DIR ?? "client/public/uploads",
  /** Meta WhatsApp Cloud API, for the sales CRM bulk sender. */
  whatsapp: {
    apiBaseUrl: process.env.WHATSAPP_API_BASE_URL ?? "https://graph.facebook.com/v20.0",
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? "",
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN ?? "",
    webhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? "",
    webhookAppSecret: process.env.WHATSAPP_WEBHOOK_APP_SECRET ?? "",
    /** Pretend to send (no real messages) while setting things up. */
    localTestMode: process.env.WHATSAPP_LOCAL_TEST_MODE === "true",
  },
  publicUploadUrl: process.env.PUBLIC_UPLOAD_URL ?? "/uploads",
};
