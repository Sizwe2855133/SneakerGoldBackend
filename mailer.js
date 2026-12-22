const nodemailer = require("nodemailer");
require("dotenv").config()
/*
  .env
  SMTP_HOST=smtp.gmail.com
  SMTP_PORT=465
  SMTP_USER=you@example.com
  SMTP_PASS=your-app-password
  MAIL_FROM="WholeLot <you@example.com>"
*/


const BRAND = {
  name: "SneakerGold",
  tagline: "Fashion Unfiltered",
  ink: "#0C0C0C",
  cream: "#F7F4EF",
  volt: "#D4FF00",
  muted: "#6B6760",
};

// created on first send, so it doesn't matter when your server loads .env

let transporter=nodemailer.createTransport({
    service:'gmail',
    auth:{
        pass:'vjww hxwm xwxp qeca',
        user:'futuredladla33@gmail.com'
    }
});

function getTransporter() {
  // if (!transporter) {
  //   const port = Number(process.env.SMTP_PORT) || 465;
  //   transporter = nodemailer.createTransport({
  //     host: process.env.SMTP_HOST,
  //     port,
  //     secure: port === 465, // 465 = TLS from the start, 587 = STARTTLS
  //     auth: {
  //       user: process.env.SMTP_USER,
  //       pass: process.env.SMTP_PASS,
  //     },
  //   });
  // }
  return transporter;
}

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));

class SafeHtml {
  constructor(value) {
    this.value = value;
  }
}

/**
 * Prefix a body with html to keep its tags:  html`<a href="${url}">View order</a>`
 * The tags you type are kept. Anything inserted with ${} is escaped.
 */
const html = (strings, ...values) =>
  new SafeHtml(
    strings.reduce((out, part, i) => {
      if (i === 0) return part;
      const value = values[i - 1];
      return out + (value instanceof SafeHtml ? value.value : escapeHtml(value)) + part;
    }, "")
  );

// blank line = new paragraph, single newline = line break
const toParagraphs = (body) =>
  (body instanceof SafeHtml ? body.value : escapeHtml(body))
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      // lists, tables etc. are already blocks, so leave them as written
      if (/^<(p|div|ul|ol|table|h[1-6])\b/i.test(block)) return block;
      return `<p style="margin:0 0 16px;">${block.replace(/\n/g, "<br>")}</p>`;
    })
    .join("");

// plain-text version for mail apps that don't show HTML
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

// tables and inline styles, because many mail apps ignore modern CSS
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
              WHOLE<span style="color:${BRAND.volt};">LOT</span>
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

/**
 * sendMail({ to, subject, body, from })
 * from is optional and falls back to MAIL_FROM.
 * Extra nodemailer options (replyTo, cc, bcc, attachments) are passed through.
 */
async function sendMail({ to, subject, body, from, ...options }) {
  if (!to || !subject || !body) {
    throw new Error("sendMail needs `to`, `subject` and `body`");
  }

  return getTransporter().sendMail({
    ...options,
    from: from || process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text: toText(body), // plain-text fallback
    html: template(subject, body),
  });
}

// optional: call once at startup to check the SMTP login
const verifyMail = () => getTransporter().verify();

module.exports = { sendMail, html, verifyMail };