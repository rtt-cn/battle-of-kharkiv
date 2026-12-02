"use strict"
// _kh-ref.js — is view.units the SAME array object as game.units (by reference)?
// If so, any client-side memo/diff on the array identity is defeated.
const rules = require("./rules.js")
const g = rules.setup("ref1", "Standard", undefined)
const v1 = rules.view(g, "Allied")
console.log("view.units === game.units ? " + (v1.units === g.units))
console.log("view.units is same ref as game.units: " + (v1.units === g.units))
// simulate what happens over the wire: the server JSON.stringify's the view
const wire1 = JSON.parse(JSON.stringify(v1))
console.log("after JSON round trip, units len=" + wire1.units.length)
// now move something and re-view
const v2 = rules.view(g, "Allied")
console.log("second view: units === first units (server side)? " + (v2.units === v1.units))
const wire2 = JSON.parse(JSON.stringify(v2))
console.log("wire1.units === wire2.units ? " + (wire1.units === wire2.units))
console.log("\n--- unitStates vs units consistency ---")
for (const u of v1.units.slice(0, 8)) {
	const st = v1.unitStates[u.id]
	console.log("  " + u.id + " hex=" + u.hex + "  hexUnits=" + JSON.stringify(st && st.hexUnits) + "  canMove=" + (st && st.canMove))
}
