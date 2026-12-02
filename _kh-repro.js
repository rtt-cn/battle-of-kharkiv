"use strict"
// _kh-repro.js — reproduce "deployed reinforcement cannot be moved / position not updated"
const rules = require("./rules.js")
const GERMAN = "German", ALLIED = "Allied"

function show(g, tag) {
	const u = g.units.find(x => x.id === g.selectedUnit)
	console.log("  [" + tag + "] state=" + g.state + " sel=" + g.selectedUnit +
		" hex=" + (u ? u.hex : "-") + " mv=" + (u ? u.movementRemaining : "-") + " moved=" + (u ? u.moved : "-") +
		" units=" + g.units.length)
}

const g = rules.setup("repro1", "Standard", undefined)
console.log("=== start ===")
show(g, "t0")
console.log("  active=" + g.active + " pending=" + g.reinforcementsPending.length)

// 1. let the AI/German do nothing; drive straight into allied movement, then deploy a reinforcement
let guard = 0
let deployed = null
while (guard++ < 400 && !deployed) {
	const p = g.active
	if (p === "None" || !p) break
	const v = rules.view(g, p)
	const A = v.actions || {}
	if (A.deploy_reinforcement && A.deploy_reinforcement.length) {
		const arg = A.deploy_reinforcement[0]
		const [uid, hex] = arg.split("_")
		console.log("\n=== deploying reinforcement: " + uid + " -> " + hex + " (arg=" + arg + ") ===")
		rules.action(g, p, "deploy_reinforcement", arg)
		deployed = g.units.find(x => x.id === uid)
		show(g, "after deploy")
		console.log("  deployed unit: hex=" + deployed.hex + " mv=" + deployed.movementRemaining + " moved=" + deployed.moved + " disorganized=" + deployed.disorganized)
		break
	}
	// otherwise take any progress action
	let action = null, arg
	for (const k of ["end_phase", "done", "finish", "end_reinforcement", "cancel", "unit", "move", "attack", "skip"]) {
		if (k in A && A[k] && !(Array.isArray(A[k]) && !A[k].length)) { action = k; arg = Array.isArray(A[k]) ? A[k][0] : undefined; break }
	}
	if (!action) { console.log("  no progress action in state " + g.state + "; actions=" + JSON.stringify(Object.keys(A))); break }
	try { rules.action(g, p, action, arg) } catch (e) { console.log("  threw " + action + ": " + e.message); break }
}

// 2. now try to MOVE the deployed unit
console.log("\n=== now try to move the deployed unit ===")
guard = 0
let moved = false
while (guard++ < 200) {
	const p = g.active
	if (!p || p === "None") { console.log("  no active player, state=" + g.state); break }
	const v = rules.view(g, p)
	const A = v.actions || {}
	if (A.unit && A.unit.includes(deployed.id)) {
		console.log("  selecting unit " + deployed.id)
		rules.action(g, p, "unit", deployed.id)
		const v2 = rules.view(g, p)
		const A2 = v2.actions || {}
		console.log("  after select: state=" + g.state + " move options=" + (A2.move ? A2.move.length : "none"))
		if (A2.move && A2.move.length) {
			const cur = deployed.hex
			const target = A2.move.find(x => x.split(":")[0] !== cur)
			console.log("  current hex=" + cur + "   target arg=" + target)
			const before = deployed.hex
			rules.action(g, p, "move", target)
			const after = g.units.find(x => x.id === deployed.id).hex
			console.log("  hex before=" + before + "  after=" + after + "   CHANGED=" + (before !== after))
			// re-render check: is the unit's hex still a valid map tile?
			moved = true
			break
		}
	}
	let action = null, arg
	for (const k of ["end_phase", "done", "finish", "end_reinforcement", "cancel", "attack", "skip"]) {
		if (k in A && A[k] && !(Array.isArray(A[k]) && !A[k].length)) { action = k; arg = Array.isArray(A[k]) ? A[k][0] : undefined; break }
	}
	if (!action) {
		if (A.unit && A.unit.length) { action = "unit"; arg = A.unit[0] }
		else { console.log("  stalled in " + g.state + " actions=" + JSON.stringify(Object.keys(A))); break }
	}
	try { rules.action(g, p, action, arg) } catch (e) { console.log("  threw " + action + ": " + e.message); break }
}
if (!moved) console.log("  *** could not exercise a move of the deployed unit ***")
