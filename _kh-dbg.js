"use strict"
const rules = require("./rules.js")
const g = rules.setup("dbg1", "Standard", undefined)
function dump(tag) {
	const v = rules.view(g, "Allied")
	const A = v.actions || {}
	console.log("[" + tag + "] state=" + g.state + " phase=" + g.phase + " active=" + g.active)
	console.log("   actions: " + JSON.stringify(Object.keys(A)))
	console.log("   unit[]: " + JSON.stringify(A.unit || []))
	console.log("   pending reinf: " + (g.reinforcementsPending || []).length + "  currentReinforcementSelect=" + JSON.stringify(g.currentReinforcementSelect))
	console.log("   allied units on map: " + g.units.filter(u => u.side === "Allied").map(u => u.id + "(moved=" + u.moved + ",mv=" + u.movementRemaining + ",dis=" + u.disorganized + ")").join(" "))
	console.log("   unitStates: " + JSON.stringify(v.unitStates || {}))
}
dump("initial")
console.log("\n--- calling end_reinforcement ---")
rules.action(g, "Allied", "end_reinforcement", undefined)
dump("after end_reinforcement")
console.log("\n--- calling end_phase ---")
try { rules.action(g, "Allied", "end_phase", undefined) } catch (e) { console.log("  threw: " + e.message) }
dump("after end_phase")
