import "server-only";

function secret(name: string, fallbackFrom?: string): string {
  const v = process.env[name] || (fallbackFrom ? process.env[fallbackFrom] : undefined);
  if (v && v.length >= 16) return v;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${name} is not set (min 16 chars). Add it in Vercel → Settings → Environment Variables.`);
  }
  // Development only — never used in production builds.
  return `dev-only-insecure-${name}-change-me`;
}

export const env = {
  get authSecret() {
    return new TextEncoder().encode(secret("AUTH_SECRET"));
  },
  get qrSecret() {
    return secret("QR_SECRET", "AUTH_SECRET");
  },
  get cronSecret() {
    return process.env.CRON_SECRET || "";
  },
  get timezone() {
    return process.env.APP_TIMEZONE || "Asia/Kolkata";
  },
  get appUrl() {
    return (process.env.APP_URL || "").replace(/\/$/, "");
  },
  get notifyWebhook() {
    return process.env.NOTIFY_WEBHOOK_URL || "";
  },
  get hisApiKey() {
    return process.env.HIS_API_KEY || "";
  },
};
