"use strict"
// _kh-entry.js — do reinforcement entry hexes actually exist as tiles? And is the
// unit's hex written as the SAME string the client's coordToTileMap is keyed on?
const fs = require("fs")
const rules = require("./rules.js")
const map = JSON.parse(fs.readFileSync("chengpin.json", "utf8"))
const tiles = map.tiles || []
const clientKeys = new Set(tiles.map(t => t.coordID || t.displayCoord).filter(Boolean))
const serverKeys = new Set(tiles.map(t => t.displayCoord || t.coordID).filter(Boolean))
console.log("client key set size=" + clientKeys.size + "  server key set size=" + serverKeys.size +
	"  identical=" + ([...clientKeys].every(k => serverKeys.has(k)) && [...serverKeys].every(k => clientKeys.has(k))))

const g = rules.setup("e1", "Standard", undefined)
// every entry hex offered for every pending allied reinforcement
let offered = 0, notTile = 0
const bad = []
for (const u of g.reinforcementsPending) {
	const v = rules.view(g, "Allied")
	const A = v.actions || {}
	for (const arg of (A.deploy_reinforcement || [])) {
		const [uid, hex] = arg.split("_")
		if (uid !== u.id) continue
		offered++
		if (!clientKeys.has(hex)) { notTile++; if (bad.length < 10) bad.push(arg) }
	}
}
console.log("\npending allied reinforcements: " + g.reinforcementsPending.length)
console.log("deploy args offered: " + offered + "   NOT a client-resolvable tile: " + notTile)
if (bad.length) { console.log("  examples: " + bad.join(", ")) }

// what does the ACTUAL unit.hex look like after deploying, vs the client key set?
const v = rules.view(g, "Allied")
rules.action(g, "Allied", "deploy_reinforcement", v.actions.deploy_reinforcement[0])
const u = g.units[g.units.length - 1]
console.log("\ndeployed unit " + u.id + " hex=" + JSON.stringify(u.hex) + " type=" + typeof u.hex +
	"  clientCanResolve=" + clientKeys.has(u.hex))
console.log("  client key sample: " + JSON.stringify([...clientKeys].slice(0, 6)))
