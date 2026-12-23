// lib/audit/userAgentPresets.ts
// Small, explicit preset list for the "User-Agent view" feature. Kept here
// (not a framework import) so the engine's own tests can use it directly.

export const USER_AGENT_PRESETS = {
  desktop:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 ScopeSEOBot/1.0 (+https://scopeseo.app/bot)",
  mobile:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 ScopeSEOBot/1.0 (+https://scopeseo.app/bot)",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  googlebotSmartphone:
    "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
} as const;

export type UserAgentPresetKey = keyof typeof USER_AGENT_PRESETS;
export const DEFAULT_USER_AGENT_PRESET: UserAgentPresetKey = "desktop";
