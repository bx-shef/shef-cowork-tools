import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifySignature } from '../verify.mjs'
import { forbiddenKeys } from '../../../tools/manifest-check.mjs'

const doc = readFileSync(new URL('../../../docs/cloud-app.md', import.meta.url), 'utf8')
const key = doc.match(/Контрольные значения: ключ `([^`]+)`/)[1]
const raw = Buffer.from(doc.match(/```\n(\{"tool":.*\})\n```/)[1])
const { ts, who } = JSON.parse(raw)
const keyOf = (member, domain) => member === who.member_id && domain === who.host ? key : null

for (const [method, body] of [['GET', Buffer.alloc(0)], ['POST', raw]]) {
  test(method + ' — опубликованный контрольный вектор', () => {
    const row = doc.split('\n').find(line => line.startsWith('| `' + method + '`'))
    const signature = row.match(/`([a-f0-9]{64})`/)[1]
    const headers = {
      'x-shef-proto': '2',
      'x-shef-member': who.member_id,
      'x-shef-domain': who.host,
      'x-shef-ts': String(ts),
      'x-shef-signature': signature,
    }
    assert.equal(verifySignature(headers, body, keyOf, ts + 300), true)
    assert.equal(verifySignature({ ...headers, 'x-shef-proto': '1' }, body, keyOf, ts), false)
    assert.equal(verifySignature({ ...headers, 'x-shef-member': 'otherPortal' }, body, () => key, ts), false)
    assert.equal(verifySignature({ ...headers, 'x-shef-domain': 'other.example.com' }, body, () => key, ts), false)
    assert.equal(verifySignature(headers, body, () => null, ts), false)
    assert.equal(verifySignature(headers, body, keyOf, ts + 301), false)
    assert.equal(verifySignature(headers, body, keyOf, ts - 301), false)
    assert.equal(verifySignature(headers, Buffer.concat([body, Buffer.from('\n')]), keyOf, ts), false)
    assert.equal(verifySignature({ ...headers, 'x-shef-signature': 'я'.repeat(64) }, body, keyOf, ts), false)
  })
}

test('манифест чтения и подписанный вызов записи', () => {
  const manifest = JSON.parse(doc.match(/```json\n([\s\S]*?)\n```/)[1])
  const [tool, write] = manifest.tools
  const call = JSON.parse(raw)
  assert.equal(write.name, call.tool)
  assert.equal(write.kind, 'write')
  assert.deepEqual(forbiddenKeys(write.input), [])
  assert.deepEqual([...write.input.required].sort(), Object.keys(call.args).sort())
  assert.equal(write.input.properties.topic.maxLength, 200)
  assert.equal(tool.kind, 'read')
  assert.equal(tool.name, 'call_list')
  assert.deepEqual(forbiddenKeys(tool.input), [])
  assert.deepEqual(tool.input.required, ['dealId'])
  assert.equal(tool.input.additionalProperties, false)
  assert.deepEqual(tool.input.properties.dealId, { type: 'integer', minimum: 1 })
})
