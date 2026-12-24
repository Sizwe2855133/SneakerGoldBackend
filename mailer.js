
"use strict";

require("dotenv").config();

const nodemailer = require("nodemailer");

/* =========================================
   CONFIGURATION
========================================= */

const MAIL_USER =
    process.env.MAIL_USER || "futuredladla33@gmail.com";

// Support the old misspelled variable temporarily.
const MAIL_PASSWORD = (
    process.env.MAIL_PASSWORD ||
    process.env.MAIL_PASSOWRD ||
    ""
).replace(/\s+/g, "");

const MAIL_FROM =
    process.env.MAIL_FROM || MAIL_USER;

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

/* =========================================
   SMTP TRANSPORTER
========================================= */

const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,

    auth: {
        user: MAIL_USER,
        pass: MAIL_PASSWORD,
    },

    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,

    tls: {
        minVersion: "TLSv1.2",
    },
});

/* =========================================
   CONFIGURATION VALIDATION
========================================= */

function validateMailConfig() {
    if (!MAIL_USER) {
        throw new Error("MAIL_USER environment variable is missing.");
    }

    if (!MAIL_PASSWORD) {
        throw new Error(
            "MAIL_PASSWORD is missing. Set your Gmail App Password in the environment variables."
        );
    }
}

/* =========================================
   HTML HELPERS
========================================= */

const escapeHtml = (value) => {
    const entities = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    };

    return String(value ?? "").replace(
        /[&<>"']/g,
        (character) => entities[character]
    );
};

/*
 * SafeHtml marks HTML that has been deliberately
 * constructed using the html tagged-template helper.
 */
class SafeHtml {
    constructor(value) {
        this.value = value;
    }
}

/*
 * Example:
 *
 * html`<a href="${url}">View order</a>`
 *
 * Static HTML is preserved.
 * Interpolated values are automatically escaped.
 * Other SafeHtml values are inserted without escaping.
 */

const html = (strings, ...values) => {
    let output = strings[0];

    for (let i = 0; i < values.length; i++) {
        const value = values[i];

        output +=
            (value instanceof SafeHtml
                ? value.value
                : escapeHtml(value)) +
            strings[i + 1];
    }

    return new SafeHtml(output);
};

/* =========================================
   BODY FORMATTING
========================================= */

/*
 * Plain-text bodies:
 *
 * First line
 *
 * Second paragraph
 *
 * Third paragraph
 *
 * Blank lines create new paragraphs.
 * Single line breaks create <br> elements.
 *
 * SafeHtml bodies are preserved as HTML.
 */

function toParagraphs(body) {
    if (body instanceof SafeHtml) {
        return body.value;
    }

    const normalized = String(body ?? "")
        .replace(/\r\n?/g, "\n")
        .trim();

    if (!normalized) {
        return "";
    }

    return normalized
        .split(/\n\s*\n/)
        .map((block) => {
            const content = escapeHtml(block).replace(/\n/g, "<br>");

            return `
                <p style="margin:0 0 16px;">
                    ${content}
                </p>
            `;
        })
        .join("");
}

/* =========================================
   HTML ENTITY DECODING
========================================= */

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
                return String.fromCodePoint(
                    parseInt(key.slice(2), 16)
                );
            }

            if (key.startsWith("#")) {
                return String.fromCodePoint(
                    parseInt(key.slice(1), 10)
                );
            }

            return entities[key] ?? match;
        }
    );
}

/* =========================================
   HTML TO PLAIN TEXT
========================================= */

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

    return decodeHtmlEntities(result)
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/* =========================================
   EMAIL TEMPLATE
========================================= */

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

    <table
        role="presentation"
        width="100%"
        cellpadding="0"
        cellspacing="0"
        style="background:${BRAND.cream};"
    >

        <tr>
            <td align="center" style="padding:32px 16px;">

                <table
                    role="presentation"
                    width="100%"
                    cellpadding="0"
                    cellspacing="0"
                    style="max-width:600px;background:#FFFFFF;border-radius:8px;overflow:hidden;"
                >

                    <!-- HEADER -->

                    <tr>
                        <td
                            style="
                                background:${BRAND.ink};
                                padding:24px 32px;
                                border-bottom:4px solid ${BRAND.volt};
                                font-family:${font};
                                font-size:26px;
                                font-weight:bold;
                                letter-spacing:1px;
                                color:${BRAND.cream};
                            "
                        >
                            ${escapeHtml(BRAND.logoStart)}<span style="color:${BRAND.volt};">${escapeHtml(BRAND.logoAccent)}</span>
                        </td>
                    </tr>

                    <!-- EMAIL CONTENT -->

                    <tr>
                        <td
                            style="
                                padding:32px;
                                font-family:${font};
                                font-size:15px;
                                line-height:1.7;
                                color:${BRAND.ink};
                                word-break:break-word;
                            "
                        >

                            <h1
                                style="
                                    margin:0 0 20px;
                                    font-size:22px;
                                    line-height:1.3;
                                "
                            >
                                ${escapeHtml(subject)}
                            </h1>

                            ${toParagraphs(body)}

                        </td>
                    </tr>

                    <!-- FOOTER -->

                    <tr>
                        <td
                            style="
                                padding:20px 32px;
                                border-top:1px solid #E8E4DD;
                                font-family:${font};
                                font-size:12px;
                                color:${BRAND.muted};
                            "
                        >
                            &copy; ${new Date().getFullYear()}
                            ${escapeHtml(BRAND.name)}
                            &middot;
                            ${escapeHtml(BRAND.tagline)}
                        </td>
                    </tr>

                </table>

            </td>
        </tr>

    </table>

</body>
</html>`;
}

/* =========================================
   ERROR FORMATTING
========================================= */

function logMailError(label, error) {
    console.error(label, {
        code: error.code,
        command: error.command,
        responseCode: error.responseCode,
        message: error.message,
    });
}

/* =========================================
   SEND EMAIL
========================================= */

/*
 * Usage:
 *
 * await sendMail({
 *     to: "customer@example.com",
 *     subject: "Welcome to WholeLot",
 *     body: "Thank you for joining WholeLot."
 * });
 *
 * Supports additional Nodemailer options:
 * replyTo, cc, bcc, attachments, headers, etc.
 */

async function sendMail({
    to,
    subject,
    body,
    from,
    ...options
} = {}) {

    if (!to) {
        throw new Error("sendMail requires a recipient (to).");
    }

    if (!subject) {
        throw new Error("sendMail requires a subject.");
    }

    if (body === undefined || body === null) {
        throw new Error("sendMail requires an email body.");
    }

    const cleanSubject = String(subject)
        .replace(/[\r\n]+/g, " ")
        .trim();

    if (!cleanSubject) {
        throw new Error("Email subject cannot be empty.");
    }

    validateMailConfig();

    try {
        const info = await transporter.sendMail({
            ...options,

            from: from || MAIL_FROM,
            to,

            subject: cleanSubject,

            text: toText(body),
            html: template(cleanSubject, body),
        });

        console.log("Email successfully sent:", {
            messageId: info.messageId,
            accepted: info.accepted,
            rejected: info.rejected,
        });

        return info;

    } catch (error) {

        logMailError("WholeLot email delivery failed:", error);

        // Preserve the rejection so the calling route can handle it.
        throw error;
    }
}

/* =========================================
   VERIFY SMTP CONNECTION
========================================= */

/*
 * Safe to call at startup:
 *
 * const connected = await verifyMail();
 *
 * Returns:
 * true  = SMTP connection verified.
 * false = SMTP connection failed.
 *
 * Does not throw an unhandled SMTP rejection.
 */

async function verifyMail() {
    try {
        validateMailConfig();

        await transporter.verify();

        console.log("Gmail SMTP connection verified.");

        return true;

    } catch (error) {

        logMailError("Gmail SMTP verification failed:", error);

        return false;
    }
}

/* =========================================
   EXPORTS
========================================= */

module.exports = {
    sendMail,
    html,
    verifyMail,
};
