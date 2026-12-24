require("dotenv").config();

/*
  Sends email through Brevo's HTTPS API. Needs Node 18+.

  .env
  BREVO_API=your-brevo-api-key
  MAIL_FROM="WholeLot <your-verified-sender@example.com>"
*/

const API_URL = "https://api.brevo.com/v3";

const BRAND = {
  name: "WholeLot",
  logoStart: "WHOLE",
  logoAccent: "LOT",
  tagline: "Fashion Unfiltered",
  ink: "#0C0C0C",
  cream: "#F7F4EF",
  volt: "#D4FF00",
  muted: "#6B6760",
};

/* ---------- HTML helpers ---------- */

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));

class SafeHtml {
  constructor(value) {
    this.value = value;
  }
}

// html`<a href="${url}">View order</a>` keeps your tags and escapes anything in ${}
const html = (strings, ...values) =>
  new SafeHtml(
    strings.reduce((out, part, i) => {
      const value = values[i - 1];
      return out + (value instanceof SafeHtml ? value.value : escapeHtml(value)) + part;
    })
  );

// Blank line = new paragraph, single newline = line break
const toParagraphs = (body) =>
  (body instanceof SafeHtml ? body.value : escapeHtml(body))
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n\s*\n/)
    .map((block) =>
      // lists, tables etc. are already blocks, so leave them as written
      /^<(p|div|ul|ol|table|h[1-6])\b/i.test(block)
        ? block
        : `<p style="margin:0 0 16px;">${block.replace(/\n/g, "<br>")}</p>`
    )
    .join("");

// Plain-text version for mail apps that don't show HTML
const toText = (body) => {
  if (!(body instanceof SafeHtml)) return String(body);

  const entities = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

  return body.value
    .replace(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, url, label) => `${label.trim()} (${url})`)
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (e) => entities[e])
    .trim();
};

// Tables and inline styles, because many mail apps ignore modern CSS
function template(subject, body) {
  const font = "Helvetica,Arial,sans-serif";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.cream};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background:${BRAND.ink};padding:24px 32px;border-bottom:4px solid ${BRAND.volt};font-family:${font};font-size:26px;font-weight:bold;letter-spacing:1px;color:${BRAND.cream};">
              ${BRAND.logoStart}<span style="color:${BRAND.volt};">${BRAND.logoAccent}</span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;font-family:${font};font-size:15px;line-height:1.7;color:${BRAND.ink};word-break:break-word;">
              <h1 style="margin:0 0 20px;font-size:22px;line-height:1.3;">${escapeHtml(subject)}</h1>
              ${toParagraphs(body)}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;border-top:1px solid #E8E4DD;font-family:${font};font-size:12px;color:${BRAND.muted};">
              &copy; ${new Date().getFullYear()} ${BRAND.name} &middot; ${BRAND.tagline}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* ---------- Brevo ---------- */

// "Name <a@b.com>" or "a@b.com" -> { name, email }
const toAddress = (value) => {
  if (typeof value !== "string") return value;
  const match = value.match(/^\s*"?(.*?)"?\s*<([^>]+)>\s*$/);
  if (!match) return { email: value.trim() };
  const [, name, email] = match;
  return name ? { name, email: email.trim() } : { email: email.trim() };
};

// Accepts one address, an array, or a comma-separated string
const toAddressList = (value) =>
  (Array.isArray(value) ? value : String(value).split(",")).map(toAddress);

async function brevo(path, options = {}) {
  if (!process.env.BREVO_API) throw new Error("BREVO_API is not set");

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "api-key": process.env.BREVO_API,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
  return res.json();
}

/**
 * sendMail({ to, subject, body, from, replyTo, cc, bcc, attachments })
 * from falls back to MAIL_FROM.
 * attachments: [{ filename, content }] where content is a Buffer or string.
 */
async function sendMail({ to, subject, body, from, replyTo, cc, bcc, attachments }) {
  if (!to || !subject || !body) {
    throw new Error("sendMail needs `to`, `subject` and `body`");
  }

  const sender = from || process.env.MAIL_FROM;
  if (!sender) throw new Error("Set MAIL_FROM or pass `from`");

  const payload = {
    sender: toAddress(sender),
    to: toAddressList(to),
    subject,
    htmlContent: template(subject, body),
    textContent: toText(body),
  };

  if (replyTo) payload.replyTo = toAddress(replyTo);
  if (cc?.length) payload.cc = toAddressList(cc);
  if (bcc?.length) payload.bcc = toAddressList(bcc);
  if (attachments?.length) {
    payload.attachment = attachments.map(({ filename, content }) => ({
      name: filename,
      content: Buffer.from(content).toString("base64"),
    }));
  }

  return brevo("/smtp/email", { method: "POST", body: JSON.stringify(payload) });
}

// Optional: call once at startup to check the API key
const verifyMail = () => brevo("/account");

module.exports = { sendMail, html, verifyMail };