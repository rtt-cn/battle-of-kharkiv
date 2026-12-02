"use strict"
// _kh-final.js — prove: while ANY reinforcement is still pending, NO unit on the map
// can be selected or moved (the prompt() early-returns before the unit list is built).
const rules = require("./rules.js")
const g = rules.setup("fin1", "Standard", undefined)

function unitsOffered(tag) {
	const v = rules.view(g, "Allied")
	const A = v.actions || {}
	const pending = (g.reinforcementsPending || []).filter(u => u.side === "Allied" && !u.delayed).length
	const onMap = g.units.filter(u => u.side === "Allied").length
	console.log("  [" + tag + "] state=" + g.state +
		"  alliedOnMap=" + onMap + "  pendingAllied=" + pending +
		"  ALLIED-selectable=" + JSON.stringify(A.unit || []) +
		"  deployArgs=" + ((A.deploy_reinforcement || []).length) +
		"  keys=" + JSON.stringify(Object.keys(A)))
	return A
}

console.log("=== deploy ONE reinforcement, then see if it (or anything) can be moved ===")
let A = unitsOffered("initial")
rules.action(g, "Allied", "deploy_reinforcement", A.deploy_reinforcement[0])
const u = g.units.find(x => x.id === "SU1GD-1")
console.log("  -> deployed SU1GD-1 at " + u.hex + " (moved=" + u.moved + ", mv=" + u.movementRemaining + ")")
A = unitsOffered("after deploying 1 of 18")

console.log("\n=== now mark ALL remaining pending as delayed, as skip_reinforcement does ===")
rules.action(g, "Allied", "skip_reinforcement", undefined)
A = unitsOffered("after skip_reinforcement")
if ((A.unit || []).includes("SU1GD-1")) {
	console.log("\n  ==> the deployed unit IS now selectable; moving it:")
	rules.action(g, "Allied", "unit", "SU1GD-1")
	const v2 = rules.view(g, "Allied")
	const moves = (v2.actions.move || []).filter(x => x.split(":")[0] !== u.hex)
	if (moves.length) {
		const before = u.hex
		rules.action(g, "Allied", "move", moves[0])
		const u2 = g.units.find(x => x.id === "SU1GD-1")
		console.log("      " + before + " -> " + u2.hex + "  changed=" + (before !== u2.hex) + "  mvLeft=" + u2.movementRemaining)
	}
} else {
	console.log("\n  ==> STILL not selectable")
}
