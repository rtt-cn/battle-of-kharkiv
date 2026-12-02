"use strict"
const rules = require("./rules.js")
const g = rules.setup("dup2", "Standard", undefined)
function dup(tag) {
	const c = {}
	for (const u of g.units) c[u.id] = (c[u.id] || 0) + 1
	const d = Object.entries(c).filter(([, n]) => n > 1)
	console.log("[" + tag + "] units=" + g.units.length + "  DUPLICATES=" + (d.length ? JSON.stringify(d) : "none"))
	return d.length
}
let v = rules.view(g, "Allied")
rules.action(g, "Allied", "deploy_all_reinforcements", undefined)
dup("t1 deploy_all")
// go to turn 2 and click deploy_all again (the UI offers it)
let guard = 0
while (guard++ < 80 && g.turn < 2) {
	const p = g.active; if (!p || p === "None") break
	const A = rules.view(g, p).actions || {}
	let a = null, arg
	if (A.done !== undefined) a = "done"
	else if (A.end_phase !== undefined) a = "end_phase"
	else if (A.deploy_all_reinforcements !== undefined) a = "deploy_all_reinforcements"
	else if (A.end_reinforcement !== undefined) a = "end_reinforcement"
	else if (A.skip_reinforcement !== undefined) a = "skip_reinforcement"
	else if (A.unit && A.unit.length) { a = "unit"; arg = A.unit[0] }
	else { const k = Object.keys(A).filter(x => A[x]); if (!k.length) break; a = k[0] }
	try { rules.action(g, p, a, arg) } catch (e) { break }
	if (g.state === "game_over") break
}
dup("turn " + g.turn + " start")
console.log("  pending=" + g.reinforcementsPending.length + " (already-deployed among them: " +
	g.reinforcementsPending.filter(p => g.units.some(u => u.id === p.id)).length + ")")
console.log("\n  >>> clicking deploy_all_reinforcements again on turn " + g.turn + " ...")
try { rules.action(g, "Allied", "deploy_all_reinforcements", undefined) } catch (e) { console.log("  threw: " + e.message) }
const d = dup("after 2nd deploy_all")
console.log("\n  === the client keys piece elements by unit.id (play.js:850 unitElements[unit.id] = unitEl) ===")
console.log("  === two units sharing one id  ==>  ONE DOM element  ==>  the piece can only show ONE position ===")
console.log("  === the other unit still exists server-side and can still attack from ITS hex  ==>  虚空攻击 ===")
const c = {}
for (const u of g.units) (c[u.id] = c[u.id] || []).push(u.hex)
for (const [id, hexes] of Object.entries(c)) if (hexes.length > 1) console.log("      " + id + " occupies " + JSON.stringify(hexes))
