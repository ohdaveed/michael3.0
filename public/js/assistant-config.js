// Endpoint and firm contact configuration for the website assistant drawer.
// VITE_CHAT_API_URL allows pointing a preview or staging build at a non-prod
// webhook-server without editing source.
export const CHAT_API_URL =
  import.meta.env?.VITE_CHAT_API_URL ||
  "https://webhook-server-production-a5dd89ec.up.railway.app/api/chat-lead";

export const FIRM_PHONE_DISPLAY = "(415) 800-1795";
export const FIRM_PHONE_HREF = "tel:+14158001795";
