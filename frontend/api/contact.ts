// Vercel Node Function — replaces the Axum `POST /api/contact` handler.
// Validates the contact form and, when SMTP is configured, delivers it by email.
// Env: SMTP_URL (smtps://user:pass@host:465), CONTACT_TO, CONTACT_FROM (optional).
// With no SMTP_URL it runs in "mock" mode (202, no mail) — same as the old server.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { Resolver } from "node:dns/promises";
import { domainToASCII } from "node:url";
import { createRemoteJWKSet, jwtVerify } from "jose";
import nodemailer from "nodemailer";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method not allowed" });
  }

  const body =
    typeof req.body === "string" ? safeParse(req.body) : (req.body ?? {});
  // one line only: the name goes into mail headers
  const name = String(body.name ?? "").replace(/[\s\p{Cc}]+/gu, " ").trim();
  const email = String(body.email ?? "").trim();
  const message = String(body.message ?? "").trim();

  // Bots fill in the hidden "website" field, or post without opening the form.
  if (body.website || !(Number(body.elapsed) >= 2000)) {
    return res.status(400).json({ error: "looks automated" });
  }

  if (!name || message.length < 5 || message.length > 5000 || !/^[^\s@<>]+@[^\s@<>]+$/.test(email) || email.length > 254) {
    return res.status(422).json({
      error: "name, a valid email, and a 5+ char message are required",
    });
  }

  if (!(await canReceiveMail(email))) {
    return res.status(422).json({ error: "this email address does not exist", field: "email" });
  }

  // With a Google client ID set, a Gmail address needs a sign-in with that account.
  // Other addresses can't be checked that way, so the mail says they are unconfirmed.
  const clientId = (process.env.VITE_GOOGLE_CLIENT_ID ?? "").trim();
  const confirmed = !!clientId && (await googleEmail(body.credential, clientId)) === email.toLowerCase();
  if (clientId && !confirmed && /@(gmail|googlemail)\.com$/i.test(email)) {
    return res.status(401).json({ error: "sign in with Google to use this address", field: "signIn" });
  }
  const note = !clientId ? "" : confirmed ? "\n[Address confirmed by Google sign-in]" : "\n[Address not confirmed]";

  const smtpUrl = (process.env.SMTP_URL ?? "").trim();
  if (!smtpUrl) {
    console.log(`contact (mock): ${name} <${email}> — ${message.length} chars`);
    return res.status(202).json({ status: "mock" });
  }

  try {
    const to = process.env.CONTACT_TO;
    if (!to) throw new Error("CONTACT_TO is not set");
    const from = process.env.CONTACT_FROM || to;

    const transport = nodemailer.createTransport(smtpUrl);
    await transport.sendMail({
      // the visitor's name on our own address: mail sent as their address would be forged
      from: { name: `${name} (via Portfolio)`, address: from.match(/<(.+)>/)?.[1] ?? from },
      to,
      replyTo: { name, address: email },
      subject: `Portfolio contact — ${name}`,
      text: `From: ${name} <${email}>${note}\n\n${message}\n`,
    });
    return res.status(202).json({ status: "sent" });
  } catch (e) {
    console.error("contact email failed:", e);
    return res.status(502).json({ error: "mail delivery failed" });
  }
}

const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

/** The address a Google sign-in proves, or null when the proof is missing, forged or expired. */
async function googleEmail(credential: unknown, clientId: string): Promise<string | null> {
  if (typeof credential !== "string" || !credential) return null;
  try {
    const { payload } = await jwtVerify(credential, googleKeys, {
      audience: clientId,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    });
    return payload.email_verified === true ? String(payload.email).toLowerCase() : null;
  } catch (e) {
    console.warn("google sign-in rejected:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Misspelt providers. Many are registered by squatters, so a DNS lookup alone would accept them. */
const TYPOS = new Set([
  "gmial.com", "gmai.com", "gamil.com", "gnail.com", "gmal.com", "gmail.co", "gmail.con", "gmail.cm",
  "yaho.com", "yahooo.com", "hotmial.com", "hotmai.com", "outlok.com", "outloo.com", "iclod.com",
]);

/**
 * Whether the address can exist: its domain accepts mail, and a Gmail name follows
 * Gmail's rules. Whether the mailbox itself exists can't be found out from here.
 */
async function canReceiveMail(email: string): Promise<boolean> {
  const at = email.lastIndexOf("@");
  const domain = domainToASCII(email.slice(at + 1)).toLowerCase();
  if (!domain.includes(".") || TYPOS.has(domain)) return false;
  if (domain === "gmail.com" || domain === "googlemail.com") {
    const user = email.slice(0, at).split("+")[0].replace(/\./g, "");
    return /^[a-z0-9]{6,30}$/i.test(user);
  }
  try {
    const records = await new Resolver({ timeout: 2000, tries: 2 }).resolveMx(domain);
    // a single empty record is how a domain says it takes no mail
    return records.some((r) => r.exchange !== "" && r.exchange !== ".");
  } catch (e) {
    // only a clear "no such domain" or "no mail records" counts; a DNS hiccup must not lose a message
    const code = (e as NodeJS.ErrnoException).code ?? "";
    return !["ENOTFOUND", "ENODATA"].includes(code);
  }
}

function safeParse(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
