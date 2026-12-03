import { createHmac, timingSafeEqual } from 'node:crypto'

// rawBody — Buffer, полученный до JSON-парсера. Для GET передайте пустой Buffer.
export function verifySignature(headers, rawBody, keyOf, now = Math.floor(Date.now() / 1000)) {
  if (headers['x-shef-proto'] !== '2') return false
  const member = headers['x-shef-member']
  const domain = headers['x-shef-domain']
  if (typeof member !== 'string' || !/^[a-z0-9]{8,64}$/i.test(member)) return false
  if (typeof domain !== 'string' || !domain || portalDomain(domain) !== domain) return false
  const key = keyOf(member, domain)
  if (!key) return false
  const ts = headers['x-shef-ts']
  const signature = headers['x-shef-signature']
  if (typeof ts !== 'string' || !/^\d{9,12}$/.test(ts) || Math.abs(now - Number(ts)) > 300) return false
  if (typeof signature !== 'string' || signature.length !== 64 || !/^[0-9a-f]+$/.test(signature)) return false
  const expected = createHmac('sha256', key).update(`${ts}.${member}.${domain}.`).update(rawBody).digest()
  return timingSafeEqual(Buffer.from(signature, 'hex'), expected)
}

function portalDomain(host) {
  try {
    return new URL(`https://${host}`).hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '')
  } catch {
    return ''
  }
}
