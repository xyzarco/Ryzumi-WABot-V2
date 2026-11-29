import dotenv from 'dotenv';
dotenv.config();

const config = {
  // Bot Config
  BOT_NUMBER: process.env.BOT_NUMBER,
  OWNER_NUMBER: process.env.OWNER_NUMBER,
  PORT: process.env.PORT,

  // Database Config
  DB_DRIVER: process.env.DB_DRIVER, // Options: mariadb, mysql, sqlite3
  DB_HOST: process.env.DB_HOST,
  DB_PORT: process.env.DB_PORT,
  DB_NAME: process.env.DB_NAME,
  DB_USER: process.env.DB_USER,
  DB_PASS: process.env.DB_PASS,

  // Nextcloud Config
  NEXTCLOUD_URL: process.env.NEXTCLOUD_URL,
  NEXTCLOUD_USER: process.env.NEXTCLOUD_USER,
  NEXTCLOUD_PASSWORD: process.env.NEXTCLOUD_PASSWORD,
  NEXTCLOUD_PATH: process.env.NEXTCLOUD_PATH,

  // Bot Watermark
  BOT_NAME: process.env.BOT_NAME,

  // Social Media
  SOC_FACEBOOK: process.env.SOC_FACEBOOK,
  SOC_INSTAGRAM: process.env.SOC_INSTAGRAM,
  SOC_GITHUB: process.env.SOC_GITHUB,
  SOC_WA_GROUP: process.env.SOC_WA_GROUP,
  SOC_WEBSITE: process.env.SOC_WEBSITE,

  // Payment Config
  PAY_QRIS: process.env.PAY_QRIS,

  // API Service
  API_RYZUMI: process.env.API_RYZUMI,

// AI OpenAI Compatible Service
OPENAI_BASE_URL: process.env.OPENAI_BASE_URL || 'https://router.ryzumi.net/v1',
OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',

// AI Auto Model Priority (comma-separated, left = highest priority, right = last fallback)
AI_AUTO_MODELS: (process.env.AI_AUTO_MODELS || '')
  .split(',')
  .map(m => m.trim())
  .filter(Boolean),

  // Image Link
  RYZUMI_DEFAULT_PP: process.env.RYZUMI_DEFAULT_PP,
  RYZUMI_BANNER: process.env.RYZUMI_BANNER,
  RYZUMI_WELCOME_BANNER: process.env.RYZUMI_WELCOME_BANNER,
  RYZUMI_LEAVE_BANNER: process.env.RYZUMI_LEAVE_BANNER,

  // Ryzumi Message
  RYZUMI_MSG_REGISTER: process.env.RYZUMI_MSG_REGISTER,
  RYZUMI_MSG_DISABLE: process.env.RYZUMI_MSG_DISABLE,
  RYZUMI_MSG_GROUP: process.env.RYZUMI_MSG_GROUP,
  RYZUMI_MSG_PRIVATE: process.env.RYZUMI_MSG_PRIVATE,
  RYZUMI_MSG_LIMIT: process.env.RYZUMI_MSG_LIMIT,
  RYZUMI_MSG_COOLDOWN: process.env.RYZUMI_MSG_COOLDOWN,
  RYZUMI_MSG_OWNER: process.env.RYZUMI_MSG_OWNER,
  RYZUMI_MSG_MODERATOR: process.env.RYZUMI_MSG_MODERATOR,
  RYZUMI_MSG_BOTADMIN: process.env.RYZUMI_MSG_BOTADMIN,
  RYZUMI_MSG_ADMIN: process.env.RYZUMI_MSG_ADMIN,
  RYZUMI_MSG_QUOTED: process.env.RYZUMI_MSG_QUOTED,
  RYZUMI_MSG_PREMIUM: process.env.RYZUMI_MSG_PREMIUM,
// OpenAI Config (Text)
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_API_MODEL: process.env.OPENAI_API_MODEL || 'gpt-4o-mini',
  OPENAI_API_BASE_URL: process.env.OPENAI_API_BASE_URL || 'https://api.openai.com/v1',

  // OpenAI Vision Config (Optional - falls back to Text Config if empty)
  OPENAI_VISION_API_KEY: process.env.OPENAI_VISION_API_KEY || '',
  OPENAI_VISION_API_MODEL: process.env.OPENAI_VISION_API_MODEL || '',
  OPENAI_VISION_API_BASE_URL: process.env.OPENAI_VISION_API_BASE_URL || '',

  KINO_AUTO_VISION: process.env.KINO_AUTO_VISION === 'true',

  // Multiplatform Config
  ENABLE_WHATSAPP: process.env.ENABLE_WHATSAPP === 'true' || process.env.ENABLE_WHATSAPP === undefined,
  ENABLE_DISCORD: process.env.ENABLE_DISCORD === 'true',
  DISCORD_TOKEN: process.env.DISCORD_TOKEN,
  DISCORD_OWNER_ID: process.env.DISCORD_OWNER_ID,

  // NST Store Mockup Config
  NST_STORE_NAME: process.env.NST_STORE_NAME || 'nst_ore7',
  NST_IG: process.env.NST_IG || 'nst_ore7',
  NST_WA: process.env.NST_WA || '6281275417695',
  NST_TIKTOK: process.env.NST_TIKTOK || '@nst_ore7',


  // yt-dlp Config
  YTDLP_PATH: process.env.YTDLP_PATH || '/media/devmon/archive/ytdlp/yt-dlp',
  YTDLP_COOKIES: process.env.YTDLP_COOKIES || '/media/devmon/archive/ytdlp/youtube.txt',
  YTDLP_USE_COOKIES: process.env.YTDLP_USE_COOKIES !== 'false',
};

export default config;
