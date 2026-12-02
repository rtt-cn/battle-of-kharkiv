const rules = require("./rules.js")
const g = rules.setup("vh1", "Standard", undefined)
const v = rules.view(g, "Allied")
const pr = v.pending_reinforcements || {}
console.log("  pending_reinforcements keys: " + JSON.stringify(Object.keys(pr)))
console.log("  allied[0] keys: " + JSON.stringify(Object.keys((pr.allied || [])[0] || {})))
console.log("  allied[0].validHexes = " + JSON.stringify((pr.allied || [])[0] && (pr.allied || [])[0].validHexes))
console.log("  view.selectedReinforcementId = " + JSON.stringify(v.selectedReinforcementId))
console.log("  deploy_reinforcement count = " + ((v.actions || {}).deploy_reinforcement || []).length)
