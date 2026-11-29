const nodemailer = require('nodemailer');

// Sends email through a Gmail account using an app password (GMAIL_USER / GMAIL_APP_PASSWORD in .env).
// The transporter is created on first use so the server still starts when email isn't configured.
let transporter;

const mailConfigured = () => Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

function getTransporter() {
  if (!mailConfigured()) throw new Error('Email is not configured: set GMAIL_USER and GMAIL_APP_PASSWORD in server/.env.');
  transporter ??= nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
  return transporter;
}

function sendMail({ to, subject, text, html }) {
  return getTransporter().sendMail({ from: `"AllerG Eats" <${process.env.GMAIL_USER}>`, to, subject, text, html });
}

module.exports = { mailConfigured, getTransporter, sendMail };
