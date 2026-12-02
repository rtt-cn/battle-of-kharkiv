"use strict"
const rules = require("./rules.js")
const g = rules.setup("repro2", "Standard", undefined)
console.log("start: state=" + g.state + " active=" + g.active + " victory=" + g.victory)
const v = rules.view(g, "Allied")
const A = v.actions || {}
console.log("actions: " + JSON.stringify(Object.keys(A)))
console.log("deploy_reinforcement[0..3]: " + JSON.stringify((A.deploy_reinforcement || []).slice(0, 4)))
rules.action(g, "Allied", "deploy_reinforcement", A.deploy_reinforcement[0])
console.log("after ONE deploy: state=" + g.state + " active=" + g.active + " result=" + g.result + " victory=" + JSON.stringify(g.victory))
console.log("log tail:")
for (const l of g.log.slice(-8)) console.log("   " + l)
