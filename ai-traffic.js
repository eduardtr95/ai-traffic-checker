#!/usr/bin/env node
// Сколько визитов из ChatGPT, Алисы, Perplexity и других нейросетей получает ваш сайт,
// по данным Яндекс Метрики. Правило подсчёта то же, что в исследовании PrivateSEO:
// https://private-seo.ru/issledovaniya/ai-trafik
//
// Запуск:  METRIKA_TOKEN=<токен> node ai-traffic.js <номер счётчика> [месяц ГГГГ-ММ]
// Токен:   https://yandex.ru/dev/metrika/ru/intro/authorization
// Обращается только к API Метрики. Node 18+, без зависимостей.

const TOKEN = process.env.METRIKA_TOKEN
const COUNTER = process.argv[2]
const now = new Date()
const MONTH = process.argv[3] || new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1)).toISOString().slice(0, 7)

if (!TOKEN || !/^\d+$/.test(COUNTER || '') || !/^\d{4}-(0[1-9]|1[0-2])$/.test(MONTH)) {
  console.error('Запуск: METRIKA_TOKEN=<токен> node ai-traffic.js <номер счётчика> [месяц ГГГГ-ММ]')
  process.exit(1)
}

// Визит считаем пришедшим из нейросети в двух случаях:
// 1) известен адрес перехода, и это адрес нейросети;
// 2) адреса нет (Метрика пишет «прямой заход»), но в ссылке осталась метка, которую ставит сама нейросеть.
// Визиты, которые Метрика отнесла к поиску, остаются в поиске.
const REFERER = '(chatgpt|chat.openai|openai.com|perplexity|claude.ai|anthropic.com|gemini.google|bard.google|copilot.microsoft|deepseek|giga.chat|gigachat|ya.ru/alice|alice.yandex|yandex.ru/neuro|neuro.yandex)'
const UTM = '^(chatgpt|openai|perplexity|claude|anthropic|gemini|copilot|deepseek|gigachat)'
const NOT_SEARCH = "ym:s:trafficSource!='organic'"
const AI = `((ym:s:referer=~'${REFERER}' AND ${NOT_SEARCH}) OR (ym:s:lastUTMSource=~'${UTM}' AND ym:s:lastTrafficSource=='direct' AND ${NOT_SEARCH}))`
const SEARCH = "ym:s:trafficSource=='organic' AND ym:s:isRobot=='No'" // поиск без роботов

const NAMES = [['ChatGPT', /chatgpt|openai/], ['Perplexity', /perplexity/], ['Claude', /claude|anthropic/], ['Gemini', /gemini|bard/],
  ['Copilot', /copilot/], ['DeepSeek', /deepseek/], ['GigaChat', /giga/], ['Алиса', /alice|yandex|(^|\.)ya\.ru$/]]
const nameOf = (...values) => {
  for (const v of values) { const hit = v && NAMES.find(([, re]) => re.test(String(v).toLowerCase())); if (hit) return hit[0] }
  return 'Другая нейросеть'
}

const [y, m] = MONTH.split('-').map(Number)
const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)

async function api(params) {
  const query = new URLSearchParams({ ids: COUNTER, date1: `${MONTH}-01`, date2: lastDay, metrics: 'ym:s:visits', accuracy: 'full', limit: '10000',
    include_undefined: 'true', // без этого Метрика молча выбрасывает визиты, где нет адреса перехода или метки
    ...params })
  const res = await fetch('https://api-metrika.yandex.net/stat/v1/data?' + query, { headers: { Authorization: 'OAuth ' + TOKEN } })
  if (!res.ok) { console.error(`Метрика ответила ${res.status}: ${(await res.text()).slice(0, 200)}`); process.exit(2) }
  return res.json()
}

async function main() {
const [ai, search] = await Promise.all([
  api({ filters: AI, dimensions: 'ym:s:refererDomain,ym:s:lastUTMSource' }),
  api({ filters: SEARCH }),
])
const by = {}
for (const row of ai.data) { const n = nameOf(row.dimensions[0]?.name, row.dimensions[1]?.name); by[n] = (by[n] || 0) + row.metrics[0] }
const total = Math.round(ai.totals[0]), organic = Math.round(search.totals[0])

console.log(`\nВизиты из нейросетей, ${MONTH}, счётчик ${COUNTER}\n`)
for (const [n, v] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log(`  ${n.padEnd(18)} ${Math.round(v)}`)
console.log(`\n  Всего из нейросетей         ${total}`)
console.log(`  Из поиска, без роботов      ${organic}`)
if (organic) console.log(`  На 1000 визитов из поиска   ${(1000 * total / organic).toFixed(1).replace('.', ',')}`)
if (ai.sampled || search.sampled) console.log('\n  Внимание: Метрика посчитала по части данных, цифры приблизительные.')
const shown = Math.round(Object.values(by).reduce((a, b) => a + b, 0))
if (shown !== total) console.log('\n  Внимание: список по нейросетям неполный, верьте итоговой строке.')
if (ai.contains_sensitive_data || search.contains_sensitive_data) console.log('\n  Внимание: Метрика может скрывать часть данных, результат может быть неполным.')
console.log('\nСравнить с другими сайтами: https://private-seo.ru/issledovaniya/ai-trafik\n')
}

main().catch((e) => { console.error('Не получилось: ' + e.message); process.exit(2) })
