"use strict"
// _kh-observer.js — prove a third-party (Observer / non-player) gets accept_undo / reject_undo
const rules = require("./rules.js")
const g = rules.setup("obs1", "Standard", undefined)
// put the game into a state where an undo request exists
console.log("state=" + g.state + " active=" + g.active)
console.log("roles=" + JSON.stringify(rules.roles))
// make an undo-request situation: german move phase, then request undo
// simplest: fabricate undo_request directly, as request_undo would
g.undo_request = { player: "Allied", timestamp: Date.now() }
g.undo = [{ state: "allied_move", phase: "allied_move", active: "Allied", turn: 1 }]
for (const who of ["Allied", "German", "Observer", "Nobody", "spectator"]) {
	const v = rules.view(g, who)
	const A = v.actions || {}
	console.log("  view(" + who.padEnd(9) + ") actions=" + JSON.stringify(Object.keys(A)) +
		"  accept_undo=" + (A.accept_undo !== undefined) + " reject_undo=" + (A.reject_undo !== undefined))
	// and can they actually perform it?
	if (A.accept_undo !== undefined) {
		const g2 = JSON.parse(JSON.stringify(g))
		try {
			rules.action(g2, who, "accept_undo", undefined)
			console.log("      -> " + who + " SUCCESSFULLY accepted the undo (undo_request now " + JSON.stringify(g2.undo_request) + ")")
		} catch (e) {
			console.log("      -> " + who + " action threw: " + e.message)
		}
	}
}
