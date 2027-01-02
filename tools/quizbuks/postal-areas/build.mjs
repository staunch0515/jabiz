#!/usr/bin/env node
// The areas of postal codes for the map beside the Sponsor's condition 「邮编」
// (quizbuks-web/sponsor/src/publishing/postal/<country>/<first two digits>.json). See README.md for the sources and commands.
//
//   node build.mjs <simplified GeoJSON of the areas> <output directory>
//
// A file is {code: [x, y, path, other files]}: the area's middle and outline in ten-thousandths of a degree (x east,
// y south, as SVG draws), and the other files that hold codes among its nearest, left out when there are none.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NEAREST = 40
const [input, output] = process.argv.slice(2)
if (!output) {
  console.error('node build.mjs <simplified GeoJSON> <output directory>')
  process.exit(2)
}

const unit = ([lon, lat]) => [Math.round(lon * 1e4), Math.round(-lat * 1e4)]

function area(ring) {
  let sum = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
  return sum / 2
}

function centre(ring) {
  const [ox, oy] = ring[0]
  let x = 0, y = 0, a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const cross = (ring[j][0] - ox) * (ring[i][1] - oy) - (ring[i][0] - ox) * (ring[j][1] - oy)
    a += cross
    x += (ring[j][0] + ring[i][0] - 2 * ox) * cross
    y += (ring[j][1] + ring[i][1] - 2 * oy) * cross
  }
  return a === 0 ? ring[0] : [Math.round(ox + x / (3 * a)), Math.round(oy + y / (3 * a))]
}

function path(rings) {
  return rings.map((ring) => {
    let [px, py] = ring[0]
    let d = `M${px} ${py}l`
    const steps = []
    for (const [x, y] of ring.slice(1, -1)) {
      if (x === px && y === py) continue
      steps.push(`${x - px} ${y - py}`)
      px = x
      py = y
    }
    return d + steps.join(' ').replaceAll(' -', '-') + 'z'
  }).join('')
}

const places = []
for (const { properties, geometry } of JSON.parse(readFileSync(input, 'utf8')).features) {
  const code = properties.ZCTA5CE20 ?? properties.code
  if (!geometry || !/^([0-9]{5}|[0-9]{7})$/.test(code)) continue
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const rings = polygons.flat().map((ring) => ring.map(unit)).filter((ring) => ring.length > 3 && area(ring) !== 0)
  if (rings.length === 0) continue
  const largest = rings.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a))
  places.push({ code, at: centre(largest), rings })
}

// Nearest by distance on the ground, looked up in cells of a degree (a tenth of one for Japan's, which lie closer), as
// many around as it takes.
const CELL = places[0].code.length === 7 ? 1e3 : 1e4
const cells = new Map()
const cell = ([x, y]) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`
for (const place of places) cells.set(cell(place.at), [...(cells.get(cell(place.at)) ?? []), place])
function nearest(place) {
  const [x, y] = place.at
  const narrow = Math.cos((y / 1e4) * Math.PI / 180)
  for (let reach = 1; ; reach++) {
    const found = []
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) found.push(...(cells.get(cell([x + i * CELL, y + j * CELL])) ?? []))
    }
    if (found.length > NEAREST || reach >= 12) {
      return found.map((other) => ({ other, far: Math.hypot((other.at[0] - x) * narrow, other.at[1] - y) }))
        .sort((a, b) => a.far - b.far).slice(0, NEAREST + 1).map(({ other }) => other)
    }
  }
}

const files = new Map()
for (const place of places.sort((a, b) => a.code.localeCompare(b.code))) {
  const own = place.code.slice(0, 2)
  const others = [...new Set(nearest(place).map((other) => other.code.slice(0, 2)))].filter((file) => file !== own).sort()
  if (!files.has(own)) files.set(own, {})
  files.get(own)[place.code] = [...place.at, path(place.rings), ...(others.length > 0 ? [others] : [])]
}
mkdirSync(output, { recursive: true })
let bytes = 0
for (const [name, content] of files) {
  const text = `{\n${Object.entries(content).map(([code, value]) => `"${code}":${JSON.stringify(value)}`).join(',\n')}\n}\n`
  bytes += text.length
  writeFileSync(join(output, `${name}.json`), text)
}
console.log(`${places.length} codes in ${files.size} files, ${(bytes / 1e6).toFixed(1)} MB`)
