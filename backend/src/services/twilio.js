import twilio from 'twilio';
import crypto from 'crypto';

let client = null;

function isTwilioConfigured() {
  const sid = process.env.TWILIO_ACCOUNT_SID || '';
  const token = process.env.TWILIO_AUTH_TOKEN || '';
  const phone = process.env.TWILIO_PHONE_NUMBER || '';
  // Must be non-empty and look like real credentials (SID starts with AC, length 34)
  return sid.startsWith('AC') && sid.length === 34 && token.length > 10 && phone.startsWith('+');
}

function getClient() {
  if (!client && isTwilioConfigured()) {
    client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  }
  return client;
}

export async function sendSMS(to, body) {
  const c = getClient();
  if (!c) {
    console.log(`[SMS MOCK] To: ${to} (message body redacted)`);
    return;
  }
  try {
    await c.messages.create({
      body,
      from: process.env.TWILIO_PHONE_NUMBER,
      to,
    });
  } catch (err) {
    console.error(`SMS send failed to ${to}:`, err.message);
  }
}

export function generateOTP() {
  return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
}
