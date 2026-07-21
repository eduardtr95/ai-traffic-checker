#!/usr/bin/env node
// Замер переходов из нейросетей (ChatGPT, Perplexity, Gemini и др.) на ваш
// сайт по данным Яндекс.Метрики. Утилита методики исследований PrivateSEO:
// https://private-seo.ru/issledovaniya
//
// Использование:
//   METRIKA_TOKEN=<OAuth-токен> node ai-traffic.js <номер счётчика> [дней=90]
//
// Токен: https://yandex.ru/dev/metrika/ru/intro/authorization
// Ничего не отправляет никуда, кроме API Метрики. Node 18+, без зависимостей.

const TOKEN = process.env.METRIKA_TOKEN
const COUNTER = process.argv[2]
const DAYS = parseInt(process.argv[3] || '90', 10)

if (!TOKEN || !COUNTER) {
  console.error('Использование: METRIKA_TOKEN=<токен> node ai-traffic.js <номер счётчика> [дней=90]')
  process.exit(1)
}

// Домены нейросетей, чьи рефералы считаем AI-переходами.
const AI = /chatgpt|openai|perplexity|claude\.|anthropic|gemini|bard\.google|copilot|deepseek|gigachat|you\.com|phind|poe\.com|mistral/i

const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)

async function api(params) {
  const url = 'https://api-metrika.yandex.net/stat/v1/data?' + new URLSearchParams({
    ids: COUNTER, date1: d(DAYS), date2: d(1), limit: '10000', ...params,
  })
  const res = await fetch(url, { headers: { Authorization: 'OAuth ' + TOKEN } })
  if (!res.ok) {
    console.error(`Метрика ответила ${res.status}: ${(await res.text()).slice(0, 200)}`)
    process.exit(2)
  }
  return res.json()
}

const referrals = await api({
  dimensions: 'ym:s:referalSource',
  metrics: 'ym:s:visits',
  filters: "ym:s:trafficSource=='referral'",
})
const organic = await api({ metrics: 'ym:s:visits', filters: "ym:s:trafficSource=='organic'" })

const ai = (referrals.data || [])
  .filter((row) => AI.test(row.dimensions[0]?.name || ''))
  .map((row) => ({ source: row.dimensions[0].name, visits: Math.round(row.metrics[0]) }))
  .sort((a, b) => b.visits - a.visits)

const aiTotal = ai.reduce((sum, row) => sum + row.visits, 0)
const organicTotal = Math.round(organic.totals?.[0] || 0)

console.log(`\nПереходы из нейросетей за ${DAYS} дней (счётчик ${COUNTER}):\n`)
if (ai.length) {
  for (const row of ai) console.log(`  ${row.source.padEnd(28)} ${row.visits}`)
} else {
  console.log('  не найдено — нейросети пока не приводят посетителей')
}
console.log(`\n  Итого из нейросетей: ${aiTotal}`)
console.log(`  Из поиска за тот же период: ${organicTotal}`)
if (organicTotal) console.log(`  Доля AI-трафика: ${(100 * aiTotal / organicTotal).toFixed(2)}% от органики`)
console.log(`\nВажно: это нижняя оценка — переходы из Нейро и Алисы Метрика
учитывает как поисковые, часть переходов из приложений ChatGPT приходит
без метки источника. Методика и данные по рынку:
https://private-seo.ru/issledovaniya\n`)
