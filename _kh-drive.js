"use strict"
// _kh-drive.js — drive a kharkiv game and look for the reported symptoms:
//   (a) duplicate unit ids in game.units  -> two units share one DOM element (piece stops updating)
//   (b) unit.hex not a real map tile      -> renderUnits() bails (piece stays where it was = "虚空攻击")
const fs = require("fs")
const rules = require("./rules.js")
const map = JSON.parse(fs.readFileSync("chengpin.json", "utf8"))
const TILES = new Set((map.tiles || []).map(t => t.displayCoord || t.coordID).filter(Boolean))
console.log("map tiles: " + TILES.size)

const GERMAN = "German", ALLIED = "Allied"
let problems = 0
function check(g, where) {
	// (a) duplicate ids
	const seen = new Map()
	for (const u of g.units) seen.set(u.id, (seen.get(u.id) || 0) + 1)
	const dups = [...seen].filter(([, n]) => n > 1)
	if (dups.length) {
		problems++
		console.log("  *** [" + where + "] DUPLICATE unit ids in game.units: " + dups.map(([id, n]) => id + "x" + n).join(", "))
	}
	// (a2) a unit both on the map and still pending
	const onMap = new Set(g.units.map(u => u.id))
	const stillPending = (g.reinforcementsPending || []).filter(p => onMap.has(p.id))
	if (stillPending.length) {
		problems++
		console.log("  *** [" + where + "] unit BOTH on map and pending: " + stillPending.map(u => u.id).join(", "))
	}
	// (b) hex not a real tile
	const badHex = g.units.filter(u => !TILES.has(u.hex))
	if (badHex.length) {
		problems++
		console.log("  *** [" + where + "] unit.hex is NOT a map tile: " + badHex.map(u => u.id + "@" + JSON.stringify(u.hex)).join(", "))
	}
	// (c) duplicate HEIGHT of same id is fine; but check stacking sanity
	return problems
}

function act(g, player, action, arg) { return rules.action(g, player, action, arg) }

function drive(seed, maxSteps) {
	const g = rules.setup(seed, "Standard", undefined)
	let steps = 0
	const counts = {}
	while (g.state !== "game_over" && steps < maxSteps) {
		steps++
		const player = g.active === "None" ? null : g.active
		if (!player) break
		const v = rules.view(g, player)
		const A = v.actions || {}
		const keys = Object.keys(A).filter(k => A[k] && !(Array.isArray(A[k]) && !A[k].length))
		if (!keys.length) break
		// record the action vocabulary seen
		for (const k of keys) counts[k] = (counts[k] || 0) + 1
		// priority: deploy a reinforcement, then move a unit, then attack/finish
		let action = null, arg = null
		for (const pref of ["deploy_reinforcement", "select_reinforcement"]) {
			if (pref in A && A[pref] && A[pref].length) { action = pref; arg = A[pref][0]; break }
		}
		if (!action && "unit" in A && A.unit.length) {
			action = "unit"; arg = A.unit[0]
		}
		if (!action && "move" in A && A.move.length) {
			// pick a move that actually changes hex if possible
			const cur = g.units.find(u => u.id === g.selectedUnit)
			const opts = A.move.filter(x => !cur || x.split(":")[0] !== cur.hex)
			arg = (opts.length ? opts[0] : A.move[0])
			action = "move"
		}
		if (!action) {
			for (const k of ["finish", "done", "end_reinforcement", "end_phase", "attack", "skip", "cancel"]) {
				if (k in A && A[k] !== 0) { action = k; arg = Array.isArray(A[k]) ? A[k][0] : (A[k] === 1 ? undefined : A[k]); break }
			}
		}
		if (!action) { action = keys[0]; arg = Array.isArray(A[action]) ? A[action][0] : undefined }
		try {
			act(g, player, action, arg)
		} catch (e) {
			console.log("  action threw: " + action + "(" + JSON.stringify(arg) + ") by " + player + ": " + e.message)
			break
		}
		check(g, "seed" + seed + " step" + steps + " turn" + g.turn + " " + action)
	}
	const n = check(g, "seed" + seed + " FINAL")
	console.log("  seed=" + seed + "  steps=" + steps + "  end state=" + g.state + "  turn=" + g.turn +
		"  units=" + g.units.length + "  pending=" + (g.reinforcementsPending || []).length + "  problems=" + n)
	return { steps, counts, problems: n, g }
}

console.log("\n=== driving games ===")
let total = 0
for (const seed of ["d1", "d2", "d3"]) {
	const r = drive(seed, 900)
	total += r.problems
}
console.log("\ntotal problems: " + total)
