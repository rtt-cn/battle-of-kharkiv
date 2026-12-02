"use strict"
// _kh-dup.js — does a DEPLOYED unit get re-added to reinforcementsPending next turn
// (and thus deployed twice => duplicate ids => one DOM element, stale position, "void attack")?
const rules = require("./rules.js")
const g = rules.setup("dup1", "Standard", undefined)

function ids() {
	const c = {}
	for (const u of g.units) c[u.id] = (c[u.id] || 0) + 1
	return c
}
function report(tag) {
	const c = ids()
	const d = Object.entries(c).filter(([, n]) => n > 1)
	const deployedNames = new Set(g.units.map(u => u.id))
	const pendingDup = (g.reinforcementsPending || []).filter(p => deployedNames.has(p.id) && !p.delayed)
	console.log("[" + tag + "] turn=" + g.turn + " phase=" + g.phase + " units=" + g.units.length +
		" pending=" + (g.reinforcementsPending || []).length)
	if (d.length) console.log("   *** DUPLICATE ids on map: " + JSON.stringify(d))
	if (pendingDup.length) console.log("   *** ALREADY-DEPLOYED units back in pending: " + pendingDup.map(p => p.id).join(", "))
	return { d, pendingDup }
}

// turn 1: deploy everything, then walk the turn forward
let v = rules.view(g, "Allied")
rules.action(g, "Allied", "deploy_all_reinforcements", undefined)
report("after deploy_all (turn 1)")
rules.action(g, "Allied", "end_phase", undefined)
report("allied_combat")
rules.action(g, "Allied", "end_phase", undefined)
report("after allied end_phase")

// advance: German move -> German combat -> turn 2
let guard = 0
let lastTurn = g.turn
while (guard++ < 60) {
	if (g.turn !== lastTurn) { report("TURN " + g.turn + " begins"); lastTurn = g.turn }
	const p = g.active
	if (!p || p === "None") break
	const vv = rules.view(g, p)
	const A = vv.actions || {}
	let action = null, arg
	if (A.done !== undefined || A.end_phase !== undefined) { action = A.done !== undefined ? "done" : "end_phase" }
	else if (A.deploy_all_reinforcements !== undefined) { action = "deploy_all_reinforcements"; arg = undefined }
	else if (A.end_reinforcement !== undefined) { action = "end_reinforcement" }
	else if (A.unit && A.unit.length) { action = "unit"; arg = A.unit[0] }
	else { const k = Object.keys(A).filter(x => A[x] && !/_timeout$/.test(x)); if (!k.length) break; action = k[0]; arg = Array.isArray(A[action]) ? A[action][0] : undefined }
	try { rules.action(g, p, action, arg) } catch (e) { console.log("   threw " + action + " by " + p + ": " + e.message); break }
	if (g.state === "game_over") break
	if (g.turn >= 4) break
}
report("FINAL (turn " + g.turn + ")")
