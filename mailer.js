"use strict";

/*
 * Stand-in for the Nodemailer transporter that sends over HTTPS (port 443)
 * using Resend's REST API. Attachments and custom headers are not forwarded.
 */

async function sendMail({ from, to, cc, bcc, replyTo, subject, html, text }) {
  console.log("Resend API Key:",process.env.RESEND_API_KEY)
    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            from,
            to,
            cc,
            bcc,
            reply_to: replyTo,
            subject,
            html,
            text,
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

    // Same shape your sendMail() logs today.
    return { messageId: data.id, accepted: [].concat(to), rejected: [] };
}

// Only checks that the key is set; it does not call Resend.
async function verify() {
    if (!process.env.RESEND_API_KEY) {
        throw new Error("RESEND_API_KEY is missing.");
    }
    return true;
}

module.exports = { sendMail, verify };