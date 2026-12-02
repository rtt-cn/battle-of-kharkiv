"use strict"
// _kh-move.js — deploy ONE reinforcement, then move it step by step and verify
// (1) server hex really changes, (2) the new hex is a valid tile, (3) the view a
//     *different* client would build still contains the unit at the new hex.
const rules = require("./rules.js")
const fs = require("fs")
const map = JSON.parse(fs.readFileSync("chengpin.json", "utf8"))
const TILES = new Set((map.tiles || []).map(t => t.displayCoord || t.coordID).filter(Boolean))

const g = rules.setup("mv1", "Standard", undefined)
let v = rules.view(g, "Allied")
rules.action(g, "Allied", "deploy_reinforcement", v.actions.deploy_reinforcement[0])
let u = g.units.find(x => x.id === "SU1GD-1")
console.log("deployed: hex=" + u.hex + " validTile=" + TILES.has(u.hex) + " mv=" + u.movementRemaining)

for (let step = 1; step <= 6; ++step) {
	v = rules.view(g, "Allied")
	const A = v.actions || {}
	if (!A.unit || !A.unit.includes("SU1GD-1")) {
		console.log("step " + step + ": unit not selectable. state=" + g.state + " actions=" + JSON.stringify(Object.keys(A)) + " moved=" + u.moved + " mv=" + u.movementRemaining)
		break
	}
	rules.action(g, "Allied", "unit", "SU1GD-1")
	v = rules.view(g, "Allied")
	const mov = (v.actions || {}).move || []
	const cur = u.hex
	const opts = mov.filter(x => x.split(":")[0] !== cur)
	if (!opts.length) { console.log("step " + step + ": no onward move offered (state=" + g.state + ")"); break }
	const arg = opts[0]
	const targetHex = arg.split(":")[0]
	const cost = arg.split(":")[1]
	rules.action(g, "Allied", "move", arg)
	const u2 = g.units.find(x => x.id === "SU1GD-1")
	console.log("step " + step + ": " + cur + " -> " + u2.hex + " (arg=" + arg + ", cost=" + cost + ")" +
		"  changed=" + (cur !== u2.hex) + "  validTile=" + TILES.has(u2.hex) +
		"  mv=" + u2.movementRemaining + "  state=" + g.state)
	// (3) what the OPPONENT's view says — this is what the other client renders
	const vo = rules.view(g, "German")
	const inOppView = (vo.units || []).find(x => x.id === "SU1GD-1")
	console.log("        opponent view sees hex=" + (inOppView ? inOppView.hex : "MISSING") +
		"   unitsInView=" + (vo.units || []).length)
	// duplicate check
	const ids = {}
	for (const x of g.units) ids[x.id] = (ids[x.id] || 0) + 1
	const d = Object.entries(ids).filter(([, n]) => n > 1)
	if (d.length) console.log("        *** DUPLICATE IDS: " + JSON.stringify(d))
}
