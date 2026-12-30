/**
 * Link Shortener Provider Adapter Template
 * Implement real partner API calls here using secrets stored in Firebase Secret Manager.
 * Never place partner API keys or webhook secrets in frontend JavaScript.
 */
const crypto = require('crypto');

function verifyHmacSignature({ rawBody, timestamp, signature, secret }) {
  if (!rawBody || !timestamp || !signature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = { verifyHmacSignature };
