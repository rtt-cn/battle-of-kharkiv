"use strict"
// kh-verify.js -- run against a live rules.js to confirm the three fixes at runtime.
const rules = require("./rules.js")
let fail = 0
function ok(c, m) { console.log((c ? "  PASS  " : "  FAIL  ") + m); if (!c) fail++ }

// --- A. observers must not be able to vote on an undo request ---
const g = rules.setup("verify-A", "Standard", undefined)
g.undo = [{ state: "allied_move", phase: "allied_move", active: "Allied", turn: 1 }]
g.undo_request = { player: "Allied", timestamp: Date.now() }
for (const who of ["Observer", "Nobody", "spectator"]) {
	const v = rules.view(g, who)
	ok(!v.actions || v.actions.accept_undo === undefined, "non-player '" + who + "' gets no accept_undo button")
	ok(!v.actions || v.actions.reject_undo === undefined, "non-player '" + who + "' gets no reject_undo button")
}
const vGer = rules.view(g, "German")
ok(vGer.actions && vGer.actions.accept_undo === 1, "the real opponent DOES get accept_undo")

// --- B. a unit is selectable while reinforcements are still pending ---
const g2 = rules.setup("verify-B", "Standard", undefined)
let v2 = rules.view(g2, "Allied")
ok(!!(v2.actions && v2.actions.deploy_reinforcement), "reinforcement deploy actions are offered")
rules.action(g2, "Allied", "deploy_reinforcement", v2.actions.deploy_reinforcement[0])
v2 = rules.view(g2, "Allied")
const deployed = g2.units.find(u => u.id === "SU1GD-1")
ok(!!deployed, "SU1GD-1 was deployed")
ok(!!(v2.actions && Array.isArray(v2.actions.unit) && v2.actions.unit.includes("SU1GD-1")),
	"the just-deployed unit is selectable even though other reinforcements are still pending")
if (v2.actions && v2.actions.deploy_reinforcement)
	ok(true, "reinforcement actions still offered alongside movement (" + v2.actions.deploy_reinforcement.length + " hexes)")
if (v2.actions && Array.isArray(v2.actions.unit) && v2.actions.unit.includes("SU1GD-1")) {
	rules.action(g2, "Allied", "unit", "SU1GD-1")
	const v3 = rules.view(g2, "Allied")
	const before = deployed.hex
	const mv = (v3.actions.move || []).filter(x => x.split(":")[0] !== before)
	if (mv.length) {
		rules.action(g2, "Allied", "move", mv[0])
		ok(g2.units.find(u => u.id === "SU1GD-1").hex !== before, "moving it actually changes its hex (" + before + " -> " + g2.units.find(u => u.id === "SU1GD-1").hex + ")")
	}
}

// --- C. redeploying must never create a duplicate unit id ---
const g3 = rules.setup("verify-C", "Standard", undefined)
const v3a = rules.view(g3, "Allied")
rules.action(g3, "Allied", "deploy_all_reinforcements", undefined)
g3.reinforcementsPending.push({ id: "SU1GD-1", name: "dup test", side: "Allied", movementRemaining: 8, movement: 8, delayed: false, zone: "1Gd" })
const beforeN = g3.units.length
const v3b = rules.view(g3, "Allied")
if (v3b.actions && v3b.actions.deploy_all_reinforcements) rules.action(g3, "Allied", "deploy_all_reinforcements", undefined)
const counts = {}
for (const u of g3.units) counts[u.id] = (counts[u.id] || 0) + 1
const dups = Object.entries(counts).filter(([, n]) => n > 1)
ok(dups.length === 0, "no duplicate unit ids after a second deploy pass" + (dups.length ? " (" + JSON.stringify(dups) + ")" : ""))
ok(g3.units.length === beforeN, "the re-injected already-deployed unit was NOT pushed again (" + beforeN + " -> " + g3.units.length + ")")

console.log(fail ? "\n*** " + fail + " CHECK(S) FAILED ***" : "\nALL KHARKIV FIX CHECKS PASSED")
process.exit(fail ? 1 : 0)
