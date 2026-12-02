import { createHmac, timingSafeEqual } from 'node:crypto'

// rawBody — Buffer, полученный до JSON-парсера. Для GET передайте пустой Buffer.
export function verifySignature(headers, rawBody, key, now = Math.floor(Date.now() / 1000)) {
  const ts = headers['x-shef-ts']
  const signature = headers['x-shef-signature']
  if (typeof ts !== 'string' || !/^\d{9,12}$/.test(ts) || Math.abs(now - Number(ts)) > 300) return false
  if (typeof signature !== 'string' || signature.length !== 64 || !/^[0-9a-f]+$/.test(signature)) return false
  const expected = createHmac('sha256', key).update(ts + '.').update(rawBody).digest()
  return timingSafeEqual(Buffer.from(signature, 'hex'), expected)
}
