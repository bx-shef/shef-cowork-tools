// node --test tools — проверка раздела panels по контракту v1 (docs/panels.md).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parsePanels } from './panels-check.mjs'

const manifest = JSON.parse(readFileSync(new URL('../examples/cloud-app/manifest.example.json', import.meta.url), 'utf8'))
const run = patch => parsePanels([{ ...manifest.panels[0], ...patch }], manifest.tools)
const widget = patch => run({ widgets: [{ ...manifest.panels[0].widgets[0], ...patch }] })

test('пример манифеста: панель принята без замечаний', () => {
  const r = parsePanels(manifest.panels, manifest.tools)
  assert.deepEqual(r.errors, [])
  assert.equal(r.panels.length, 1)
})

test('в примере есть блок app', () => {
  assert.ok(manifest.app.title.length > 0 && manifest.app.title.length <= 60)
  assert.ok(manifest.app.description.length <= 300)
})

test('версия не 1 — панель пропущена', () => assert.equal(run({ v: 2 }).panels.length, 0))
test('плохой id', () => assert.equal(run({ id: 'Inbox' }).panels.length, 0))
test('чужой инструмент в tools', () => assert.equal(run({ tools: ['other_tool'] }).panels.length, 0))
test('source — не чтение', () => assert.equal(widget({ source: 'inbox_decide' }).panels.length, 0))
test('source — не из приложения', () => assert.equal(widget({ source: 'nope' }).panels.length, 0))
test('неизвестный значок — значок по умолчанию', () => assert.equal(run({ icon: 'rocket' }).panels[0].icon, 'list'))
test('неизвестный тип виджета — виджет пропущен, панель с остальными живёт', () => {
  const w = manifest.panels[0].widgets[0]
  const r = run({ widgets: [{ type: 'html' }, w] })
  assert.equal(r.panels[0].widgets.length, 1)
  assert.equal(r.errors.length, 1)
})
test('кнопка с чужим инструментом — виджет пропущен', () => {
  const a = { id: 'x', title: 'Да', tool: 'foreign' }
  assert.equal(widget({ actions: [a] }).panels.length, 0)
})
test('больше 4 кнопок', () => {
  const a = { id: 'x', title: 'Да', tool: 'inbox_decide' }
  assert.equal(widget({ actions: [a, a, a, a, a] }).panels.length, 0)
})
test('голосовое слово вне словаря', () => {
  const a = { id: 'x', title: 'Да', tool: 'inbox_decide', voice: 'delete_all' }
  assert.equal(widget({ actions: [a] }).panels.length, 0)
})
test('args с параметром «кто я»', () => {
  const a = { id: 'x', title: 'Да', tool: 'inbox_decide', args: { member_id: 'a1' } }
  assert.equal(widget({ actions: [a] }).panels.length, 0)
})
test('путь к данным с индексом', () => assert.equal(widget({ items: 'items[0]' }).panels.length, 0))
test('скрытые символы в заголовке', () => assert.equal(run({ title: 'Вход​ящие' }).panels.length, 0))
test('панелей не больше трёх, по order', () => {
  const p = (id, order) => ({ ...manifest.panels[0], id, order })
  const r = parsePanels([p('d_p', 40), p('a_p', 30), p('b_p', 20), p('c_p', 10)], manifest.tools)
  assert.deepEqual(r.panels.map(x => x.id), ['c_p', 'b_p', 'a_p'])
  assert.equal(r.errors.length, 1)
})
test('описание панели больше 32 КБ', () => assert.equal(run({ role: 'я'.repeat(1900), push: ['x'.repeat(1)], extra: 'y'.repeat(33000) }).panels.length, 0))

test('input.args — до 1 КБ', () => {
  const input = { type: 'input', tool: 'inbox_decide', arg: 'id', title: 'Отправить', args: { decision: 'x'.repeat(1100) } }
  assert.equal(run({ widgets: [input] }).panels.length, 0)
  assert.equal(run({ widgets: [{ ...input, args: { decision: 'approve' } }] }).panels.length, 1)
})
test('card.link — путь к данным', () => {
  const card = { type: 'card', source: 'inbox_list', fields: [{ label: 'Срок', path: 'deadline' }] }
  assert.equal(run({ widgets: [{ ...card, link: 'taskUrl' }] }).panels.length, 1)
  assert.equal(run({ widgets: [{ ...card, link: 'https://x.example' }] }).panels.length, 0)
})
test('voice — объект с bool', () => {
  assert.equal(run({ voice: 'yes' }).panels.length, 0)
  assert.equal(run({ voice: { announce: 1 } }).panels.length, 0)
  assert.equal(run({ voice: { announce: false } }).panels.length, 1)
})
test('role без невидимых символов', () => assert.equal(run({ role: 'роль\u202eтекст' }).panels.length, 0))
