"use strict"
// kh-probe.js — load the module and inspect the actual reinforcement data & unit ids
const rules = require("./rules.js")
console.log("--- exports ---")
console.log("  roles=" + JSON.stringify(rules.roles) + " scenarios=" + JSON.stringify(rules.scenarios))
const g = rules.setup("probe1", "Standard", undefined)
console.log("\n--- setup ---")
console.log("  state=" + g.state + " phase=" + g.phase + " active=" + g.active + " turn=" + g.turn)
console.log("  units on map: " + g.units.length)
console.log("  reinforcementsPending: " + JSON.stringify(g.reinforcementsPending))
console.log("\n--- unit ids on map ---")
console.log("  " + g.units.map(u => u.id + "[" + u.side + "]").join(", "))
console.log("\n--- REINFORCEMENTS schedule exposed to the view ---")
const v = rules.view(g, "German")
console.log("  view.reinforcements_schedule keys: " + JSON.stringify(Object.keys(v.reinforcements_schedule || {})))
for (const t of Object.keys(v.reinforcements_schedule || {})) {
	const s = v.reinforcements_schedule[t]
	console.log("   turn " + t + ": german=" + JSON.stringify((s.german || []).map(x => x.id)) + " allied=" + JSON.stringify((s.allied || []).map(x => x.id)))
}
