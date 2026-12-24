"use strict";

require("dotenv").config();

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

/* ========== HTML HELPERS ========== */

const escapeHtml = (value) => {
    const entities = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    };

    return String(value ?? "").replace(/[&<>"']/g, (c) => entities[c]);
};

class SafeHtml {
    constructor(value) {
        this.value = value;
    }
}

// Interpolated values are escaped unless they are already SafeHtml.
const html = (strings, ...values) => {
    let output = strings[0];

    for (let i = 0; i < values.length; i++) {
        const value = values[i];

        output +=
            (value instanceof SafeHtml ? value.value : escapeHtml(value)) +
            strings[i + 1];
    }

    return new SafeHtml(output);
};

function toParagraphs(body) {
    if (body instanceof SafeHtml) {
        return body.value;
    }

    const normalized = String(body ?? "").replace(/\r\n?/g, "\n").trim();

    if (!normalized) {
        return "";
    }

    return normalized
        .split(/\n\s*\n/)
        .map((block) => {
            const content = escapeHtml(block).replace(/\n/g, "<br>");
            return `<p style="margin:0 0 16px;">${content}</p>`;
        })
        .join("");
}

function decodeHtmlEntities(value) {
    const entities = {
        amp: "&",
        lt: "<",
        gt: ">",
        quot: '"',
        apos: "'",
        nbsp: " ",
        copy: "©",
        middot: "·",
        mdash: "—",
        ndash: "–",
        hellip: "…",
    };

    return value.replace(
        /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
        (match, entity) => {
            const key = entity.toLowerCase();

            if (key.startsWith("#x")) {
                return String.fromCodePoint(parseInt(key.slice(2), 16));
            }

            if (key.startsWith("#")) {
                return String.fromCodePoint(parseInt(key.slice(1), 10));
            }

            return entities[key] ?? match;
        }
    );
}

function toText(body) {
    if (!(body instanceof SafeHtml)) {
        return String(body ?? "");
    }

    const result = body.value
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
        .replace(
            /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
            (_, quote, url, label) =>
                `${label.replace(/<[^>]*>/g, "").trim()} (${url})`
        )
        .replace(/<li\b[^>]*>/gi, "• ")
        .replace(/<\/li>/gi, "\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|tr|h[1-6]|blockquote|table)>/gi, "\n")
        .replace(/<[^>]+>/g, "");

    return decodeHtmlEntities(result).replace(/\n{3,}/g, "\n\n").trim();
}

/* ========== EMAIL TEMPLATE ========== */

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
                            ${escapeHtml(BRAND.logoStart)}<span style="color:${BRAND.volt};">${escapeHtml(BRAND.logoAccent)}</span>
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
                            &copy; ${new Date().getFullYear()} ${escapeHtml(BRAND.name)} &middot; ${escapeHtml(BRAND.tagline)}
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;
}

/* ========== SENDING (Resend, over HTTPS) ========== */

function validateMailConfig() {
    if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
        throw new Error("RESEND_API_KEY or MAIL_FROM is missing.");
    }
}

// Attachments and custom headers are not forwarded.
async function sendMail({ to, subject, body, from, replyTo, cc, bcc } = {}) {
    const cleanSubject = String(subject ?? "").replace(/[\r\n]+/g, " ").trim();

    if (!to || !cleanSubject || body === undefined || body === null) {
        throw new Error("sendMail requires to, subject and body.");
    }

    validateMailConfig();

    try {
        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                from: from || process.env.MAIL_FROM,
                to,
                cc,
                bcc,
                reply_to: replyTo,
                subject: cleanSubject,
                html: template(cleanSubject, body),
                text: toText(body),
            }),
            signal: AbortSignal.timeout(15000),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            const error = new Error(data.message || "Resend request failed.");
            error.code = data.name;
            error.responseCode = response.status;
            throw error;
        }

        console.log("Email successfully sent:", data.id);

        return { messageId: data.id };

    } catch (error) {

        console.error("WholeLot email delivery failed:", error.message);
        throw error;
    }
}

// Checks the settings only; it does not call Resend.
async function verifyMail() {
    try {
        validateMailConfig();
        return true;
    } catch (error) {
        console.error("Mail configuration:", error.message);
        return false;
    }
}

module.exports = {
    sendMail,
    html,
    verifyMail,
};