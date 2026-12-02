"use strict"
// _kh-coords.js — replicate the CLIENT's coordToHex/hexToPixel and find hexes where the
// computed pixel position is not a finite number (browser drops "NaNpx" -> piece never moves)
const fs = require("fs")
const map = JSON.parse(fs.readFileSync("chengpin.json", "utf8"))
const rules = require("./rules.js")

console.log("=== mapData fields the client needs ===")
for (const k of ["baseRadius", "gOffX", "gOffY", "tiles"]) {
	const v = map[k]
	console.log("  " + k + " = " + (k === "tiles" ? (v ? v.length + " items" : "MISSING") : JSON.stringify(v)))
}
const tiles = map.tiles || []
console.log("\n=== tile field coverage ===")
let noQ = 0, noR = 0, noCoord = 0
const badTiles = []
for (const t of tiles) {
	const bad = (t.q === undefined || t.q === null) || (t.r === undefined || t.r === null) || !(t.coordID || t.displayCoord)
	if (t.q === undefined || t.q === null) noQ++
	if (t.r === undefined || t.r === null) noR++
	if (!(t.coordID || t.displayCoord)) noCoord++
	if (bad && badTiles.length < 8) badTiles.push(t)
}
console.log("  tiles missing q: " + noQ + "   missing r: " + noR + "   missing coord: " + noCoord)
for (const t of badTiles) console.log("    " + JSON.stringify(t))

// client-side maps
const coordToTileMap = new Map()
for (const t of tiles) { const c = t.coordID || t.displayCoord; if (c) coordToTileMap.set(c, t) }
function coordToHex(coord) { const t = coordToTileMap.get(coord); return t ? { q: t.q, r: t.r } : null }
function hexToPixel(q, r, radius, offX, offY) {
	const sqrt3 = Math.sqrt(3)
	return { x: radius * sqrt3 * (q + r / 2) + offX, y: radius * 1.5 * r + offY }
}
const R = map.baseRadius, OX = map.gOffX, OY = map.gOffY

console.log("\n=== every hex the SERVER can put a unit on, resolved the way the client does ===")
// collect all hex strings the module can produce: entry zones + all tiles
const zoneFnSrc = fs.readFileSync("rules.js", "utf8")
const hexes = new Set()
for (const mm of zoneFnSrc.matchAll(/"(\d{4})"/g)) hexes.add(mm[1])
console.log("  distinct 4-digit hex literals found in rules.js: " + hexes.size)
let unresolvable = 0, nanPos = 0
const bad = []
for (const h of hexes) {
	const c = coordToHex(h)
	if (!c) { unresolvable++; if (bad.length < 15) bad.push(h + " (NOT A TILE)"); continue }
	const p = hexToPixel(c.q, c.r, R, OX, OY)
	if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { nanPos++; if (bad.length < 15) bad.push(h + " (NaN pos: q=" + c.q + " r=" + c.r + ")"); }
}
console.log("  unresolvable (not a tile)      : " + unresolvable)
console.log("  resolvable but non-finite pixel: " + nanPos)
if (bad.length) { console.log("  examples:"); for (const b of bad) console.log("    " + b) }
else console.log("  ==> all hexes resolve to a finite pixel position")

// Are all 925 tiles' own coords resolvable & finite?
let tileBad = 0
for (const t of tiles) {
	const c = coordToHex(t.coordID || t.displayCoord)
	if (!c) { tileBad++; continue }
	const p = hexToPixel(c.q, c.r, R, OX, OY)
	if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) tileBad++
}
console.log("\n  tiles whose own position is unresolvable/NaN: " + tileBad)
