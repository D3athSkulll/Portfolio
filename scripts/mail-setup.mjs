#!/usr/bin/env node
// Connects the contact form to Resend, a mail sending service, so no personal
// mailbox is involved: asks for its API key, sends a test mail to CONTACT_TO,
// and only when that works saves SMTP_URL in .env.
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { ROOT, loadEnv } from "./lib.mjs";

const nodemailer = createRequire(join(ROOT, "frontend", "package.json"))("nodemailer");
const envFile = join(ROOT, ".env");

loadEnv();
const from = (process.env.CONTACT_FROM || "").trim();
const to = (process.env.CONTACT_TO || "").trim();
if (!from || !to) {
  console.error("Set CONTACT_TO (your address) and CONTACT_FROM (onboarding@resend.dev) in .env first.");
  process.exit(1);
}

/** Asks without showing what is typed. */
function askHidden(question) {
  process.stdout.write(question);
  const silent = new Writable({ write: (_chunk, _enc, done) => done() });
  const rl = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
  return new Promise((resolve) => {
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

console.log(`Messages go to: ${to}\nSent from: ${from}`);
console.log(`Sign up at https://resend.com with ${to}, then create a key at https://resend.com/api-keys (Sending access).`);
const key = (await askHidden("Paste the API key (it stays hidden), then Enter: ")).trim();
if (!/^re_\w+$/.test(key)) {
  console.error("That is not a Resend API key; they start with re_");
  process.exit(1);
}

const url = `smtps://resend:${key}@smtp.resend.com:465`;
try {
  await nodemailer.createTransport(url).sendMail({
    from,
    to,
    subject: "Portfolio contact form: test",
    text: "The contact form on your portfolio can now send you mail.",
  });
} catch (e) {
  console.error(`Resend did not accept it, nothing was saved: ${e.message}`);
  process.exit(1);
}

let env = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
const line = `SMTP_URL=${url}`;
env = /^SMTP_URL=.*$/m.test(env) ? env.replace(/^SMTP_URL=[^\r\n]*/m, () => line) : `${env.trimEnd()}\n${line}\n`;
writeFileSync(envFile, env);
console.log(`Test mail sent to ${to}, and SMTP_URL is saved in .env. Restart "npm start" to use it.`);
console.log("For the live site, add SMTP_URL, CONTACT_TO and CONTACT_FROM from .env in Vercel, then redeploy.");
