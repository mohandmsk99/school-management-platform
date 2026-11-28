import { Bot } from "grammy";

const token = process.env.TELEGRAM_BOT_TOKEN;

if (!token) {
  throw new Error("TELEGRAM_BOT_TOKEN is required to start the Telegram bot.");
}

const bot = new Bot(token);
bot.command("start", (ctx) =>
  ctx.reply(
    "مرحبًا بك. سيتم تفعيل خدمات المنصة بعد تجهيز المصادقة والصلاحيات.",
  ),
);

void bot.start();
