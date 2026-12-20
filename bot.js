const { Bot } = require("grammy");
const dns = require("node:dns/promises");
const net = require("node:net");
const { randomInt } = require("node:crypto");

const bot = new Bot(process.env.BOT_TOKEN);

bot.use(async (ctx, next) => {
  console.log("Message aaya:", ctx.message?.text);
  await next();
});

// Block local/private addresses
function isPrivate(ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === "::" && true) return true;
    if (v === "::1") return true;
    return ["fc", "fd", "fe80", "::ffff:"].some((p) => v.startsWith(p));
  }
  const [a, b] = ip.split(".").map(Number);
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

async function checkUrl(raw) {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only http/https links are supported.");
  }
  const host = url.hostname.replace("[", "").replace("]", "");
  const addresses = await dns.lookup(host, { all: true });
  if (addresses.some((x) => isPrivate(x.address))) {
    throw new Error("This address is not allowed.");
  }
  return url;
}

// Destination hidden inside the URL (plain or Base64)
function hiddenLink(url) {
  for (const value of url.searchParams.values()) {
    if (/^https?:\/\//i.test(value)) return value;
    const decoded = Buffer.from(value, "base64").toString("utf8");
    if (/^https?:\/\/[^\s\uFFFD]+$/i.test(decoded)) return decoded;
  }
  return null;
}

async function resolveLink(start) {
  let current = start;
  const seen = new Set();

  for (let i = 0; i < 10; i++) {
    const url = await checkUrl(current);
    if (seen.has(url.href)) break;
    seen.add(url.href);

    const hidden = hiddenLink(url);
    if (hidden) {
      current = hidden;
      continue;
    }

    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000) });
    const location = res.headers.get("location");
    if (location) {
      current = new URL(location, url).href;
      continue;
    }

    if (String(res.headers.get("content-type")).includes("text/html")) {
      const html = await res.text();
      const meta = html.match(/http-equiv=["']?refresh["']?[^>]*url=([^"'>\s]+)/i);
      if (meta) {
        current = new URL(meta[1], url).href;
        continue;
      }
    } else {
      await res.body?.cancel();
    }
    break;
  }
  return current;
}

async function handle(ctx, text) {
  const link = text.match(/https?:\/\/\S+/i)?.[0];
  if (!link) {
    return ctx.reply("Please send a valid link.\nExample: /bypass https://example.com/abc");
  }

  await ctx.reply("Checking your link...");
  try {
    const result = await resolveLink(link);
    if (result === link) {
      await ctx.reply("No direct redirect found. This site may require its ad pages.");
    } else {
      await ctx.reply("Destination link:\n" + result);
    }
  } catch (err) {
    await ctx.reply("Could not open this link. " + err.message);
  }
}

bot.command("start", (ctx) =>
  ctx.reply("Welcome to NEO BYPASSER!\nSend me a short link. Use /help for commands.")
);
bot.command("help", (ctx) =>
  ctx.reply("/bypass <link> - Find the destination link\n/otp - Random 6 digit number\n/about - About this bot\n/help - Show commands")
);
bot.command("about", (ctx) => ctx.reply("NEO BYPASSER reveals where redirect links lead."));
bot.command("bypass", (ctx) => handle(ctx, ctx.match));

bot.command("otp", (ctx) => {
  const otp = String(randomInt(0, 1000000)).padStart(6, "0");
  ctx.reply("Your random OTP: " + otp);
});

bot.on("message:text", (ctx) => handle(ctx, ctx.message.text));

bot.catch((err) => console.error(err.message));

async function main() {
  console.log("Telegram se connect ho raha hai...");
  const me = await bot.api.getMe();
  console.log("Connected: @" + me.username);
  await bot.api.deleteWebhook();
  await bot.start();
}
main().catch((e) => console.error("ERROR:", e.message));