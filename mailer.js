const nodemailer = require("nodemailer");
require("dotenv").config();

/*
  Sends email through Gmail with Nodemailer.

  .env
  MAIL_PASSOWRD=your-gmail-app-password
  MAIL_FROM="WholeLot <futuredladla33@gmail.com>"   (optional)
*/

const MAIL_USER = "futuredladla33@gmail.com";

const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
        user: MAIL_USER,
        pass: process.env.MAIL_PASSWORD
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000
});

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

/* ---------- Sending ---------- */

/**
 * sendMail({ to, subject, body, from })
 * from falls back to MAIL_FROM.
 * Extra nodemailer options (replyTo, cc, bcc, attachments) are passed through.
 */
async function sendMail({ to, subject, body, from, ...options }) {
  if (!to || !subject || !body) {
    throw new Error("sendMail needs `to`, `subject` and `body`");
  }

  return transporter.sendMail({
    ...options,
    from: from || process.env.MAIL_FROM || MAIL_USER,
    to,
    subject,
    text: toText(body), // plain-text fallback
    html: template(subject, body),
  });
}

// Optional: call once at startup to check the SMTP login
const verifyMail = () => transporter.verify();

module.exports = { sendMail, html, verifyMail };