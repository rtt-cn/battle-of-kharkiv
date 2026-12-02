"use strict"
const fs = require("fs")
const map = JSON.parse(fs.readFileSync("chengpin.json", "utf8"))
const tiles = map.tiles || []
console.log("tiles: " + tiles.length)
let both = 0, differ = 0, onlyCoord = 0, onlyDisplay = 0, neither = 0
const samples = []
for (const t of tiles) {
	const hasC = t.coordID !== undefined && t.coordID !== null && t.coordID !== ""
	const hasD = t.displayCoord !== undefined && t.displayCoord !== null && t.displayCoord !== ""
	if (hasC && hasD) { both++; if (t.coordID !== t.displayCoord) { differ++; if (samples.length < 12) samples.push({ coordID: t.coordID, displayCoord: t.displayCoord, q: t.q, r: t.r }) } }
	else if (hasC) onlyCoord++
	else if (hasD) onlyDisplay++
	else neither++
}
console.log("  both set      : " + both)
console.log("  ...and DIFFER : " + differ + "   <== server emits displayCoord, client looks up coordID")
console.log("  only coordID  : " + onlyCoord)
console.log("  only display  : " + onlyDisplay)
console.log("  neither       : " + neither)
if (samples.length) { console.log("\n  sample mismatching tiles:"); for (const s of samples) console.log("    coordID=" + JSON.stringify(s.coordID) + "  displayCoord=" + JSON.stringify(s.displayCoord) + "  (q,r)=" + s.q + "," + s.r) }

// how many tiles would the CLIENT fail to resolve by coordID?
const byCoord = new Set(), byDisplay = new Set()
for (const t of tiles) { if (t.coordID) byCoord.add(t.coordID); if (t.displayCoord) byDisplay.add(t.displayCoord) }
console.log("\n  distinct coordID: " + byCoord.size + "   distinct displayCoord: " + byDisplay.size)
// server-side hex ids = displayCoord || coordID
const serverIds = new Set(tiles.map(t => t.displayCoord || t.coordID).filter(Boolean))
let unresolvable = 0
const bad = []
for (const id of serverIds) if (!byCoord.has(id)) { unresolvable++; if (bad.length < 12) bad.push(id) }
console.log("  server hex ids total: " + serverIds.size)
console.log("  ...that the CLIENT cannot resolve (not a coordID): " + unresolvable)
if (bad.length) console.log("    e.g. " + bad.join(", "))
