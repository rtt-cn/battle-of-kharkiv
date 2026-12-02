"use strict"
// _kh-flow.js — exhaustively probe EVERY unit the view says is selectable, and for each
// check that clicking each green (move) hex actually relocates it.
const rules = require("./rules.js")
const fs = require("fs")
const map = JSON.parse(fs.readFileSync("chengpin.json", "utf8"))
const TILES = new Set((map.tiles || []).map(t => t.displayCoord || t.coordID).filter(Boolean))

function probe(seed) {
	const g = rules.setup(seed, "Standard", undefined)
	let issues = 0
	// skip reinforcements entirely: take end_reinforcement so we test plain units
	let v = rules.view(g, "Allied")
	if (v.actions.end_reinforcement) { try { rules.action(g, "Allied", "end_reinforcement", undefined) } catch (e) {} }
	v = rules.view(g, "Allied")
	const selectable = (v.actions.unit || []).slice()
	console.log("seed=" + seed + " state=" + g.state + " selectable units=" + selectable.length + " -> " + selectable.join(","))
	for (const id of selectable) {
		const before = g.units.find(u => u.id === id).hex
		rules.action(g, "Allied", "unit", id)
		const v2 = rules.view(g, "Allied")
		const moves = (v2.actions.move || []).slice()
		// every move arg MUST be a real tile, and the unit's own hex must be offered
		for (const m of moves) {
			const hx = m.split(":")[0]
			if (!TILES.has(hx)) { console.log("  *** " + id + ": move arg offers NON-TILE hex " + JSON.stringify(hx)); issues++ }
		}
		if (!moves.some(m => m.split(":")[0] === before)) { console.log("  *** " + id + ": own hex " + before + " not offered as a move target"); issues++ }
		// now actually click a green hex that is NOT the current one
		const onward = moves.filter(m => m.split(":")[0] !== before)
		if (onward.length) {
			const pick = onward[0]
			rules.action(g, "Allied", "move", pick)
			const after = g.units.find(u => u.id === id).hex
			const changed = after !== before
			if (!changed) { console.log("  *** " + id + ": clicked " + pick + " but hex stayed " + after + "  <== THE REPORTED BUG"); issues++ }
			else console.log("  ok  " + id + ": " + before + " -> " + after + "  (mv left " + g.units.find(u => u.id === id).movementRemaining + ")")
		} else {
			console.log("  --  " + id + " at " + before + ": no onward green hex offered (mv=" + g.units.find(u => u.id === id).movementRemaining + ")")
		}
		// reset selection so the next unit can be selected
		if (g.state === "move_unit") { try { rules.action(g, "Allied", "cancel", undefined) } catch (e) {} }
	}
	return issues
}

let total = 0
for (const s of ["f1", "f2"]) total += probe(s)
console.log("\ntotal issues: " + total)
