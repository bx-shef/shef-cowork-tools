// node tools/panels-check.mjs <манифест.json | -> — проверка раздела panels по контракту v1 (docs/panels.md).
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { dropInvisible, forbiddenKeys } from './manifest-check.mjs'

export const MAX_PANELS = 3
export const MAX_PANEL_BYTES = 32 * 1024
export const ICONS = new Set(['inbox', 'tasks', 'calendar', 'chart', 'list', 'bell', 'chat', 'star', 'user', 'file'])
export const VOICE_WORDS = new Set(['approve', 'reject', 'open'])
export const STYLES = new Set(['primary', 'secondary', 'danger'])
const WIDGETS = new Set(['list', 'card', 'counter', 'input'])
const PATH = /^[A-Za-z0-9_]{1,40}(\.[A-Za-z0-9_]{1,40}){0,3}$/

const clean = s => typeof s === 'string' && dropInvisible(s) === s && !/[\r\n\t]/.test(s)
const text = (s, min, max) => clean(s) && Array.from(s.trim()).length >= min && Array.from(s.trim()).length <= max
const path = s => typeof s === 'string' && PATH.test(s)
const size = o => Buffer.byteLength(JSON.stringify(o ?? {}))

function checkArgs(args, max) {
  if (args === undefined) return null
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'args — объект'
  if (size(args) > max) return `args больше ${max} байт`
  const bad = forbiddenKeys({ properties: Object.fromEntries(Object.keys(args).map(k => [k, {}])) })
  if (bad.length) return `args: параметры ${bad.join(', ')} запрещены`
  if (dropInvisible(JSON.stringify(args)) !== JSON.stringify(args)) return 'args: невидимые символы'
  return null
}

function checkAction(a, names, itemArgOk) {
  if (!a || typeof a !== 'object') return 'кнопка — не объект'
  if (typeof a.id !== 'string' || !/^[a-z][a-z0-9_]{0,31}$/.test(a.id)) return 'кнопка: id — [a-z][a-z0-9_]{0,31}'
  if (!text(a.title, 1, 24)) return `кнопка ${a.id}: title — 1–24 знака`
  if (!names.has(a.tool)) return `кнопка ${a.id}: инструмент "${String(a.tool).slice(0, 50)}" не у этого приложения`
  if (a.itemArg !== undefined && !(itemArgOk && typeof a.itemArg === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(a.itemArg))) return `кнопка ${a.id}: itemArg не годится`
  if (a.style !== undefined && !STYLES.has(a.style)) return `кнопка ${a.id}: style — primary, secondary или danger`
  if (a.voice !== undefined && !VOICE_WORDS.has(a.voice)) return `кнопка ${a.id}: voice — approve, reject или open`
  const e = checkArgs(a.args, 1024)
  return e ? `кнопка ${a.id}: ${e}` : null
}

function checkWidget(w, tools) {
  if (!w || typeof w !== 'object' || !WIDGETS.has(w.type)) return `неизвестный тип виджета "${String(w?.type).slice(0, 30)}"`
  if (w.title !== undefined && !text(w.title, 0, 40)) return 'title — до 40 знаков'
  if (w.type !== 'input') {
    const src = tools.get(w.source)
    if (!src) return `source "${String(w.source).slice(0, 50)}" не у этого приложения`
    if (src.kind !== 'read') return `source ${w.source} — только kind: read`
  }
  const ea = checkArgs(w.args, w.type === 'input' ? 1024 : 2048)
  if (ea) return ea
  const names = new Set(tools.keys())
  if (w.type === 'list') {
    if (w.items !== undefined && !path(w.items)) return 'items — путь к данным'
    const it = w.item
    if (!it || !path(it.id) || !path(it.title)) return 'item.id и item.title обязательны, пути к данным'
    for (const k of ['subtitle', 'meta', 'badge', 'link']) if (it[k] !== undefined && !path(it[k])) return `item.${k} — путь к данным`
    if (w.empty !== undefined && !text(w.empty, 0, 200)) return 'empty — до 200 знаков'
  }
  if (w.type === 'card') {
    if (!Array.isArray(w.fields) || w.fields.length < 1 || w.fields.length > 12) return 'fields — от 1 до 12'
    for (const f of w.fields) if (!text(f?.label, 1, 40) || !path(f?.path)) return 'fields: label 1–40 и path'
    if (w.link !== undefined && !path(w.link)) return 'link — путь к данным'
  }
  if (w.type === 'counter') {
    if (!path(w.value)) return 'value — путь к числу'
    if (!text(w.label, 1, 40)) return 'label — 1–40 знаков'
  }
  if (w.type === 'input') {
    if (!names.has(w.tool)) return `tool "${String(w.tool).slice(0, 50)}" не у этого приложения`
    if (typeof w.arg !== 'string' || !/^[A-Za-z0-9_]{1,64}$/.test(w.arg)) return 'arg — имя аргумента'
    if (!text(w.title, 1, 24)) return 'title кнопки — 1–24 знака'
    if (w.placeholder !== undefined && !text(w.placeholder, 0, 80)) return 'placeholder — до 80 знаков'
  } else if (w.actions !== undefined) {
    if (!Array.isArray(w.actions) || w.actions.length > 4) return 'actions — до 4 кнопок'
    for (const a of w.actions) {
      const e = checkAction(a, names, w.type === 'list' || w.type === 'card')
      if (e) return e
    }
  }
  return null
}

/** Разбор panels манифеста: { panels, errors }. manifestTools — инструменты манифеста (имена без приставки, kind). */
export function parsePanels(raw, manifestTools) {
  const errors = []
  const panels = []
  const tools = new Map()
  for (const t of Array.isArray(manifestTools) ? manifestTools : []) if (t && typeof t.name === 'string') tools.set(t.name, { kind: t.kind })
  if (raw === undefined) return { panels, errors }
  if (!Array.isArray(raw)) return { panels, errors: ['panels — массив'] }
  const seen = new Set()
  for (const [i, p] of raw.entries()) {
    const at = typeof p?.id === 'string' ? p.id : `#${i}`
    const fail = why => errors.push(`Пропущено: панель ${at}: ${why}`)
    if (!p || typeof p !== 'object' || Array.isArray(p)) { fail('не объект'); continue }
    if (p.v !== 1) { fail('v — только 1'); continue }
    if (typeof p.id !== 'string' || !/^[a-z][a-z0-9_]{1,31}$/.test(p.id) || seen.has(p.id)) { fail('id — [a-z][a-z0-9_]{1,31}, уникальный'); continue }
    if (!text(p.title, 1, 40)) { fail('title — 1–40 знаков'); continue }
    if (p.role !== undefined && !(typeof p.role === 'string' && dropInvisible(p.role) === p.role && Array.from(p.role).length <= 2000)) { fail('role — до 2000 знаков, без невидимых символов'); continue }
    if (p.voice !== undefined && !(p.voice && typeof p.voice === 'object' && !Array.isArray(p.voice) && ['announce', 'commands'].every(k => p.voice[k] === undefined || typeof p.voice[k] === 'boolean'))) { fail('voice — {announce: bool, commands: bool}'); continue }
    if (size(p) > MAX_PANEL_BYTES) { fail('описание больше 32 КБ'); continue }
    const ptools = p.tools ?? []
    if (!Array.isArray(ptools) || ptools.length > 20) { fail('tools — до 20 инструментов'); continue }
    const missing = ptools.find(n => !tools.has(n))
    if (missing !== undefined) { fail(`инструмент "${String(missing).slice(0, 50)}" не у этого приложения`); continue }
    if (!Array.isArray(p.widgets) || p.widgets.length < 1 || p.widgets.length > 6) { fail('widgets — от 1 до 6'); continue }
    if (p.push !== undefined && (!Array.isArray(p.push) || p.push.length > 10 || !p.push.every(e => text(e, 1, 64)))) { fail('push — до 10 имён событий'); continue }
    if (p.order !== undefined && !(Number.isInteger(p.order) && p.order >= 0 && p.order <= 1000)) { fail('order — целое 0–1000'); continue }
    const widgets = []
    for (const w of p.widgets) {
      const why = checkWidget(w, tools)
      if (why) errors.push(`Пропущено: панель ${at}: виджет: ${why}`)
      else widgets.push(w)
    }
    if (!widgets.length) { fail('нет ни одного годного виджета'); continue }
    seen.add(p.id)
    panels.push({ ...p, widgets, icon: ICONS.has(p.icon) ? p.icon : 'list', order: p.order ?? 500 })
  }
  panels.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  if (panels.length > MAX_PANELS) { errors.push(`больше ${MAX_PANELS} панелей — лишние пропущены`); panels.length = MAX_PANELS }
  return { panels, errors }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2]
  if (!file) { console.error('Использование: node tools/panels-check.mjs <манифест.json | ->'); process.exit(2) }
  const m = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'))
  const { panels, errors } = parsePanels(Array.isArray(m) ? undefined : m.panels, Array.isArray(m) ? m : m.tools)
  for (const p of panels) console.log(`ok   ${p.id} (${p.widgets.length} виджет.)`)
  for (const e of errors) console.log(`FAIL ${e}`)
  process.exit(errors.length ? 1 : 0)
}
