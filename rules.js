"use strict"

console.log("=== rules.js 已加载 (版本: 2026-03-10-v1-zoc-fix) ===");

const GERMAN = "German"
const ALLIED = "Allied"

var states = {}
var game = null
var view = null

let UNIT_TEMPLATES = {}

exports.scenarios = [ "Standard" ]

exports.roles = [ GERMAN, ALLIED ]

const CRT = {
	"1:2": ["AE","AE","AR","AR","DR1","DR2"],
	"1:1": ["EX","AR","AR","DR1","DR2","DR3"],
	"2:1": ["EX","AR","DR1","DR2","DR2","DR3"],
	"3:1": ["EX","DR1","DR2","DR3","DR3","DR4"],
	"4:1": ["DR1","DR2","DR3","DR4","DR4","DE"],
	"5:1": ["DR2","DR3","DR4","DE","DE","DE"],
	"6:1": ["DR3","DR4","DE","DE","DE","DE"]
}

const TERRAIN_COST = {
	"desert": 1,
	"flat": 1,
	"mountain": 2,
	"road": 1,
	"town": 1,
	"city": 1,
	"sea": Infinity,
	"forest": 2,
	"swamp": 3,
	"city": 1,
	"railway": 1
}

let hexToTileMap = null
let qrToTileMap = null

function build_tile_maps() {
	hexToTileMap = new Map()
	qrToTileMap = new Map()
	for (let tile of game.mapTiles) {
		const coord = tile.displayCoord || tile.coordID
		hexToTileMap.set(coord, tile)
		qrToTileMap.set(`${tile.q},${tile.r}`, tile)
	}
}

function get_tile_by_hex(hex) {
	if (!hexToTileMap) build_tile_maps()
	return hexToTileMap.get(hex)
}

function get_tile_by_qr(q, r) {
	if (!qrToTileMap) build_tile_maps()
	return qrToTileMap.get(`${q},${r}`)
}

function get_terrain_cost_from_layers(layers) {
	let maxCost = 1
	for (let layer of layers) {
		let cost = TERRAIN_COST[layer]
		if (cost !== undefined && cost > maxCost) maxCost = cost
	}
	return maxCost
}

function hexToQr(hex) {
	const tile = get_tile_by_hex(hex)
	if (tile) {
		return `${tile.q},${tile.r}`
	}
	return null
}

function get_movement_cost(hex, fromHex = null) {
	// 特例：1617和1616之间的移动固定为3
	if (fromHex) {
		if ((hex === '1617' && fromHex === '1616') || (hex === '1616' && fromHex === '1617')) {
			return 3
		}
	}
	
	let cost = 1
	const tile = get_tile_by_hex(hex)
	if (tile) {
		const layers = tile.layers || (tile.data && tile.data.layers)
		if (layers) {
			cost = get_terrain_cost_from_layers(layers)
		}
	}
	
	// 检查是否沿铁路/道路移动
	if (fromHex) {
		const fromTile = get_tile_by_hex(fromHex)
		const fromLayers = fromTile ? (fromTile.layers || (fromTile.data && fromTile.data.layers)) : []
		const toLayers = tile ? (tile.layers || (tile.data && tile.data.layers)) : []
		
		const fromHasRailwayOrRoad = fromLayers && (fromLayers.includes('railway') || fromLayers.includes('road'))
		const toHasRailwayOrRoad = toLayers && (toLayers.includes('railway') || toLayers.includes('road'))
		
		// 如果起点和终点都有铁路/道路，则沿铁路/道路移动，无视地形和河流，成本为1
		if (fromHasRailwayOrRoad && toHasRailwayOrRoad) {
			return 1
		}
		
		// 检查河流（非铁路/道路移动时）
		if (game.edges) {
			const fromQr = hexToQr(fromHex)
			const toQr = hexToQr(hex)
			if (fromQr && toQr) {
				for (let [edge, type] of game.edges) {
					const [hex1, hex2] = edge.split('|')
					if ((hex1 === fromQr && hex2 === toQr) || (hex1 === toQr && hex2 === fromQr)) {
						if (type.includes('small-river')) {
							cost += 1
						} else if (type.includes('big-river')) {
							cost += 2
						}
					}
				}
			}
		}
	}
	
	return cost
}

const TERRAIN_DEFENSE_BONUS = {
	"flat": 1,
	"mountain": 2,
	"town": 2,
	"city": 2,
	"forest": 2,
	"swamp": 2
}

function gen_action(action, argument) {
	if (!(action in view.actions))
		view.actions[action] = []
	view.actions[action].push(argument)
}

exports.action = function (state, player, action, arg) {
	console.log(`[RULES_ACTION] action=${action}, arg=${arg}, player=${player}, state=${game?.state}`);
	game = state
	let S = states[game.state]
	if (action in S) {
		S[action](arg, player)
	} else if (action === "end_phase") {
		if (states[game.state].done)
			states[game.state].done()
	}
	else if (action === "undo" && game.undo && game.undo.length > 0) {
		if (is_advance_or_retreat_state()) {
			// 挺进和撤退状态可以直接撤销，不需要对手同意
			game.undo_request = null
			pop_undo()
		} else if (game.undo_request) {
			return
		} else if (is_combat_phase()) {
			request_undo(player)
		} else {
			pop_undo()
		}
	}
	else if (action === "accept_undo" && game.undo_request) {
		if (!is_player(player))
			throw new Error("观战者不能表决撤销")
		if (game.undo_request.player === player)
			throw new Error("不能替自己表决")
		accept_undo_request()
	}
	else if (action === "reject_undo" && game.undo_request) {
		if (!is_player(player))
			throw new Error("观战者不能表决撤销")
		if (game.undo_request.player === player)
			throw new Error("不能替自己表决")
		reject_undo_request()
	}
	else if (action === "alert_opponent") {
		console.log(`[ALERT_ACTION] 收到 alert_opponent 动作，玩家: ${player}, 坐标: ${arg}`);
		handle_alert_opponent(arg, player);
	}
	else
		throw new Error("Invalid action: " + action)
	return game
}

function is_combat_phase() {
	return game.phase === 'german_combat' || game.phase === 'allied_combat'
}

/*
 * 是不是这一局的两位参战者之一。
 *
 * 平台会把非参战者送进来的 player 传成 "Observer"（观战），复盘/调试模式下还可能
 * 是别的字符串。任何"只有对手才能做"的判断都必须先过这道闸，否则观战者会拿到
 * 只有对手才该有的按钮，并且真的能把它发出来。
 */
function is_player(player) {
	return player === GERMAN || player === ALLIED
}

function is_advance_or_retreat_state() {
	return game.state === 'advance' || 
	       game.state === 'advance_second' || 
	       game.state === 'defender_retreat' || 
	       game.state === 'attacker_retreat'
}

function request_undo(player) {
	game.undo_request = {
		player: player,
		timestamp: Date.now()
	}
	log(`${player === GERMAN ? "德军" : "盟军"}请求撤销`)
}

function accept_undo_request() {
	game.undo_request = null
	pop_undo()
	log("撤销请求已接受")
}

function reject_undo_request() {
	game.undo_request = null
	log("撤销请求已拒绝")
}

function handle_alert_opponent(coord, fromPlayer) {
	console.log(`[ALERT_SYSTEM] handle_alert_opponent 被调用: 坐标=${coord}, 发送方=${fromPlayer}`);
	console.log(`[ALERT_SYSTEM] 当前game.alert_history:`, game.alert_history);
	
	if (!game.alert_history) {
		game.alert_history = [];
		console.log(`[ALERT_SYSTEM] 已初始化alert_history`);
	}
	if (!game.alert_counter) {
		game.alert_counter = 0;
	}
	
	game.alert_counter = game.alert_counter + 1;
	const alert_entry = {
		id: game.alert_counter,
		coord: coord,
		from: fromPlayer,
		timestamp: Date.now()
	};
	game.alert_history.push(alert_entry);
	
	game.log.push(`ALERT:${alert_entry.timestamp}:${fromPlayer}:${coord}`);
	
	console.log(`[ALERT_SYSTEM] 提醒已添加: ID=${alert_entry.id}, 历史长度=${game.alert_history.length}`);
	console.log(`[ALERT_SYSTEM] 完整的alert_history:`, JSON.stringify(game.alert_history));
	console.log(`[ALERT_SYSTEM] game.log最后3条:`, game.log.slice(-3));
}

function get_unit_states() {
	const states = {}
	
	for (let unit of game.units) {
		const stackCount = get_hex_unit_count(unit.hex)
		const state = {
			canMove: false,
			canAttack: false,
			moved: unit.moved || false,
			attacked: unit.attacked || false,
			disorganized: unit.disorganized || false,
			movementRemaining: unit.movementRemaining || 0,
			stackCount: stackCount,
			stackLimit: get_stack_limit(unit.side),
			hexUnits: game.units.filter(u => u.hex === unit.hex).map(u => u.id)
		}
		
		if (game.phase === 'german_move' && unit.side === GERMAN) {
			state.canMove = !unit.disorganized && !unit.moved && unit.movementRemaining > 0
		} else if (game.phase === 'allied_move' && unit.side === ALLIED) {
			state.canMove = !unit.disorganized && !unit.moved && unit.movementRemaining > 0
		} else if (game.phase === 'german_combat' && unit.side === GERMAN) {
			const neighbors = get_hex_neighbors(unit.hex)
			for (let hex of neighbors) {
				if (has_enemy_in_hex(hex, unit)) {
					state.canAttack = !unit.disorganized && !unit.attacked
					break
				}
			}
		} else if (game.phase === 'allied_combat' && unit.side === ALLIED) {
			const neighbors = get_hex_neighbors(unit.hex)
			for (let hex of neighbors) {
				if (has_enemy_in_hex(hex, unit)) {
					state.canAttack = !unit.disorganized && !unit.attacked
					break
				}
			}
		}
		
		states[unit.id] = state
	}
	
	return states
}

exports.view = function (state, player) {
	game = state

	view = {
		log: game.log,
		prompt: null,
		active: game.active,
		german_score: game.german_score,
		allied_score: game.allied_score,
		turn: game.turn,
		turn_date: TURN_DATES[game.turn - 1] || `第 ${game.turn} 回合`,
		phase: game.phase,
		units: game.units,
		unitStates: get_unit_states(),
		attackTarget: game.attackTarget || null,
		attackers: game.attackers || [],
		combatRatio: game.combatRatio || null,
		combatRoll: game.combatRoll || null,
		combatResult: game.combatResult || null,
		info: [],
		victory_track: game.victory_track || { german: 0, allied: 0 },
		score_history: game.score_history || { german: [], allied: [] },
		reinforcements_track: game.reinforcements_track || { german: [], allied: [] },
		eliminated_units: game.eliminated_units || { german: [], allied: [] },
		reinforcements_schedule: get_reinforcements_schedule(),
		pending_reinforcements: {
			german: get_pending_reinforcements(GERMAN),
			allied: get_pending_reinforcements(ALLIED)
		},
		cityHexes: game.cityHexes || [],
		cityControl: game.cityControl || {},
		alliedOccupiedCities: game.alliedOccupiedCities || [],
		railwayOccupied: game.railwayOccupied || [],
		railwayHexes: {
			orange: RAILWAY_ORANGE_HEXES,
			yellow: RAILWAY_YELLOW_HEXES
		},
		alert_history: game.alert_history || []
	}
	
	if (game.combatRatio && game.combatRoll && game.combatResult) {
		view.info.push(`火力比: ${game.combatRatio}`)
		view.info.push(`骰子: ${game.combatRoll}`)
		view.info.push(`结果: ${game.combatResult}`)
	}

	// 初始化view.actions，确保不会有残留数据
	view.actions = {}

	if (game.state === "game_over") {
		view.prompt = game.victory
	} else if (player !== game.active) {
		let inactive = states[game.state].inactive || game.state
		view.prompt = `等待${game.active === "German" ? "德军" : "苏军"} ${inactive}.`
		if (is_player(player) && game.undo_request && game.undo_request.player === player) {
			view.undo_request_pending = true
		}
		// 只有对局双方能表决撤销：观战者（Observer）与任何非对局角色一律不给按钮。
		// 否则第三方观战可以替对手点"同意撤销"，等于绕开对手的决定。
		if (is_player(player) && game.undo_request && game.undo_request.player !== player && !is_advance_or_retreat_state()) {
			view.actions.accept_undo = 1
			view.actions.reject_undo = 1
			view.undo_request_from = game.undo_request.player
		}
	} else {
		if (!states[game.state]) {
			console.error('[ERROR] states[game.state] is undefined, game.state:', game.state, 'game.phase:', game.phase)
			view.prompt = `Error: unknown state ${game.state}`
			return view
		}
		if (game.undo_request && game.undo_request.player === player && !is_advance_or_retreat_state()) {
			view.undo_request_pending = true
			view.prompt = "等待对手响应撤销请求..."
		} else {
			states[game.state].prompt()
			if (game.undo && game.undo.length > 0)
				view.actions.undo = 1
			else
				view.actions.undo = 0
			
			if (is_player(player) && game.undo_request && game.undo_request.player !== player && !is_advance_or_retreat_state()) {
				view.actions.accept_undo = 1
				view.actions.reject_undo = 1
				view.undo_request_from = game.undo_request.player
			}
			
			if (view.actions && view.actions.cancel) {
				delete view.actions.cancel
			}
			
			if (game.phase === 'german_move' || game.phase === 'german_combat' || game.phase === 'allied_move' || game.phase === 'allied_combat') {
				view.actions.end_phase = 1
			}
		}
	}

	return view
}

function log(msg) {
	game.log.push(msg)
}

function push_undo() {
	if (!game.undo)
		game.undo = []
	game.undo_request = null
	const save = {
		state: game.state,
		phase: game.phase,
		active: game.active,
		turn: game.turn,
		german_score: game.german_score,
		allied_score: game.allied_score,
		units: JSON.parse(JSON.stringify(game.units)),
		attackTarget: game.attackTarget || null,
		attackers: game.attackers ? [...game.attackers] : [],
		advanceTarget: game.advanceTarget || null,
		advanceAttackers: game.advanceAttackers ? [...game.advanceAttackers] : [],
		retreatingUnit: game.retreatingUnit || null,
		retreatStartHex: game.retreatStartHex || null,
		retreatRemaining: game.retreatRemaining || 0,
		isExtraRetreat: game.isExtraRetreat || false,
		retreatingDefenders: game.retreatingDefenders ? [...game.retreatingDefenders] : null,
		defenderRetreatCount: game.defenderRetreatCount || 0,
		retreatingAttackers: game.retreatingAttackers ? [...game.retreatingAttackers] : null,
		currentRetreatingAttacker: game.currentRetreatingAttacker || 0,
		// 进攻方撤退的逐单位进度必须一起入栈；否则撤销后 retained 的是撤退后的
		// 起点/剩余步数，重新进入 attacker_retreat 时会判定无路可退而直接消灭。
		attackerRetreatStartHexes: game.attackerRetreatStartHexes ? JSON.parse(JSON.stringify(game.attackerRetreatStartHexes)) : null,
		attackerRetreatRemaining: game.attackerRetreatRemaining ? JSON.parse(JSON.stringify(game.attackerRetreatRemaining)) : null,
		attackerIsExtraRetreat: game.attackerIsExtraRetreat ? JSON.parse(JSON.stringify(game.attackerIsExtraRetreat)) : null,
		killRecord: game.killRecord ? JSON.parse(JSON.stringify(game.killRecord)) : null,
		pendingAdvanceUnit: game.pendingAdvanceUnit || null,
		reinforcementsPending: game.reinforcementsPending ? JSON.parse(JSON.stringify(game.reinforcementsPending)) : [],
		reinforcements_track: game.reinforcements_track ? JSON.parse(JSON.stringify(game.reinforcements_track)) : null,
		cityHexes: game.cityHexes ? JSON.parse(JSON.stringify(game.cityHexes)) : [],
		cityControl: game.cityControl ? JSON.parse(JSON.stringify(game.cityControl)) : {},
		alliedOccupiedCities: game.alliedOccupiedCities ? JSON.parse(JSON.stringify(game.alliedOccupiedCities)) : [],
		railwayOccupied: game.railwayOccupied ? JSON.parse(JSON.stringify(game.railwayOccupied)) : [],
		currentTurnRailwayOccupied: game.currentTurnRailwayOccupied ? JSON.parse(JSON.stringify(game.currentTurnRailwayOccupied)) : [],
		victory_track: game.victory_track ? JSON.parse(JSON.stringify(game.victory_track)) : { german: 0, allied: 0 },
		score_history: game.score_history ? JSON.parse(JSON.stringify(game.score_history)) : { german: [], allied: [] },
		eliminated_units: game.eliminated_units ? JSON.parse(JSON.stringify(game.eliminated_units)) : { german: [], allied: [] },
		log: game.log.slice(-20)
	}
	game.undo.push(save)
	if (game.undo.length > 20) {
		game.undo.shift()
	}
}

function pop_undo() {
	const save = game.undo && game.undo.length > 0 ? game.undo.pop() : null
	if (!save) return
	game.state = save.state
	game.phase = save.phase
	game.active = save.active
	game.turn = save.turn
	game.german_score = save.german_score
	game.allied_score = save.allied_score
	game.units = save.units
	game.attackTarget = save.attackTarget
	game.attackers = save.attackers
	game.advanceTarget = save.advanceTarget
	game.advanceAttackers = save.advanceAttackers
	game.retreatingUnit = save.retreatingUnit
	game.retreatStartHex = save.retreatStartHex
	game.retreatRemaining = save.retreatRemaining
	game.isExtraRetreat = save.isExtraRetreat
	game.retreatingDefenders = save.retreatingDefenders
	game.defenderRetreatCount = save.defenderRetreatCount
	game.retreatingAttackers = save.retreatingAttackers
	game.currentRetreatingAttacker = save.currentRetreatingAttacker
	// 旧版本快照没有这三个字段。不能直接置空：attacker_retreat 会用 hex_distance(..,
	// undefined)=Infinity 判定所有方向都不可退，从而把单位全部消灭。
	// 这里按快照里的战斗格和单位位置重建：起点=战斗格，剩余 1 格；已离开战斗格的
	// 单位视为正在执行“友军满格额外撤退”的第 2 格。
	if (save.attackerRetreatStartHexes !== undefined) {
		game.attackerRetreatStartHexes = save.attackerRetreatStartHexes
		game.attackerRetreatRemaining = save.attackerRetreatRemaining
		game.attackerIsExtraRetreat = save.attackerIsExtraRetreat
	} else if (save.retreatingAttackers && save.retreatingAttackers.length > 0) {
		const startHexes = {}
		const remainings = {}
		const extras = {}
		for (const id of save.retreatingAttackers) {
			const u = (save.units || []).find(x => x.id === id)
			const start = u ? u.hex : save.attackTarget
			if (!start) continue
			startHexes[id] = start
			remainings[id] = 1
			extras[id] = false
		}
		game.attackerRetreatStartHexes = startHexes
		game.attackerRetreatRemaining = remainings
		game.attackerIsExtraRetreat = extras
	} else {
		game.attackerRetreatStartHexes = null
		game.attackerRetreatRemaining = null
		game.attackerIsExtraRetreat = null
	}
	game.killRecord = save.killRecord !== undefined ? save.killRecord : (game.killRecord || [])
	game.pendingAdvanceUnit = save.pendingAdvanceUnit
	game.reinforcementsPending = save.reinforcementsPending || []
	game.reinforcements_track = save.reinforcements_track || null
	game.cityHexes = save.cityHexes || []
	game.cityControl = save.cityControl || {}
	game.alliedOccupiedCities = save.alliedOccupiedCities || []
	game.railwayOccupied = save.railwayOccupied || []
	game.currentTurnRailwayOccupied = save.currentTurnRailwayOccupied || []
	game.victory_track = save.victory_track || { german: 0, allied: 0 }
	game.score_history = save.score_history || { german: [], allied: [] }
	game.eliminated_units = save.eliminated_units || { german: [], allied: [] }
	game.log = save.log
}

function clear_undo() {
	game.undo = []
}

function goto_game_over(result, victory) {
	clear_undo()
	game.state = "game_over"
	game.active = "None"
	game.result = result
	game.victory = victory
	log("")
	log(game.victory)
	return false
}

function find_unit(id) {
	return game.units.find(u => u.id === id)
}

function find_unit_in_hex(hex) {
	return game.units.find(u => u.hex === hex)
}

function find_all_units_in_hex(hex) {
	return game.units.filter(u => u.hex === hex)
}

function has_enemy_in_hex(hex, unit) {
	const units = find_all_units_in_hex(hex)
	for (let u of units) {
		if (u.side !== unit.side) {
			return true
		}
	}
	return false
}

function has_friendly_in_hex(hex, unit) {
	const units = find_all_units_in_hex(hex)
	for (let u of units) {
		if (u.side === unit.side) {
			return true
		}
	}
	return false
}

function has_other_friendly_in_hex(hex, unit) {
	const units = find_all_units_in_hex(hex)
	for (let u of units) {
		if (u.side === unit.side && u.id !== unit.id) {
			return true
		}
	}
	return false
}

function has_any_unit_in_hex(hex) {
	return find_all_units_in_hex(hex).length > 0
}

function get_controlling_side_in_hex(hex) {
	const units = find_all_units_in_hex(hex)
	if (units.length === 0) return null
	// 如果有多个单位，返回第一个单位的所属方
	// 在正常情况下，一个格子里不应该同时有双方的单位
	return units[0].side
}

function get_unit_type(unit) {
	if (!unit) return null
	if (unit.type) return unit.type
	
	if (!unit.color) return "infantry"
	
	if (unit.side === GERMAN) {
		return unit.color === "black" ? "tank" : "infantry"
	} else if (unit.side === ALLIED) {
		return unit.color === "red" ? "tank" : "infantry"
	}
	
	return "infantry"
}

function get_full_unit_name(unit) {
	if (!unit) return ""
	
	return unit.name || unit.id || ""
}

function is_tank(unit) {
	return get_unit_type(unit) === "tank"
}

function is_infantry(unit) {
	return get_unit_type(unit) === "infantry"
}

function get_stack_limit(side) {
	return side === GERMAN ? 3 : 2
}

function get_hex_unit_count(hex) {
	return game.units.filter(u => u.hex === hex).length
}

function can_stack(hex, unit) {
	const count = get_hex_unit_count(hex)
	const limit = get_stack_limit(unit.side)
	return count < limit
}

function check_overstacking() {
	const overstackedHexes = []
	const hexCounts = {}
	
	// 统计每个格子的单位数量
	for (let unit of game.units) {
		const hex = unit.hex
		hexCounts[hex] = (hexCounts[hex] || 0) + 1
	}
	
	// 检查每个格子是否超堆叠
	for (let hex in hexCounts) {
		const count = hexCounts[hex]
		// 找到这个格子里的一个单位来确定阵营
		const unitInHex = game.units.find(u => u.hex === hex)
		if (unitInHex) {
			const limit = get_stack_limit(unitInHex.side)
			if (count > limit) {
				overstackedHexes.push({ hex, count, limit, side: unitInHex.side })
			}
		}
	}
	
	return overstackedHexes
}

function hex_to_qr(hex) {
	const tile = get_tile_by_hex(hex)
	if (tile) {
		return { q: tile.q, r: tile.r }
	}
	return null
}

function qr_to_hex(q, r) {
	const tile = get_tile_by_qr(q, r)
	if (tile) {
		return tile.displayCoord || tile.coordID
	}
	return null
}

function get_hex_neighbors(hex) {
	const qr = hex_to_qr(hex)
	if (!qr) return []
	
	const { q, r } = qr
	
	const directions = [
		[1, 0], [1, -1], [0, -1],
		[-1, 0], [-1, 1], [0, 1]
	]
	
	const result = []
	for (let [dq, dr] of directions) {
		const nq = q + dq
		const nr = r + dr
		const neighborHex = qr_to_hex(nq, nr)
		if (neighborHex) {
			result.push(neighborHex)
		}
	}
	
	return result
}

function is_ezoc(hex, unit) {
	const neighbors = get_hex_neighbors(hex)
	for (let n of neighbors) {
		const enemies = find_all_units_in_hex(n)
		for (let enemy of enemies) {
			if (enemy.side !== unit.side && !enemy.disorganized) {
				return true
			}
		}
	}
	return false
}

function hex_distance(hex1, hex2) {
	const qr1 = hex_to_qr(hex1)
	const qr2 = hex_to_qr(hex2)
	if (!qr1 || !qr2) return Infinity
	
	const q1 = qr1.q, r1 = qr1.r
	const q2 = qr2.q, r2 = qr2.r
	
	return (Math.abs(q1 - q2) + Math.abs(q1 + r1 - q2 - r2) + Math.abs(r1 - r2)) / 2
}

function getCombatState() {
	return game.active === ALLIED ? "allied_combat" : "german_combat"
}

function can_complete_retreat(fromHex, startHex, unit, remainingSteps, isExtraRetreat, visited = new Set()) {
	if (remainingSteps <= 0) return true
	
	const key = `${fromHex}-${remainingSteps}-${isExtraRetreat}`
	if (visited.has(key)) return false
	visited.add(key)
	
	const neighbors = get_hex_neighbors(fromHex)
	const startDist = hex_distance(fromHex, startHex)
	
	for (let hex of neighbors) {
		const newDist = hex_distance(hex, startHex)
		if (newDist <= startDist) continue
		
		const tile = get_tile_by_hex(hex)
		if (!tile) continue
		
		const terrain = get_terrain(hex)
		if (terrain === "sea") continue
		
		if (has_enemy_in_hex(hex, unit)) continue
		
		if (is_ezoc(hex, unit)) continue
		
		const isFriendlyPosition = has_friendly_in_hex(hex, unit)
		
		let nextRemainingSteps, nextIsExtraRetreat
		
		if (isFriendlyPosition) {
			if (can_stack(hex, unit)) {
				nextRemainingSteps = remainingSteps - 1
				nextIsExtraRetreat = isExtraRetreat
			} else if (remainingSteps === 1) {
				nextRemainingSteps = 1
				nextIsExtraRetreat = true
			} else {
				nextRemainingSteps = remainingSteps - 1
				nextIsExtraRetreat = isExtraRetreat
			}
		} else {
			nextRemainingSteps = remainingSteps - 1
			nextIsExtraRetreat = isExtraRetreat
		}
		
		if (can_complete_retreat(hex, startHex, unit, nextRemainingSteps, nextIsExtraRetreat, visited)) {
			return true
		}
	}
	
	return false
}

function get_valid_retreat_hexes_with_path(fromHex, startHex, unit, remainingSteps, isExtraRetreat) {
	const neighbors = get_hex_neighbors(fromHex)
	const emptyHexes = []
	const stackableHexes = []
	const extraRetreatHexes = []
	const startDist = hex_distance(fromHex, startHex)
	
	for (let hex of neighbors) {
		const newDist = hex_distance(hex, startHex)
		if (newDist <= startDist) continue
		
		const tile = get_tile_by_hex(hex)
		if (!tile) continue
		
		const terrain = get_terrain(hex)
		if (terrain === "sea") continue
		
		if (has_enemy_in_hex(hex, unit)) continue
		
		if (is_ezoc(hex, unit)) continue
		
		const isFriendlyPosition = has_friendly_in_hex(hex, unit)
		
		let nextRemainingSteps, nextIsExtraRetreat
		
		if (isFriendlyPosition) {
			if (can_stack(hex, unit)) {
				nextRemainingSteps = remainingSteps - 1
				nextIsExtraRetreat = isExtraRetreat
			} else if (remainingSteps === 1) {
				nextRemainingSteps = 1
				nextIsExtraRetreat = true
			} else {
				nextRemainingSteps = remainingSteps - 1
				nextIsExtraRetreat = isExtraRetreat
			}
		} else {
			nextRemainingSteps = remainingSteps - 1
			nextIsExtraRetreat = isExtraRetreat
		}
		
		if (can_complete_retreat(hex, startHex, unit, nextRemainingSteps, nextIsExtraRetreat)) {
			if (!has_friendly_in_hex(hex, unit)) {
				emptyHexes.push(hex)
			} else if (can_stack(hex, unit)) {
				stackableHexes.push(hex)
			} else {
				extraRetreatHexes.push(hex)
			}
		}
	}
	
	const validHexes = [...emptyHexes, ...stackableHexes, ...extraRetreatHexes]
	return validHexes
}

function get_terrain(hex) {
	// 特例：1914和1814格子强制为平地地形，无视任何其他数据
	if (hex === '1914' || hex === '1814') {
		return "flat"
	}
	
	const tile = get_tile_by_hex(hex)
	if (!tile) {
		return "desert"
	}
	const layers = tile.layers || (tile.data && tile.data.layers)
	if (layers) {
		if (layers.includes("sea")) return "sea"
		if (layers.includes("mountain")) return "mountain"
		if (layers.includes("city")) return "city"
		if (layers.includes("town")) return "town"
		if (layers.includes("road")) return "road"
		if (layers.includes("forest")) return "forest"
		if (layers.includes("urban")) return "urban"
		if (layers.includes("water")) return "water"
		if (layers.includes("swamp")) return "swamp"
	}
	return "desert"
}

function has_major_river_between(hex1, hex2) {
	if (!game.edges) return false
	const qr1 = hexToQr(hex1)
	const qr2 = hexToQr(hex2)
	if (!qr1 || !qr2) return false
	for (let [edge, type] of game.edges) {
		const [e1, e2] = edge.split('|')
		if ((e1 === qr1 && e2 === qr2) || (e1 === qr2 && e2 === qr1)) {
			if (type.includes('big-river')) return true
		}
	}
	return false
}

function get_defense_bonus(hex, defender) {
	const terrain = get_terrain(hex)
	let bonus = TERRAIN_DEFENSE_BONUS[terrain] || 1
	
	// 检查是否所有攻击单位都跨大河（但不与地形防御叠加）
	if (bonus === 1 && game.attackers && game.attackers.length > 0) {
		let allCrossRiver = true
		for (let id of game.attackers) {
			const unit = find_unit(id)
			if (!unit || !has_major_river_between(unit.hex, hex)) {
				allCrossRiver = false
				break
			}
		}
		if (allCrossRiver) {
			bonus = 2
		}
	}
	
	return bonus
}

const SCORING = {
	KILL_INFANTRY: 1,
	KILL_TANK: 1,
	CITY_CONTROL: 2,
	RAILWAY_CUT: 3
}

const SCORE_SOURCE = {
	KILL_INFANTRY: 'kill_infantry',
	KILL_TANK: 'kill_tank',
	CITY_CONTROL: 'city_control',
	CITY_BREAKTHROUGH: 'city_breakthrough',
	CITY_CAPTURE: 'city_capture',
	CITY_RECAPTURE: 'city_recapture',
	RAILWAY_BREAKTHROUGH: 'railway_breakthrough'
}

const RAILWAY_ORANGE_HEXES = [
	'1636', '1637', '1730', '1731', '1732', '1733', '1734', '1735',
	'1830', '1929', '1928', '2026', '2027', '2028', '2120', '2121',
	'2122', '2123', '2124', '2125', '2019', '2020', '2118', '2218',
	'2317', '2417', '2516'
]

const RAILWAY_YELLOW_HEXES = [
	'2215', '2216', '2217', '2218', '2312', '2313', '2314', '2412', '2511'
]

function add_score(side, points, source = null, description = null, hex = null) {
	if (side === GERMAN) {
		game.german_score += points
		game.victory_track.german += points
		
		// 记录分数来源历史
		game.score_history.german.push({
			points: points,
			source: source,
			description: description,
			hex: hex,
			turn: game.turn,
			phase: game.phase,
			timestamp: Date.now()
		})
		
		log(`德军 +${points} 分 (总分: ${game.german_score})${description ? ' - ' + description : ''}`)
	} else if (side === ALLIED) {
		game.allied_score += points
		game.victory_track.allied += points
		
		// 记录分数来源历史
		game.score_history.allied.push({
			points: points,
			source: source,
			description: description,
			hex: hex,
			turn: game.turn,
			phase: game.phase,
			timestamp: Date.now()
		})
		
		log(`苏军 +${points} 分 (总分: ${game.allied_score})${description ? ' - ' + description : ''}`)
	}
}

function get_unit_display_name(unit) {
	if (!unit) return '单位'
	
	const sideName = unit.side === GERMAN ? '德军' : '苏军'
	const typeName = is_tank(unit) ? '坦克' : '步兵'
	const unitName = unit.name || ''
	
	return `${sideName}${typeName}${unitName ? ' ' + unitName : ''}`
}

function score_kill(unit) {
	const isGermanTank = unit.side === GERMAN && is_tank(unit)
	const isAlliedTank = unit.side === ALLIED && is_tank(unit)
	
	// 根据单位类型决定分数和来源
	const points = isAlliedTank ? SCORING.KILL_TANK : SCORING.KILL_INFANTRY
	const source = isAlliedTank ? SCORE_SOURCE.KILL_TANK : SCORE_SOURCE.KILL_INFANTRY
	const description = `消灭${get_unit_display_name(unit)}`
	const hex = unit.hex
	
	add_score(unit.side === GERMAN ? ALLIED : GERMAN, points, source, description, hex)
	
	if (isGermanTank) {
		add_score(ALLIED, 1, SCORE_SOURCE.KILL_TANK, `消灭德军坦克(额外奖励)`, hex)
	}
}

function record_kill(unit) {
	if (!game.killRecord) {
		game.killRecord = []
	}
	if (!game.eliminated_units) {
		game.eliminated_units = { german: [], allied: [] }
	}
	if (!game.eliminated_units.german) game.eliminated_units.german = []
	if (!game.eliminated_units.allied) game.eliminated_units.allied = []
	
	const fullName = get_full_unit_name(unit)
	game.killRecord.push({
		name: fullName,
		side: unit.side,
		type: get_unit_type(unit),
		hex: unit.hex,
		turn: game.turn,
		phase: game.phase
	})
	
	// 保存完整的单位信息用于显示
	const unitInfo = {
		name: unit.name,
		fullName: fullName,
		image: unit.image,
		side: unit.side
	}
	
	if (unit.side === GERMAN) {
		game.eliminated_units.german.push(unitInfo)
	} else {
		game.eliminated_units.allied.push(unitInfo)
	}
	log(`[记录] ${unit.name} 被消灭`)
}

function score_city_control() {
	for (let hex of game.cityHexes) {
		const tile = get_tile_by_hex(hex)
		if (!tile) continue
		
		const controllingSide = get_controlling_side_in_hex(hex)
		if (controllingSide !== null) {
			if (controllingSide === GERMAN) {
				add_score(GERMAN, SCORING.CITY_CONTROL, SCORE_SOURCE.CITY_CONTROL, `控制城市 ${hex}`, hex)
			} else {
				add_score(ALLIED, SCORING.CITY_CONTROL, SCORE_SOURCE.CITY_CONTROL, `控制城市 ${hex}`, hex)
			}
		}
	}
}

function record_railway_occupation(hex, unit) {
	// 只记录苏军单位的铁路突入
	if (!unit || unit.side !== ALLIED) {
		// 不记录非苏军单位的日志，减少日志输出
		return
	}
	
	// 检查是否是铁路格子
	const isOrangeRailway = RAILWAY_ORANGE_HEXES.includes(hex)
	const isYellowRailway = RAILWAY_YELLOW_HEXES.includes(hex)
	
	if (!isOrangeRailway && !isYellowRailway) {
		// 不记录非铁路格子的日志，减少日志输出
		return
	}
	
	const railwayType = isOrangeRailway ? '橙色铁路' : '黄色铁路'
	log(`铁路突入: 苏军单位 ${unit.name} 突入${railwayType}格子 ${hex}`)
	
	// 记录到永久铁路突入数组（用于显示图标）
	if (!game.railwayOccupied) game.railwayOccupied = []
	if (!game.railwayOccupied.includes(hex)) {
		game.railwayOccupied.push(hex)
		// log(`铁路突入图标: 记录 ${hex} 到永久铁路突入数组`) // 减少日志输出
	}
	
	// 记录到本回合铁路突入数组（用于得分计算）
	if (!game.currentTurnRailwayOccupied) game.currentTurnRailwayOccupied = []
	if (!game.currentTurnRailwayOccupied.includes(hex)) {
		game.currentTurnRailwayOccupied.push(hex)
		// log(`铁路突入得分: 记录 ${hex} 到本回合铁路突入数组`) // 减少日志输出
	}
}

function score_railway_cut() {
	// 确保数组已初始化
	if (!game.currentTurnRailwayOccupied) {
		game.currentTurnRailwayOccupied = []
	}
	
	// 调试信息：记录当前铁路突入状态（减少日志输出）
	// if (game.currentTurnRailwayOccupied.length > 0) {
	// 	log(`铁路突入检查: 本回合有 ${game.currentTurnRailwayOccupied.length} 个铁路格子被突入: ${game.currentTurnRailwayOccupied.join(', ')}`)
	// } else {
	// 	log(`铁路突入检查: 本回合没有铁路格子被突入`)
	// }
	
	// 检查橙色铁路是否被突入过
	let orangeCut = false
	let orangeCutHex = null
	for (let hex of RAILWAY_ORANGE_HEXES) {
		if (game.currentTurnRailwayOccupied.includes(hex)) {
			orangeCut = true
			orangeCutHex = hex
			break
		}
	}
	
	// 检查黄色铁路是否被突入过
	let yellowCut = false
	let yellowCutHex = null
	for (let hex of RAILWAY_YELLOW_HEXES) {
		if (game.currentTurnRailwayOccupied.includes(hex)) {
			yellowCut = true
			yellowCutHex = hex
			break
		}
	}
	
	// 调试信息：记录检查结果（减少日志输出）
	// log(`铁路突入检查结果: 橙色铁路突入=${orangeCut} (格子: ${orangeCutHex}), 黄色铁路突入=${yellowCut} (格子: ${yellowCutHex})`)
	
	// 得分规则：橙色铁路突入得2分，黄色铁路突入得1分，两者都突入最多得2分
	if (orangeCut) {
		add_score(ALLIED, 2, SCORE_SOURCE.RAILWAY_BREAKTHROUGH, `突入橙色铁路 (${orangeCutHex})`, orangeCutHex)
		// 日志由add_score函数记录
	} else if (yellowCut) {
		add_score(ALLIED, 1, SCORE_SOURCE.RAILWAY_BREAKTHROUGH, `突入黄色铁路 (${yellowCutHex})`, yellowCutHex)
		// 日志由add_score函数记录
	} else {
		// 本回合没有铁路被突入，不得分（不记录日志减少输出）
	}
	
	// 清理本回合的铁路突入状态（包括显示标记）
	game.currentTurnRailwayOccupied = []
	// 清理铁路突入显示标记（回合结束时消失）
	if (game.railwayOccupied) {
		game.railwayOccupied = []
	}
}

function check_city_control() {
	for (let hex of game.cityHexes) {
		const controllingSide = get_controlling_side_in_hex(hex)
		if (controllingSide !== null) {
			if (controllingSide === GERMAN) {
				if (game.cityControl[hex] !== 'german') {
					const wasAllied = game.cityControl[hex] === 'allied'
					game.cityControl[hex] = 'german'
					if (wasAllied) {
						add_score(GERMAN, 2, SCORE_SOURCE.CITY_RECAPTURE, `夺回城市 ${hex}`, hex)
						add_score(ALLIED, -2, SCORE_SOURCE.CITY_RECAPTURE, `失去城市 ${hex}`, hex)
						log(`德军夺回城市 ${hex}，获得2胜利点，苏军失去2胜利点`)
					}
				}
			} else if (controllingSide === ALLIED) {
				if (game.cityControl[hex] !== 'allied') {
					const wasGerman = game.cityControl[hex] === 'german'
					game.cityControl[hex] = 'allied'
					if (!game.alliedOccupiedCities.includes(hex)) {
						game.alliedOccupiedCities.push(hex)
						add_score(ALLIED, 1, SCORE_SOURCE.CITY_BREAKTHROUGH, `突入城市 ${hex}`, hex)
						log(`苏军突入城市 ${hex}，获得1胜利点`)
					}
					if (wasGerman) {
						add_score(ALLIED, 2, SCORE_SOURCE.CITY_CAPTURE, `占领城市 ${hex}`, hex)
						add_score(GERMAN, -2, SCORE_SOURCE.CITY_CAPTURE, `失去城市 ${hex}`, hex)
						log(`苏军占领城市 ${hex}，获得2胜利点，德军失去2胜利点`)
					}
				}
			}
		}
	}
}

function update_city_control_for_hex(hex) {
	// 防御性检查
	if (!game.cityHexes) game.cityHexes = []
	if (!game.cityControl) game.cityControl = {}
	if (!game.alliedOccupiedCities) game.alliedOccupiedCities = []
	
	// 只检查指定格子是否为城市
	if (!game.cityHexes.includes(hex)) return
	
	const controllingSide = get_controlling_side_in_hex(hex)
	if (controllingSide !== null) {
		if (controllingSide === GERMAN) {
			if (game.cityControl[hex] !== 'german') {
				const wasAllied = game.cityControl[hex] === 'allied'
				game.cityControl[hex] = 'german'
				if (wasAllied) {
					add_score(GERMAN, 2, SCORE_SOURCE.CITY_RECAPTURE, `夺回城市 ${hex}`, hex)
					add_score(ALLIED, -2, SCORE_SOURCE.CITY_RECAPTURE, `失去城市 ${hex}`, hex)
					log(`德军夺回城市 ${hex}，获得2胜利点，苏军失去2胜利点`)
				}
			}
		} else if (controllingSide === ALLIED) {
			if (game.cityControl[hex] !== 'allied') {
				const wasGerman = game.cityControl[hex] === 'german'
				game.cityControl[hex] = 'allied'
				if (!game.alliedOccupiedCities.includes(hex)) {
					game.alliedOccupiedCities.push(hex)
					add_score(ALLIED, 1, SCORE_SOURCE.CITY_BREAKTHROUGH, `突入城市 ${hex}`, hex)
					log(`苏军突入城市 ${hex}，获得1胜利点`)
				}
				if (wasGerman) {
					add_score(ALLIED, 2, SCORE_SOURCE.CITY_CAPTURE, `占领城市 ${hex}`, hex)
					add_score(GERMAN, -2, SCORE_SOURCE.CITY_CAPTURE, `失去城市 ${hex}`, hex)
					log(`苏军占领城市 ${hex}，获得2胜利点，德军失去2胜利点`)
				}
			}
		}
	}
}

function calculate_final_scores() {
	// 直接使用已计算的分数，不再重新计算城市得分
	let germanTotal = game.german_score
	let alliedTotal = game.allied_score
	
	log(`最终得分: 德军 ${germanTotal}, 苏军 ${alliedTotal}`)
	
	if (alliedTotal > germanTotal) {
		goto_game_over(ALLIED, `苏军胜利! ${alliedTotal} vs ${germanTotal}`)
	} else if (germanTotal > alliedTotal) {
		goto_game_over(GERMAN, `德军胜利! ${germanTotal} vs ${alliedTotal}`)
	} else {
		goto_game_over(null, `平局! ${germanTotal} vs ${alliedTotal}`)
	}
}

const REINFORCEMENTS = {
	1: {
		german: [],
		allied: [
			{ id: 'SU1GD-1', name: '1Gd', zone: '1Gd' },
			{ id: 'SU1GD-2', name: '1Gd', zone: '1Gd' },
			{ id: 'SU1GD-3', name: '1Gd', zone: '1Gd' },
			{ id: 'SU1GD-4', name: '1Gd', zone: '1Gd' },
			{ id: 'SU1GD-5', name: '1Gd', zone: '1Gd' },
			{ id: 'SU1GD-6', name: '1Gd', zone: '1Gd' },
			{ id: 'SUPpv-1', name: 'Ppv', zone: 'Ppv' },
			{ id: 'SUPpv-2', name: 'Ppv', zone: 'Ppv' },
			{ id: 'SUPpv-3', name: 'Ppv', zone: 'Ppv' },
			{ id: 'SUPpv-4', name: 'Ppv', zone: 'Ppv' },
			{ id: 'SUPpv-5', name: 'Ppv', zone: 'Ppv' },
			{ id: 'SUPpv-6', name: 'Ppv', zone: 'Ppv' },
			{ id: 'SU6-1', name: '6A', zone: '6A' },
			{ id: 'SU6-2', name: '6A', zone: '6A' },
			{ id: 'SU6-3', name: '6A', zone: '6A' },
			{ id: 'SU6-4', name: '6A', zone: '6A' },
			{ id: 'SU6-5', name: '6A', zone: '6A' },
			{ id: 'SU6-6', name: '6A', zone: '6A' }
		]
	},
	2: {
		german: [
			{ id: 'GE3', name: '3', zone: 'A' },
			{ id: 'GE106', name: '106', zone: 'A' },
			{ id: 'GE304', name: '304', zone: 'A' },
			{ id: 'GE336', name: '336', zone: 'A' },
			{ id: 'GE387', name: '387', zone: 'A' },
			{ id: 'GE6Pz-1', name: '6Pz', zone: 'A' },
			{ id: 'GE6Pz-2', name: '6Pz', zone: 'A' },
			{ id: 'GE7Pz-1', name: '7Pz', zone: 'A' },
			{ id: 'GE7Pz-2', name: '7Pz', zone: 'A' }
		],
		allied: [
			{ id: 'SU3T-1', name: '3TA', zone: '3TA' },
			{ id: 'SU3T-2', name: '3TA', zone: '3TA' },
			{ id: 'SU3T-3', name: '3TA', zone: '3TA' },
			{ id: 'SU3T-4', name: '3TA', zone: '3TA' },
			{ id: 'SU3T-5', name: '3TA', zone: '3TA' },
			{ id: 'SU3T-6', name: '3TA', zone: '3TA' }
		]
	},
	3: {
		german: [
			{ id: 'GEBer3-1', name: 'Ber3', zone: 'B' },
			{ id: 'GEBer3-2', name: 'Ber3', zone: 'B' },
			{ id: 'GEBer3-3', name: 'Ber3', zone: 'B' },
			{ id: 'GE17Pz-1', name: '17Pz', zone: 'B' },
			{ id: 'GE17Pz-2', name: '17Pz', zone: 'B' },
			{ id: 'GE17Pz-3', name: '17Pz', zone: 'B' },
			{ id: 'GE208', name: '208', zone: 'C' }
		],
		allied: [
			{ id: 'SU5T-1', name: '5TA', zone: '5TA' },
			{ id: 'SU5T-2', name: '5TA', zone: '5TA' },
			{ id: 'SU5T-3', name: '5TA', zone: '5TA' },
			{ id: 'SU3GD-1', name: '3GdA', zone: '3GdA' },
			{ id: 'SU3GD-2', name: '3GdA', zone: '3GdA' },
			{ id: 'SU3GD-3', name: '3GdA', zone: '3GdA' },
			{ id: 'SU3GD-4', name: '3GdA', zone: '3GdA' },
			{ id: 'SU3GD-5', name: '3GdA', zone: '3GdA' },
			{ id: 'SU3GD-6', name: '3GdA', zone: '3GdA' },
			{ id: 'SU40-1', name: '40A', zone: '40A' },
			{ id: 'SU40-2', name: '40A', zone: '40A' },
			{ id: 'SU40-3', name: '40A', zone: '40A' },
			{ id: 'SU40-4', name: '40A', zone: '40A' }
		]
	},
	4: {
		german: [
			{ id: 'GE11Pz-1', name: '11Pz', zone: 'B' },
			{ id: 'GE11Pz-2', name: '11Pz', zone: 'B' },
			{ id: 'GE11Pz-3', name: '11Pz', zone: 'B' },
			{ id: 'GEGD-1', name: 'GD', zone: 'D' },
			{ id: 'GEGD-2', name: 'GD', zone: 'D' },
			{ id: 'GEGD-3', name: 'GD', zone: 'D' },
			{ id: 'GE2SS-1', name: '2SS', zone: 'D' },
			{ id: 'GE2SS-2', name: '2SS', zone: 'D' },
			{ id: 'GE2SS-3', name: '2SS', zone: 'D' }
		],
		allied: []
	},
	5: {
		german: [
			{ id: 'GE15', name: '15', zone: 'C' },
			{ id: 'GE333', name: '333', zone: 'C' },
			{ id: 'GE1SS-1', name: '1SS', zone: 'D' },
			{ id: 'GE1SS-2', name: '1SS', zone: 'D' },
			{ id: 'GE1SS-3', name: '1SS', zone: 'D' }
		],
		allied: []
	},
	6: {
		german: [
			{ id: 'GE320', name: '320', zone: 'D' },
			{ id: 'GE5SS-1', name: '5SS', zone: 'B' },
			{ id: 'GE5SS-2', name: '5SS', zone: 'B' },
			{ id: 'GE5SS-3', name: '5SS', zone: 'B' }
		],
		allied: []
	},
	7: {
		german: [
			{ id: 'GE3SS-1', name: '3SS', zone: 'C' },
			{ id: 'GE3SS-2', name: '3SS', zone: 'C' },
			{ id: 'GE3SS-3', name: '3SS', zone: 'C' }
		],
		allied: []
	},
	8: {
		german: [],
		allied: []
	}
}
const ENTRY_ZONES = {
	german: {
		"A": ['2507', '2508', '2509', '2510'],
		"B": ['2511', '2512', '2513', '2514', '2515', '2516', '2517'],
		"C": ['1637', '1737'],
		"D": ['0637', '0737', '0837']
	},
	allied: {
		"1Gd": ['1301', '1401', '1501', '1601'],
		"Ppv": ['0801', '0901', '1001', '1101'],
		"6A": ['0401', '0501', '0601', '0701'],
		"3TA": ['0307', '0308', '0309', '0210'],
		"5TA": ['2401', '2501', '2502'],
		"3GdA": ['1801', '1901', '2001', '2101'],
		"40A": ['0117', '0118', '0119']
	}
}

function get_entry_zone(side) {
	return side === GERMAN ? ENTRY_ZONES.german : ENTRY_ZONES.allied
}

function get_all_entry_hexes(side) {
	const zone = get_entry_zone(side)
	let allHexes = []
	for (let key in zone) {
		allHexes = allHexes.concat(zone[key])
	}
	return allHexes
}

function get_entry_zone_names(side) {
	const zone = get_entry_zone(side)
	return Object.keys(zone)
}

function get_entry_zone_by_name(side, name) {
	const zone = get_entry_zone(side)
	return zone[name] || []
}

function get_valid_entry_hexes(side, unit) {
	let entryHexes = []
	
	if (unit.zone) {
		const zoneMap = get_entry_zone(side)
		entryHexes = zoneMap[unit.zone] || []
	} else if (unit.entryZone) {
		const zoneMap = get_entry_zone(side)
		entryHexes = zoneMap[unit.entryZone] || []
	} else {
		entryHexes = get_all_entry_hexes(side)
	}
	
	const validHexes = []
	
	for (let hex of entryHexes) {
		if (!can_place_reinforcement(hex, unit)) continue
		validHexes.push(hex)
	}
	
	return validHexes
}

function is夹击(hex, unit) {
	const neighbors = get_hex_neighbors(hex)
	let enemyCount = 0
	
	for (let n of neighbors) {
		const enemies = find_all_units_in_hex(n)
		for (let enemy of enemies) {
			if (enemy.side !== unit.side && !enemy.disorganized) {
				enemyCount++
			}
		}
	}
	
	return enemyCount >= 2
}

function can_place_reinforcement(hex, unit) {
	if (has_enemy_in_hex(hex, unit)) return false
	if (has_friendly_in_hex(hex, unit) && !can_stack(hex, unit)) return false
	
	const terrain = get_terrain(hex)
	if (terrain === 'sea') return false
	
	// 允许部署到夹击位置，但单位将不能移动（在部署时处理）
	// if (is夹击(hex, unit)) return false
	
	return true
}

function get_reinforcements_schedule() {
	const schedule = {}
	for (let turn = 1; turn <= 8; turn++) {
		const reinforcements = REINFORCEMENTS[turn]
		if (reinforcements) {
			schedule[turn] = {
				german: reinforcements.german.map(u => {
					const template = UNIT_TEMPLATES[u.id] || {}
					return {
						id: u.id,
						name: template.name || u.id,
						image: template.image || null,
						zone: u.zone || ''
					}
				}),
				allied: reinforcements.allied.map(u => {
					const template = UNIT_TEMPLATES[u.id] || {}
					return {
						id: u.id,
						name: template.name || u.id,
						image: template.image || null,
						zone: u.zone || ''
					}
				})
			}
		} else {
			schedule[turn] = { german: [], allied: [] }
		}
	}
	return schedule
}

function get_pending_reinforcements(side) {
	ensure_pending_reinforcements()
	const pending = game.reinforcementsPending ? game.reinforcementsPending.filter(u => u.side === side && !u.delayed) : []
	
	return pending.map(u => {
		const validHexes = get_valid_entry_hexes(side, u)
		return { ...u, validHexes }
	})
}

/*
 * 单位模板惰性加载。
 *
 * UNIT_TEMPLATES 原本**只在 exports.setup()（创建新对局）里**从 units.json 填充，
 * 而它是模块级内存状态。服务器一旦重启，内存清零，**已存在的对局**再取模板就是空，
 * add_reinforcements() 里的 `if (!template) continue` 会把每一批增援全部跳过 ——
 * 表现为"增援完全用不了，直接给跳过了"，而新建的对局却正常。
 *
 * 与是否新建对局解耦：首次需要时按需加载一次（幂等）。
 */
let UNIT_TEMPLATES_READY = false
function ensure_unit_templates() {
	if (UNIT_TEMPLATES_READY) return
	const fs = require('fs')
	const path = require('path')
	try {
		const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'units.json'), 'utf8'))
		for (const side of [ "german", "allied" ]) {
			for (const u of (data[side] || [])) {
				if (!u || !u.id) continue
				UNIT_TEMPLATES[u.id] = {
					name: u.name,
					image: u.image,
					combat: u.combat,
					movement: u.movement,
					type: u.type
				}
			}
		}
		UNIT_TEMPLATES_READY = true
		console.log(`[kharkiv] 单位模板已加载 ${Object.keys(UNIT_TEMPLATES).length} 个`)
	} catch (e) {
		console.log("[kharkiv] units.json 加载失败: " + e.message)
	}
}

function add_reinforcements() {
	ensure_unit_templates()
	if (!game.reinforcementsPending) {
		game.reinforcementsPending = []
	}
	
	/*
	 * 把已经上场的单位从待部署列表里剔除。
	 *
	 * 单位是**同一个对象引用**同时存在于 reinforcementsPending 和 game.units 里的：
	 * deploy_reinforcement 做的是 game.units.push(u) 而**不是** push 一份拷贝。
	 * 所以一个已经部署的单位仍然留在 reinforcementsPending 中，只是 delayed=true。
	 * 下面那段"重置 delayed"会把它重新变成可部署，于是同一个 id 会被第二次 push 进
	 * game.units —— 地图上出现两个同 id 单位、占两个格子。
	 *
	 * 客户端是按 unit.id 缓存棋子 DOM 的（play.js: unitElements[unit.id]），两个单位
	 * 只对应一个棋子，棋子只能显示其中一个位置：看上去"移动了但棋子没动"，而另一个
	 * 单位仍能从它自己的格子发起攻击，也就是玩家说的"虚空攻击"。
	 *
	 * 这里按 id 去掉已上场的条目（对象引用去重，同时兼容同 id 的重复插入）。
	 */
	const onMap = new Set(game.units.map(u => u.id))
	if (onMap.size > 0)
		game.reinforcementsPending = game.reinforcementsPending.filter(u => !onMap.has(u.id))
	
	// 重置所有延迟的增援，允许它们在本回合上场
	for (let u of game.reinforcementsPending) {
		if (u.delayed) {
			u.delayed = false
		}
	}
	
	const turn = game.turn
	const reinforcements = REINFORCEMENTS[turn]
	
	if (!reinforcements) return
	
	for (let u of reinforcements.german) {
		const template = UNIT_TEMPLATES[u.id]
		if (!template) continue
		// 已在待部署列表里就跳过：让本函数可安全重复调用（自愈重算的前提）
		if (game.reinforcementsPending.some(p => p.id === u.id)) continue
		game.reinforcementsPending.push({
			id: u.id,
			name: template.name,
			image: template.image,
			combat: template.combat,
			movement: template.movement,
			movementRemaining: template.movement,
			type: template.type,
			side: GERMAN,
			disorganized: false,
			moved: false,
			delayed: false,
			zone: u.zone
		})
	}
	
	for (let u of reinforcements.allied) {
		const template = UNIT_TEMPLATES[u.id]
		if (!template) continue
		// 已在待部署列表里就跳过：让本函数可安全重复调用（自愈重算的前提）
		if (game.reinforcementsPending.some(p => p.id === u.id)) continue
		game.reinforcementsPending.push({
			id: u.id,
			name: template.name,
			image: template.image,
			combat: template.combat,
			movement: template.movement,
			movementRemaining: template.movement,
			type: template.type,
			side: ALLIED,
			disorganized: false,
			moved: false,
			delayed: false,
			zone: u.zone
		})
	}
}

/*
 * 自愈式补算（只在本回合「还没补过」且「待部署列表为空」时执行一次）。
 *
 * add_reinforcements 在回合开始时算一次并把结果**持久化进对局状态**；
 * 模板为空时（服务器重启后模块级 UNIT_TEMPLATES 尚未填充）算出的就是 0，
 * 而且已经写进状态 → 那一回合的增援永久丢失，表现为"增援直接给跳过了"。
 *
 * 这里在每次取待部署列表时检查：本回合若未补过且列表为空，就重算一遍。
 * 只补空列表，不会把玩家已经放下一部分的回合重新灌满；
 * add_reinforcements 内部有 game.reinforcementsPending 去重，重复调用安全。
 */
function ensure_pending_reinforcements() {
	if (!game) return
	// 对局已结束就没有增援可言，别往终局状态里灌单位
	if (game.state === "game_over" || game.victory) return
	if (game.reinforcements_added_turn === game.turn) return
	const list = game.reinforcementsPending
	if (Array.isArray(list) && list.length > 0) {
		game.reinforcements_added_turn = game.turn
		return
	}
	const before = Array.isArray(list) ? list.length : 0
	add_reinforcements()
	const after = Array.isArray(game.reinforcementsPending) ? game.reinforcementsPending.length : 0
	game.reinforcements_added_turn = game.turn
	if (after > before)
		console.log(`[kharkiv] 第 ${game.turn} 回合增援补算：+${after - before}`)
}

function process_reinforcements(side) {
	if (!game.reinforcementsPending) return
	
	const pending = game.reinforcementsPending.filter(u => u.side === side && !u.delayed)
	const entryZone = get_all_entry_hexes(side)
	
	for (let unit of pending) {
		let placed = false
		
		for (let hex of entryZone) {
			if (can_place_reinforcement(hex, unit)) {
				unit.hex = hex
				unit.delayed = false
				
				if (is_ezoc(hex, unit)) {
					unit.movementRemaining = 0
					log(`${unit.name} 部署到 ${hex} (EZOC，不能移动但可以攻击)`)
				} else {
					log(`${unit.name} 部署到 ${hex}`)
				}
				
				game.units.push(unit)
				
				if (!game.reinforcements_track) {
					game.reinforcements_track = { german: [], allied: [] }
				}
				if (side === GERMAN) {
					game.reinforcements_track.german.push(unit.name)
				} else {
					game.reinforcements_track.allied.push(unit.name)
				}
				
				placed = true
				break
			}
		}
		
		if (!placed) {
			unit.delayed = true
			log(`${unit.name} 延迟登场`)
		}
	}
}

function check_victory() {
	// 苏军胜利条件 - 占领波尔塔瓦或第聂伯罗彼得洛夫斯克
	const POLTAVA_HEX = '0634'
	const DNEPROPETROVSK_HEX = '1732'
	
	// 苏军胜利：占领波尔塔瓦或第聂伯罗彼得洛夫斯克
	if (game.phase === 'allied_move') {
		const alliedUnits = game.units.filter(u => u.side === ALLIED)
		for (let unit of alliedUnits) {
			if (unit.hex === POLTAVA_HEX) {
				calculate_final_scores()
				return true
			}
			if (unit.hex === DNEPROPETROVSK_HEX) {
				calculate_final_scores()
				return true
			}
		}
	}
	
	// 第8回合结束后计算最终得分
	if (game.turn > 8) {
		calculate_final_scores()
		return true
	}
	
	return false
}

function endPhase() {
	// 苏军移动 → 苏军战斗 → 德军移动 → 德军战斗 → 苏军移动（新回合）
	if (game.phase === 'allied_move') {
		game.phase = 'combat'
	} else if (game.phase === 'combat') {
		if (game.active === ALLIED) {
			// 盟军战斗结束，进入德军移动
			game.phase = 'german_move'
		} else {
			// 德军战斗结束，新回合
			game.turn++
			game.phase = 'allied_move'
			game.units.forEach(unit => {
				unit.movementRemaining = unit.movement
				unit.disorganized = false
				unit.moved = false
				unit.attacked = false
			})
			add_reinforcements()
			check_victory()
		}
		return
	} else if (game.phase === 'german_move') {
		game.phase = 'combat'
	}
	
	check_victory()
	
	// 重置攻击状态
	game.attackTarget = null
	game.attackers = []
	game.combatRatio = null
	game.combatRoll = null
	game.combatResult = null
	
	// 重置撤退状态
	game.retreatingUnit = null
	game.retreatStartHex = null
	game.retreatRemaining = 0
	game.isExtraRetreat = false
}

const TURN_DATES = [
	"1 月 19-25 日",
	"1 月 26 日 - 2 月 1 日",
	"2 月 2-8 日",
	"2 月 9-15 日",
	"2 月 16-22 日",
	"2 月 23 日 - 3 月 1 日",
	"3 月 2-8 日",
	"3 月 9-15 日"
]

exports.setup = function (seed, scenario, options) {
	game = {
		seed: seed,
		state: null,
		log: [],
		undo: [],
		undo_request: null,
		active: GERMAN,
		german_score: 0,
		allied_score: 0,
		turn: 1,
		phase: "allied_move",
		units: [],
		reinforcementsPending: [],
		mapTiles: [],
		attacks: [],
		killRecord: [],
		attackedHexes: [],
		cityControl: {},
		alliedOccupiedCities: [],
		railwayOccupied: [], // 永久记录铁路突入（用于显示图标）
		currentTurnRailwayOccupied: [], // 本回合铁路突入（用于得分计算）
		victory_track: { german: 0, allied: 0 },
		score_history: { german: [], allied: [] },
		reinforcements_track: { german: [], allied: [] },
		eliminated_units: { german: [], allied: [] },
		alert_history: [],
		alert_counter: 0
	}

	const fs = require('fs')
	const path = require('path')
	
	try {
		const mapPath = path.join(__dirname, 'chengpin.json')
		const mapData = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
		game.mapTiles = mapData.tiles || []
		game.hexRadius = mapData.baseRadius
		game.gOffX = mapData.gOffX
		game.gOffY = mapData.gOffY
		game.edges = mapData.edges || []
		
		// 初始化城市格子
		game.cityHexes = []
		for (let tile of game.mapTiles) {
			const layers = tile.layers || (tile.data && tile.data.layers)
			if (layers && layers.includes('city')) {
				game.cityHexes.push(tile.displayCoord || tile.coordID)
				// 初始状态所有城市由德军占领
				game.cityControl[tile.displayCoord || tile.coordID] = 'german'
			}
		}
		
		// 初始城市控制得分 - 德军获得所有城市的2分
		const cityCount = game.cityHexes.length
		const cityScore = cityCount * 2
		// 使用add_score记录初始城市控制得分
		add_score(GERMAN, cityScore, SCORE_SOURCE.CITY_CONTROL, `初始控制 ${cityCount} 座城市`)
		log(`德军初始控制 ${cityCount} 座城市，获得 ${cityScore} 胜利点 (总分: ${game.german_score})`)
		
		const unitsPath = path.join(__dirname, 'units.json')
		const unitsData = JSON.parse(fs.readFileSync(unitsPath, 'utf8'))
		
		if (unitsData.german) {
			unitsData.german.forEach(u => {
				UNIT_TEMPLATES[u.id] = {
					name: u.name,
					image: u.image,
					combat: u.combat,
					movement: u.movement,
					type: u.type
				}
				if (u.startHex) {
					game.units.push({
						id: u.id,
						name: u.name,
						image: u.image,
						combat: u.combat,
						movement: u.movement,
						movementRemaining: u.movement,
						type: u.type,
						side: GERMAN,
						hex: u.startHex,
						disorganized: false,
						moved: false
					})
				}
			})
		}
		
	if (unitsData.italian) {
		unitsData.italian.forEach(u => {
			UNIT_TEMPLATES[u.id] = {
				name: u.name,
				image: u.image,
				combat: u.combat,
				movement: u.movement,
				type: u.type
			}
			if (u.startHex) {
				game.units.push({
					id: u.id,
					name: u.name,
					image: u.image,
					combat: u.combat,
					movement: u.movement,
					movementRemaining: u.movement,
					type: u.type,
					side: GERMAN,
					hex: u.startHex,
					disorganized: false,
					moved: false
				})
			}
		})
	}
		
	if (unitsData.allied) {
		unitsData.allied.forEach(u => {
			UNIT_TEMPLATES[u.id] = {
				name: u.name,
				image: u.image,
				combat: u.combat,
				movement: u.movement,
				type: u.type
			}
			if (u.startHex) {
				game.units.push({
					id: u.id,
					name: u.name,
					image: u.image,
					combat: u.combat,
					movement: u.movement,
					movementRemaining: u.movement,
					type: u.type,
					side: ALLIED,
					hex: u.startHex,
					disorganized: false,
					moved: false
				})
			}
		})
	}
		
	if (unitsData.british) {
		unitsData.british.forEach(u => {
			UNIT_TEMPLATES[u.id] = {
				name: u.name,
				image: u.image,
				combat: u.combat,
				movement: u.movement,
				type: u.type
			}
			if (u.startHex) {
				game.units.push({
					id: u.id,
					name: u.name,
					image: u.image,
					combat: u.combat,
					movement: u.movement,
					movementRemaining: u.movement,
					type: u.type,
					side: ALLIED,
					hex: u.startHex,
					disorganized: false,
					moved: false
				})
			}
		})
	}
	} catch (e) {
		console.error('Error loading game data:', e)
	}

	log("游戏开始: 哈尔科夫之战 1943")
	log("第1回合: 苏军移动阶段")
	
	game.state = "allied_move"
	game.active = ALLIED
	
	add_reinforcements()
	
	return game
}

states.allied_move = {
	inactive: "苏军移动阶段",
	prompt() {
		const pendingReinforcements = get_pending_reinforcements(ALLIED)
		
		let hasPlaceable = false
		for (let u of pendingReinforcements) {
			const validHexes = get_valid_entry_hexes(ALLIED, u)
			if (validHexes.length > 0) {
				hasPlaceable = true
				break
			}
		}
		
		if (pendingReinforcements.length > 0) {
			if (!hasPlaceable) {
				for (let u of pendingReinforcements) {
					if (!u.delayed) {
						u.delayed = true
						log(`${u.name} 无法放置，延迟登场`)
					}
				}
			} else {
				// 检查是否有自动选择的增援
				let selectedReinforcement = null
				if (game.currentReinforcementSelect) {
					selectedReinforcement = pendingReinforcements.find(r => r.id === game.currentReinforcementSelect)
					// 如果自动选择的增援没有可部署位置，清除选择
					if (selectedReinforcement) {
						const validHexes = get_valid_entry_hexes(ALLIED, selectedReinforcement)
						if (validHexes.length === 0) {
							selectedReinforcement = null
							game.currentReinforcementSelect = null
						}
					} else {
						game.currentReinforcementSelect = null
					}
				}
				
				// 如果没有自动选择，选择第一个可部署的增援
				if (!selectedReinforcement) {
					for (let u of pendingReinforcements) {
						const validHexes = get_valid_entry_hexes(ALLIED, u)
						if (validHexes.length > 0) {
							selectedReinforcement = u
							game.currentReinforcementSelect = u.id
							break
						}
					}
				}
				
				// 总是显示所有增援，让用户选择
				view.prompt = `苏军移动阶段: 有 ${pendingReinforcements.length} 个增援待部署（也可直接选择已在场单位移动）`
				// 设置自动选择的高亮（如果有的话）
				view.selectedReinforcementId = selectedReinforcement ? selectedReinforcement.id : null
				for (let u of pendingReinforcements) {
					const validHexes = get_valid_entry_hexes(ALLIED, u)
					for (let hex of validHexes) {
						gen_action("deploy_reinforcement", u.id + "_" + hex)
					}
				}
				// 添加"部署所有增援"按钮
				gen_action("deploy_all_reinforcements", 1)
				gen_action("skip_reinforcement", 1)
				gen_action("end_reinforcement", 1)
				// 这里**不能 return**。部署增援与移动已在场单位同属一个移动阶段；
				// 原先在此直接 return，于是只要还有任何增援没处理完，下面的
				// view.actions.unit 就永远建不起来 —— 刚部署上场的单位点了没反应、
				// 场上所有单位都无法选中/移动（表现为"点了绿色范围却停在原地"，
				// 以及单位从旧位置发起攻击的"虚空攻击"）。继续往下走，把移动列表一并给出。
			}
		}
		
		if (!view.prompt)
			view.prompt = "苏军移动阶段: 选择单位移动或点击结束"
		view.actions.done = 1
		
		for (let unit of game.units) {
			if (unit.side === ALLIED && !unit.disorganized && unit.moved === false) {
				if (unit.movementRemaining > 0) {
					gen_action("unit", unit.id)
				}
			}
		}
	},
	deploy_reinforcement(idHex) {
		const [unitId, hex] = idHex.split("_")
		const u = game.reinforcementsPending.find(r => r.id === unitId)
		if (!u) return
		// 同一单位不能上场两次（否则地图上出现两个同 id 单位，客户端只画一个棋子 → 虚空攻击）
		if (game.units.some(x => x.id === unitId)) {
			const dupIdx = game.reinforcementsPending.indexOf(u)
			if (dupIdx >= 0) game.reinforcementsPending.splice(dupIdx, 1)
			return
		}
		
		push_undo()
		
		if (is_ezoc(hex, u)) {
			u.movementRemaining = 0
			log(`${u.name} 部署到 ${hex} (EZOC，不能移动但可以攻击)`)
		} else {
			log(`${u.name} 部署到 ${hex}`)
		}
		
		u.hex = hex
		u.delayed = false
		game.units.push(u)
		
		if (!game.reinforcements_track) {
			game.reinforcements_track = { german: [], allied: [] }
		}
		game.reinforcements_track.allied.push(u.name)
		
		const idx = game.reinforcementsPending.indexOf(u)
		if (idx >= 0) game.reinforcementsPending.splice(idx, 1)
		
		// 部署后检查是否还有待部署的增援
		const remainingReinforcements = get_pending_reinforcements(ALLIED)
		let hasPlaceable = false
		for (let reinf of remainingReinforcements) {
			const validHexes = get_valid_entry_hexes(ALLIED, reinf)
			if (validHexes.length > 0) {
				hasPlaceable = true
				break
			}
		}
		
		if (remainingReinforcements.length > 0 && hasPlaceable) {
			// 还有可部署的增援，不清除自动选择，让用户手动选择下一个
			// 不清除 game.currentReinforcementSelect，保持当前选择或让用户重新选择
			// 保持增援选择状态
			game.state = "allied_move"
			states.allied_move.prompt()
		} else {
			// 清除自动选择状态
			game.currentReinforcementSelect = null
		}
		// 如果没有待部署的增援，状态保持不变，用户需要手动点击继续
	},
	select_reinforcement(unitId) {
		// 用户手动选择增援
		const pendingReinforcements = get_pending_reinforcements(ALLIED)
		const selectedUnit = pendingReinforcements.find(r => r.id === unitId)
		if (selectedUnit) {
			// 验证该单位是否有可部署位置
			const validHexes = get_valid_entry_hexes(ALLIED, selectedUnit)
			if (validHexes.length > 0) {
				game.currentReinforcementSelect = unitId
				// 重新显示提示以更新高亮
				states.allied_move.prompt()
			}
		}
	},
	deploy_all_reinforcements() {
		push_undo()
		
		// 获取当前待部署增援的副本，避免在遍历时修改数组的问题
		const pendingReinforcements = get_pending_reinforcements(ALLIED).slice()
		let deployedCount = 0
		let delayedCount = 0
		
		// 遍历所有待部署增援
		for (let u of pendingReinforcements) {
			// 同一单位不能上场两次（否则地图上出现两个同 id 单位，客户端只画一个棋子 → 虚空攻击）
			if (game.units.some(x => x.id === u.id)) {
				const dupIdx = game.reinforcementsPending.indexOf(u)
				if (dupIdx >= 0) game.reinforcementsPending.splice(dupIdx, 1)
				continue
			}
			const validHexes = get_valid_entry_hexes(ALLIED, u)
			if (validHexes.length > 0) {
				// 部署到第一个有效位置
				const hex = validHexes[0]
				
				if (is_ezoc(hex, u)) {
					u.movementRemaining = 0
					log(`${u.name} 部署到 ${hex} (EZOC，不能移动但可以攻击)`)
				} else {
					log(`${u.name} 部署到 ${hex}`)
				}
				
				u.hex = hex
				u.delayed = false
				game.units.push(u)
				
				if (!game.reinforcements_track) {
					game.reinforcements_track = { german: [], allied: [] }
				}
				game.reinforcements_track.allied.push(u.name)
				
				const idx = game.reinforcementsPending.indexOf(u)
				if (idx >= 0) game.reinforcementsPending.splice(idx, 1)
				
				deployedCount++
			} else {
				// 没有可部署位置，标记为延迟
				if (!u.delayed) {
					u.delayed = true
					log(`${u.name} 无法放置，延迟登场`)
					delayedCount++
				}
			}
		}
		
		log(`批量部署完成: ${deployedCount}个单位已部署，${delayedCount}个单位延迟`)
		
		// 清除自动选择状态
		game.currentReinforcementSelect = null
		
		// 检查是否还有待部署的增援
		const remainingReinforcements = get_pending_reinforcements(ALLIED)
		if (remainingReinforcements.length > 0) {
			// 还有增援需要处理，保持增援选择状态
			game.state = "allied_move"
			states.allied_move.prompt()
		}
		// 如果没有待部署的增援，状态保持不变，用户需要手动点击继续
	},
	skip_reinforcement() {
		// 清除自动选择状态
		game.currentReinforcementSelect = null
		
		// 将所有未上场的增援标记为延迟
		for (let u of game.reinforcementsPending) {
			if (u.side === ALLIED && !u.delayed) {
				u.delayed = true
				log(`${u.name} 延迟到下回合登场`)
			}
		}
	},
	end_reinforcement() {
		push_undo()
		// 清除自动选择状态
		game.currentReinforcementSelect = null
		
		// 将所有未上场的增援标记为延迟
		for (let u of game.reinforcementsPending) {
			if (u.side === ALLIED && !u.delayed) {
				u.delayed = true
				log(`${u.name} 延迟到下回合登场`)
			}
		}
	},
	unit(id) {
		push_undo()
		game.selectedUnit = id
		game.state = "move_unit"
	},
	done() {
		push_undo()
		
		// 检查是否有超堆叠
		const overstackedHexes = check_overstacking()
		if (overstackedHexes.length > 0) {
			// 记录超堆叠信息
			for (let overstack of overstackedHexes) {
				log(`${overstack.side === GERMAN ? "德军" : "苏军"} 格子 ${overstack.hex} 超堆叠: ${overstack.count} 个单位 (上限: ${overstack.limit})`)
			}
			log("苏军移动阶段: 存在超堆叠，请调整单位位置后重新点击结束")
			return  // 保持当前状态，不进入战斗阶段
		}
		
		game.selectedUnit = null
		for (let unit of game.units) {
			if (unit.side === ALLIED) {
				unit.moved = false
				unit.movementRemaining = unit.movement
				unit.attacked = false
			}
		}
		game.attackedHexes = []
		game.phase = "allied_combat"
		game.state = "allied_combat"
		game.attacks = []
		log("苏军战斗阶段")
	}
}

states.allied_combat = {
	inactive() {
		return "苏军战斗阶段"
	},
	prompt() {
		view.prompt = "苏军战斗阶段: 选择敌方单位攻击或点击结束"
		view.actions.done = 1
		
		const attackedHexes = game.attackedHexes || []
		
		for (let unit of game.units) {
			if (unit.side === GERMAN) {
				if (attackedHexes.includes(unit.hex)) continue
				const neighbors = get_hex_neighbors(unit.hex)
				for (let hex of neighbors) {
					const attackers = find_all_units_in_hex(hex)
					for (let attacker of attackers) {
						if (attacker.side === ALLIED && !attacker.disorganized && !attacker.attacked) {
							gen_action("target", unit.hex)
							break
						}
					}
				}
			}
		}
	},
	target(hex) {
		push_undo()
		game.attackTarget = hex
		game.attackers = []
		game.state = "select_attackers"
	},
	done() {
		push_undo()
		
		for (let unit of game.units) {
			if (unit.side === ALLIED && unit.disorganized) {
				unit.disorganized = false
			}
		}
		
		if (check_victory()) return
		
		for (let unit of game.units) {
			if (unit.side === ALLIED) {
				unit.attacked = false
				unit.moved = false
			}
		}
		
		game.phase = "german_move"
		game.state = "german_move"
		game.active = GERMAN
		log(`第${game.turn}回合: 德军移动阶段`)
		
		for (let unit of game.units) {
			if (unit.side === GERMAN) {
				unit.movementRemaining = unit.movement
				unit.moved = false
				unit.attacked = false
			}
		}
	}
}

states.german_move = {
	inactive: "德军移动阶段",
	prompt() {
		const pendingReinforcements = get_pending_reinforcements(GERMAN)
		
		let hasPlaceable = false
		for (let u of pendingReinforcements) {
			const validHexes = get_valid_entry_hexes(GERMAN, u)
			if (validHexes.length > 0) {
				hasPlaceable = true
				break
			}
		}
		
		if (pendingReinforcements.length > 0) {
			if (!hasPlaceable) {
				for (let u of pendingReinforcements) {
					if (!u.delayed) {
						u.delayed = true
						log(`${u.name} 无法放置，延迟登场`)
					}
				}
			} else {
				// 检查是否有自动选择的增援
				let selectedReinforcement = null
				if (game.currentReinforcementSelect) {
					selectedReinforcement = pendingReinforcements.find(r => r.id === game.currentReinforcementSelect)
					// 如果自动选择的增援没有可部署位置，清除选择
					if (selectedReinforcement) {
						const validHexes = get_valid_entry_hexes(GERMAN, selectedReinforcement)
						if (validHexes.length === 0) {
							selectedReinforcement = null
							game.currentReinforcementSelect = null
						}
					} else {
						game.currentReinforcementSelect = null
					}
				}
				
				// 如果没有自动选择，选择第一个可部署的增援
				if (!selectedReinforcement) {
					for (let u of pendingReinforcements) {
						const validHexes = get_valid_entry_hexes(GERMAN, u)
						if (validHexes.length > 0) {
							selectedReinforcement = u
							game.currentReinforcementSelect = u.id
							break
						}
					}
				}
				
				// 总是显示所有增援，让用户选择
				view.prompt = `德军移动阶段: 有 ${pendingReinforcements.length} 个增援待部署（也可直接选择已在场单位移动）`
				// 设置自动选择的高亮（如果有的话）
				view.selectedReinforcementId = selectedReinforcement ? selectedReinforcement.id : null
				for (let u of pendingReinforcements) {
					const validHexes = get_valid_entry_hexes(GERMAN, u)
					for (let hex of validHexes) {
						gen_action("deploy_reinforcement", u.id + "_" + hex)
					}
				}
				// 添加"部署所有增援"按钮
				gen_action("deploy_all_reinforcements", 1)
				gen_action("skip_reinforcement", 1)
				gen_action("end_reinforcement", 1)
				// 同苏军侧：不能 return，否则增援没处理完时场上单位一个都动不了
			}
		}
		
		if (!view.prompt)
			view.prompt = "德军移动阶段: 选择单位移动或点击结束"
		view.actions.done = 1
		
		for (let unit of game.units) {
			if (unit.side === GERMAN && !unit.disorganized && unit.moved === false) {
				if (unit.movementRemaining > 0) {
					gen_action("unit", unit.id)
				}
			}
		}
	},
	deploy_reinforcement(idHex) {
		const [unitId, hex] = idHex.split("_")
		const u = game.reinforcementsPending.find(r => r.id === unitId)
		if (!u) return
		// 同一单位不能上场两次（否则地图上出现两个同 id 单位，客户端只画一个棋子 → 虚空攻击）
		if (game.units.some(x => x.id === unitId)) {
			const dupIdx = game.reinforcementsPending.indexOf(u)
			if (dupIdx >= 0) game.reinforcementsPending.splice(dupIdx, 1)
			return
		}
		
		push_undo()
		
		if (is_ezoc(hex, u)) {
			u.movementRemaining = 0
			log(`${u.name} 部署到 ${hex} (EZOC，不能移动但可以攻击)`)
		} else {
			log(`${u.name} 部署到 ${hex}`)
		}
		
		u.hex = hex
		u.delayed = false
		game.units.push(u)
		
		if (!game.reinforcements_track) {
			game.reinforcements_track = { german: [], allied: [] }
		}
		game.reinforcements_track.german.push(u.name)
		
		const idx = game.reinforcementsPending.indexOf(u)
		if (idx >= 0) game.reinforcementsPending.splice(idx, 1)
		
		// 部署后检查是否还有待部署的增援
		const remainingReinforcements = get_pending_reinforcements(GERMAN)
		let hasPlaceable = false
		for (let reinf of remainingReinforcements) {
			const validHexes = get_valid_entry_hexes(GERMAN, reinf)
			if (validHexes.length > 0) {
				hasPlaceable = true
				break
			}
		}
		
		if (remainingReinforcements.length > 0 && hasPlaceable) {
			// 还有可部署的增援，不清除自动选择，让用户手动选择下一个
			// 不清除 game.currentReinforcementSelect，保持当前选择或让用户重新选择
			// 保持增援选择状态
			game.state = "german_move"
			states.german_move.prompt()
		} else {
			// 清除自动选择状态
			game.currentReinforcementSelect = null
		}
		// 如果没有待部署的增援，状态保持不变，用户需要手动点击继续
	},
	select_reinforcement(unitId) {
		// 用户手动选择增援
		const pendingReinforcements = get_pending_reinforcements(GERMAN)
		const selectedUnit = pendingReinforcements.find(r => r.id === unitId)
		if (selectedUnit) {
			// 验证该单位是否有可部署位置
			const validHexes = get_valid_entry_hexes(GERMAN, selectedUnit)
			if (validHexes.length > 0) {
				game.currentReinforcementSelect = unitId
				// 重新显示提示以更新高亮
				states.german_move.prompt()
			}
		}
	},
	deploy_all_reinforcements() {
		push_undo()
		
		// 获取当前待部署增援的副本，避免在遍历时修改数组的问题
		const pendingReinforcements = get_pending_reinforcements(GERMAN).slice()
		let deployedCount = 0
		let delayedCount = 0
		
		// 遍历所有待部署增援
		for (let u of pendingReinforcements) {
			// 同一单位不能上场两次（否则地图上出现两个同 id 单位，客户端只画一个棋子 → 虚空攻击）
			if (game.units.some(x => x.id === u.id)) {
				const dupIdx = game.reinforcementsPending.indexOf(u)
				if (dupIdx >= 0) game.reinforcementsPending.splice(dupIdx, 1)
				continue
			}
			const validHexes = get_valid_entry_hexes(GERMAN, u)
			if (validHexes.length > 0) {
				// 部署到第一个有效位置
				const hex = validHexes[0]
				
				if (is_ezoc(hex, u)) {
					u.movementRemaining = 0
					log(`${u.name} 部署到 ${hex} (EZOC，不能移动但可以攻击)`)
				} else {
					log(`${u.name} 部署到 ${hex}`)
				}
				
				u.hex = hex
				u.delayed = false
				game.units.push(u)
				
				if (!game.reinforcements_track) {
					game.reinforcements_track = { german: [], allied: [] }
				}
				game.reinforcements_track.german.push(u.name)
				
				const idx = game.reinforcementsPending.indexOf(u)
				if (idx >= 0) game.reinforcementsPending.splice(idx, 1)
				
				deployedCount++
			} else {
				// 没有可部署位置，标记为延迟
				if (!u.delayed) {
					u.delayed = true
					log(`${u.name} 无法放置，延迟登场`)
					delayedCount++
				}
			}
		}
		
		log(`批量部署完成: ${deployedCount}个单位已部署，${delayedCount}个单位延迟`)
		
		// 清除自动选择状态
		game.currentReinforcementSelect = null
		
		// 检查是否还有待部署的增援
		const remainingReinforcements = get_pending_reinforcements(GERMAN)
		if (remainingReinforcements.length > 0) {
			// 还有增援需要处理，保持增援选择状态
			game.state = "german_move"
			states.german_move.prompt()
		}
		// 如果没有待部署的增援，状态保持不变，用户需要手动点击继续
	},
	skip_reinforcement() {
		// 清除自动选择状态
		game.currentReinforcementSelect = null
		
		// 将所有未上场的增援标记为延迟
		for (let u of game.reinforcementsPending) {
			if (u.side === GERMAN && !u.delayed) {
				u.delayed = true
				log(`${u.name} 延迟到下回合登场`)
			}
		}
	},
	end_reinforcement() {
		push_undo()
		// 清除自动选择状态
		game.currentReinforcementSelect = null
		
		// 将所有未上场的增援标记为延迟
		for (let u of game.reinforcementsPending) {
			if (u.side === GERMAN && !u.delayed) {
				u.delayed = true
				log(`${u.name} 延迟到下回合登场`)
			}
		}
	},
	unit(id) {
		push_undo()
		game.selectedUnit = id
		game.state = "move_unit"
	},
	done() {
		push_undo()
		
		// 检查是否有超堆叠
		const overstackedHexes = check_overstacking()
		if (overstackedHexes.length > 0) {
			// 记录超堆叠信息
			for (let overstack of overstackedHexes) {
				log(`${overstack.side === GERMAN ? "德军" : "苏军"} 格子 ${overstack.hex} 超堆叠: ${overstack.count} 个单位 (上限: ${overstack.limit})`)
			}
			log("德军移动阶段: 存在超堆叠，请调整单位位置后重新点击结束")
			return  // 保持当前状态，不进入战斗阶段
		}
		
		game.selectedUnit = null
		for (let unit of game.units) {
			if (unit.side === GERMAN) {
				unit.moved = false
				unit.movementRemaining = unit.movement
				unit.attacked = false
			}
		}
		game.phase = "german_combat"
		game.state = "german_combat"
		game.attacks = []
		game.attackedHexes = []
		log("德军战斗阶段")
	}
}

states.german_combat = {
	inactive() {
		return "德军战斗阶段"
	},
	prompt() {
		view.prompt = "德军战斗阶段: 选择敌方单位攻击或点击结束"
		view.actions.done = 1
		
		const attackedHexes = game.attackedHexes || []
		
		for (let unit of game.units) {
			if (unit.side === ALLIED) {
				if (attackedHexes.includes(unit.hex)) continue
				const neighbors = get_hex_neighbors(unit.hex)
				for (let hex of neighbors) {
					const attackers = find_all_units_in_hex(hex)
					for (let attacker of attackers) {
						if (attacker.side === GERMAN && !attacker.disorganized && !attacker.attacked) {
							gen_action("target", unit.hex)
							break
						}
					}
				}
			}
		}
	},
	target(hex) {
		push_undo()
		game.attackTarget = hex
		game.attackers = []
		game.state = "select_attackers"
	},
	done() {
		push_undo()
		
		for (let unit of game.units) {
			if (unit.side === GERMAN && unit.disorganized) {
				unit.disorganized = false
			}
		}
		
		// 计算本回合铁路得分
		score_railway_cut()
		
		for (let unit of game.units) {
			if (unit.side === GERMAN) {
				unit.attacked = false
				unit.moved = false
			}
		}
		
		game.turn++
		if (check_victory()) return
		
		game.phase = "allied_move"
		game.state = "allied_move"
		game.active = ALLIED
		game.attackedHexes = []
		log(`第${game.turn}回合: 苏军移动阶段`)
		
		add_reinforcements()
		
		for (let unit of game.units) {
			if (unit.side === ALLIED) {
				unit.movementRemaining = unit.movement
				unit.moved = false
				unit.attacked = false
			}
		}
	}
}

function get_all_reachable_hexes(startHex, movement, unit) {
	const reachable = new Map()
	const startInEZOC = is_ezoc(startHex, unit)
	// 起点总是可达的（即使是EZOC也可以离开）
	reachable.set(startHex, { cost: 0, inEZOC: startInEZOC, leftEZOC: !startInEZOC })
	
	const queue = [startHex]
	
	while (queue.length > 0) {
		const currentHex = queue.shift()
		const currentInfo = reachable.get(currentHex)
		
		// 如果当前格子是EZOC且已经离开过，不能再继续移动
		// 但如果是起点（还没离开过），允许离开EZOC
		if (currentInfo.inEZOC && currentInfo.leftEZOC) continue
		
		const neighbors = get_hex_neighbors(currentHex)
		for (let hex of neighbors) {
			const terrain = get_terrain(hex)
			if (terrain === "sea") continue
			
			// 允许经过友军（不检查堆叠限制）
			// 只有敌方单位才不能移动进入
			if (has_enemy_in_hex(hex, unit)) continue
			
			const cost = get_movement_cost(hex, currentHex)
			const totalCost = currentInfo.cost + cost
			
			if (totalCost > movement) continue
			
			const targetInEZOC = is_ezoc(hex, unit)
			
			// 如果当前在EZOC中，只能移动到非EZOC格子（离开EZOC）
			if (currentInfo.inEZOC) {
				if (targetInEZOC) {
					// 不能从一个EZOC直接进入另一个EZOC
					continue
				}
				// 离开EZOC
				if (!reachable.has(hex) || reachable.get(hex).cost > totalCost) {
					reachable.set(hex, { cost: totalCost, inEZOC: false, leftEZOC: true })
					queue.push(hex)
				}
				continue
			}
			
			// 当前不在EZOC中
			// 如果目标是EZOC，只能到达那里，不能继续前进
			if (targetInEZOC) {
				if (!reachable.has(hex) || reachable.get(hex).cost > totalCost) {
					reachable.set(hex, { cost: totalCost, inEZOC: true, leftEZOC: true })
				}
				continue
			}
			
			// 普通格子 - 当前不在EZOC中，目标也不是EZOC
			if (!reachable.has(hex) || reachable.get(hex).cost > totalCost) {
				reachable.set(hex, { cost: totalCost, inEZOC: false, leftEZOC: true })
				queue.push(hex)
			}
		}
	}
	
	reachable.delete(startHex)
	const result = new Map()
	for (let [hex, info] of reachable) {
		result.set(hex, info.cost)
	}
	return result
}

states.move_unit = {
	inactive: "移动单位",
	prompt() {
		const unit = find_unit(game.selectedUnit)
		if (!unit) {
			game.state = game.phase
			return
		}
		
		view.prompt = `移动 ${unit.name} (剩余移动力: ${unit.movementRemaining}). 点击目标格继续移动，或点击单位当前格子/完成按钮结束移动，或点击取消放弃`
		view.actions.cancel = 1
		view.actions.finish = 1
		
		const reachable = get_all_reachable_hexes(unit.hex, unit.movementRemaining, unit)
		
		// 添加当前位置作为结束移动的选项（成本为0）
		gen_action("move", unit.hex + ":0")
		
		for (let [hex, cost] of reachable) {
			gen_action("move", hex + ":" + cost)
		}
	},
	move(arg) {
		const unit = find_unit(game.selectedUnit)
		const [hex, costStr] = arg.split(":")
		const cost = parseInt(costStr)
		
		// 如果点击的是当前位置（结束移动）
		if (hex === unit.hex) {
			// 执行和finish()相同的逻辑
			unit.moved = true
			log(`${unit.name} 提前结束移动 (剩余移动力: ${unit.movementRemaining})`)
			game.state = game.phase
			game.selectedUnit = null
			return
		}
		
		if (has_enemy_in_hex(hex, unit)) {
			log("不能移动到敌方单位占据的格子")
			return
		}
		
		unit.hex = hex
		unit.movementRemaining -= cost
		unit.moved = true
		
		// 检查城市控制
		update_city_control_for_hex(hex)
		
		// 检查铁路突入
		record_railway_occupation(hex, unit)
		
		// 如果移动到了EZOC，强制停止移动
		if (is_ezoc(hex, unit)) {
			log(`${unit.name} 进入敌方控制区，移动停止`)
			game.state = game.phase
			game.selectedUnit = null
		}
		// 如果还有移动力剩余且不在EZOC，允许继续移动
		else if (unit.movementRemaining > 0) {
			// 保持选中状态，继续移动
			game.state = "move_unit"
		} else {
			// 移动力耗尽，结束移动
			game.state = game.phase
			game.selectedUnit = null
		}
	},
	cancel() {
		const unit = find_unit(game.selectedUnit)
		if (unit) {
			// 标记单位已移动
			unit.moved = true
		}
		game.state = game.phase
		game.selectedUnit = null
	},
	finish() {
		const unit = find_unit(game.selectedUnit)
		if (unit) {
			// 标记单位已移动
			unit.moved = true
			log(`${unit.name} 提前结束移动 (剩余移动力: ${unit.movementRemaining})`)
		} else {
			log("完成移动操作")
		}
		game.state = game.phase
		game.selectedUnit = null
	}
}

states.select_attackers = {
	inactive: "选择攻击者",
	prompt() {
		const defender = find_unit_in_hex(game.attackTarget)
		view.prompt = `攻击 ${defender.name}: 选择攻击单位后点击掷骰或取消`
		view.actions.roll = 1
		view.actions.cancel = 1
		view.actions.select_all = 1
		
		const attackerSide = game.active
		const neighbors = get_hex_neighbors(game.attackTarget)
		for (let hex of neighbors) {
			const units = find_all_units_in_hex(hex)
			for (let unit of units) {
				if (unit.side === attackerSide && !unit.disorganized && !unit.attacked) {
					if (!game.attackers.includes(unit.id)) {
						gen_action("add_attacker", unit.id)
					}
				}
			}
		}
		
		for (let id of game.attackers) {
			gen_action("remove_attacker", id)
		}
	},
	add_attacker(id) {
		game.attackers.push(id)
	},
	remove_attacker(id) {
		const idx = game.attackers.indexOf(id)
		if (idx >= 0) game.attackers.splice(idx, 1)
	},
	select_all() {
		push_undo()
		game.attackers = []
		const attackerSide = game.active
		const neighbors = get_hex_neighbors(game.attackTarget)
		let selectedCount = 0
		for (let hex of neighbors) {
			const units = find_all_units_in_hex(hex)
			for (let unit of units) {
				if (unit.side === attackerSide && !unit.disorganized && !unit.attacked) {
					if (!game.attackers.includes(unit.id)) {
						game.attackers.push(unit.id)
						selectedCount++
					}
				}
			}
		}
		log(`已选择所有可用攻击者 (${selectedCount}个单位)`)
	},
	roll() {
		if (game.attackers.length === 0) return
		
		push_undo()
		
		// 标记所有攻击者为已攻击（一回合只能攻击一次）
		for (let id of game.attackers) {
			const unit = find_unit(id)
			if (unit) {
				unit.attacked = true
			}
		}
		
		const defenders = find_all_units_in_hex(game.attackTarget)
		const defender = defenders[0]
		
		let totalAttack = 0
		for (let id of game.attackers) {
			const unit = find_unit(id)
			totalAttack += unit.combat
		}
		
		const defenseBonus = get_defense_bonus(game.attackTarget, defender)
		let totalDefense = 0
		for (let d of defenders) {
			totalDefense += d.combat * defenseBonus
		}
		
		let ratio = totalAttack / totalDefense
		let ratioKey
		if (ratio >= 6) ratioKey = "6:1"
		else if (ratio >= 5) ratioKey = "5:1"
		else if (ratio >= 4) ratioKey = "4:1"
		else if (ratio >= 3) ratioKey = "3:1"
		else if (ratio >= 2) ratioKey = "2:1"
		else if (ratio >= 1) ratioKey = "1:1"
		else ratioKey = "1:2"
		
		const roll = Math.floor(Math.random() * 6) + 1
		const result = CRT[ratioKey][roll - 1]
		
		if (!game.attackedHexes) game.attackedHexes = []
		if (!game.attackedHexes.includes(game.attackTarget)) {
			game.attackedHexes.push(game.attackTarget)
		}
		
		let resultCN
		switch(result) {
			case "DE": resultCN = "消灭敌人"; break;
			case "AE": resultCN = "攻击方被消灭"; break;
			case "EX": resultCN = "互换"; break;
			case "DR": resultCN = "敌人撤退"; break;
			case "AR": resultCN = "攻击方撤退"; break;
			default: resultCN = result;
		}
		log(`进攻 ${game.attackTarget}: ${totalAttack} vs ${totalDefense} (${ratioKey}), 骰子 ${roll} = ${resultCN}`)
		
		const attackerSide = game.active
		
		if (result === "DE") {
			for (let d of defenders) {
				const idx = game.units.indexOf(d)
				game.units.splice(idx, 1)
				log(`${d.name} 被消灭!`)
				score_kill(d)
				record_kill(d)
			}
			
			const advanceTarget = game.attackTarget
			const advanceAttackers = [...game.attackers]
			game.advanceTarget = advanceTarget
			game.advanceAttackers = advanceAttackers
			game.state = "advance"
		} else if (result === "AE") {
			for (let id of game.attackers) {
				const unit = find_unit(id)
				const idx = game.units.indexOf(unit)
				game.units.splice(idx, 1)
				log(`${unit.name} 被消灭!`)
				score_kill(unit)
				record_kill(unit)
			}
			game.attackTarget = null
			game.attackers = []
			game.combatRatio = null
			game.combatRoll = null
			game.combatResult = null
			game.retreatingUnit = null
			game.retreatStartHex = null
			game.retreatRemaining = 0
			game.state = getCombatState()
		} else if (result === "EX") {
			game.exSelectingSide = "attacker"
			game.state = "ex_select"
		} else if (result.startsWith("DR")) {
			const retreatCount = parseInt(result.substring(2)) || 1
			const defenders = find_all_units_in_hex(game.attackTarget)
			
			if (defenders.length === 0) {
				const advanceTarget = game.attackTarget
				const advanceAttackers = [...game.attackers]
				game.advanceTarget = advanceTarget
				game.advanceAttackers = advanceAttackers
				game.state = "advance"
			} else {
				const allDefenders = [...defenders]
				const canRetreatDefenders = []
				const cannotRetreatDefenders = []
				
				// 检查每个防御者是否能完成完整的撤退
				for (let defender of allDefenders) {
					const canRetreat = can_complete_retreat(defender.hex, defender.hex, defender, retreatCount, false)
					if (canRetreat) {
						canRetreatDefenders.push(defender)
					} else {
						cannotRetreatDefenders.push(defender)
					}
				}
				
				// 立即消灭完全无法撤退的单位
				for (let defender of cannotRetreatDefenders) {
					const idx = game.units.indexOf(defender)
					if (idx >= 0) {
						game.units.splice(idx, 1)
						log(`${defender.name} 无法撤退，被消灭!`)
						score_kill(defender)
						record_kill(defender)
					}
				}
				
				// 对于能撤退的单位，进入撤退状态
				if (canRetreatDefenders.length > 0) {
					game.retreatingUnit = canRetreatDefenders[0].id
					game.retreatStartHex = game.attackTarget
					game.retreatRemaining = retreatCount
					game.retreatingDefenders = canRetreatDefenders.map(u => u.id)
					game.defenderRetreatCount = retreatCount
					game.isExtraRetreat = false
					game.state = "defender_retreat"
				} else {
					// 所有单位都被消灭，攻击方可以挺进
					const advanceTarget = game.attackTarget
					const advanceAttackers = [...game.attackers]
					game.advanceTarget = advanceTarget
					game.advanceAttackers = advanceAttackers
					game.state = "advance"
				}
			}
		} else if (result === "AR") {
			game.attackerRetreatStartHexes = {}
			game.attackerRetreatRemaining = {}
			game.attackerIsExtraRetreat = {}
			const existingAttackers = []
			const eliminatedAttackers = []
			
			for (let id of game.attackers) {
				const unit = find_unit(id)
				if (unit) {
					// 检查该单位是否能完成1步撤退
					const canRetreat = can_complete_retreat(unit.hex, unit.hex, unit, 1, false)
					if (canRetreat) {
						// 可以撤退，加入撤退列表
						game.attackerRetreatStartHexes[id] = unit.hex
						game.attackerRetreatRemaining[id] = 1
						game.attackerIsExtraRetreat[id] = false
						existingAttackers.push(id)
					} else {
						// 无法撤退，直接消灭
						const idx = game.units.indexOf(unit)
						if (idx !== -1) {
							game.units.splice(idx, 1)
							log(`${unit.name} 无法撤退，被消灭!`)
							score_kill(unit)
							record_kill(unit)
							eliminatedAttackers.push(id)
						}
					}
				}
			}
			
			console.log(`[AR] 结果: ${existingAttackers.length}个单位可撤退, ${eliminatedAttackers.length}个单位被消灭`);
			
			if (existingAttackers.length === 0) {
				console.log("[AR] 没有可撤退的攻击者，跳过撤退阶段");
				game.attackTarget = null
				game.attackers = []
				game.combatRatio = null
				game.combatRoll = null
				game.combatResult = null
				game.state = getCombatState()
			} else {
				game.retreatingAttackers = existingAttackers
				game.currentRetreatingAttacker = 0
				game.state = "attacker_retreat"
			}
		}
	},
	cancel() {
		game.attackTarget = null
		game.attackers = []
		game.state = getCombatState()
	}
}

states.defender_retreat = {
	inactive: "防御者撤退",
	prompt() {
		if (!game.retreatingUnit) {
			const remainingDefenders = game.retreatingDefenders ? game.retreatingDefenders.filter(id => find_unit(id)) : []
			if (remainingDefenders.length > 0) {
				game.retreatingUnit = remainingDefenders[0]
				game.retreatingDefenders = remainingDefenders
				// 切换到下一个防御者时重置步数，避免继承上一个单位的撤退进度
				game.retreatRemaining = game.defenderRetreatCount || 1
				game.isExtraRetreat = false
			} else {
				const advanceTarget = game.attackTarget
				const advanceAttackers = [...game.attackers]
				game.advanceTarget = advanceTarget
				game.advanceAttackers = advanceAttackers
				game.state = "advance"
				return
			}
		}
		
		const unit = find_unit(game.retreatingUnit)
		if (!unit) {
			const remainingDefenders = game.retreatingDefenders ? game.retreatingDefenders.filter(id => find_unit(id)) : []
			if (remainingDefenders.length > 0) {
				game.retreatingUnit = remainingDefenders[0]
				game.retreatingDefenders = remainingDefenders
				// 切换到下一个防御者时重置步数，避免继承上一个单位的撤退进度
				game.retreatRemaining = game.defenderRetreatCount || 1
				game.isExtraRetreat = false
				states.defender_retreat.prompt()
			} else {
				const advanceTarget = game.attackTarget
				const advanceAttackers = [...game.attackers]
				game.advanceTarget = advanceTarget
				game.advanceAttackers = advanceAttackers
				game.state = "advance"
			}
			return
		}
		
		const retreatHexes = get_valid_retreat_hexes_with_path(unit.hex, game.retreatStartHex, unit, game.retreatRemaining, game.isExtraRetreat)
		
		if (retreatHexes.length === 0) {
			const idx = game.units.indexOf(unit)
			if (idx >= 0) {
				game.units.splice(idx, 1)
				log(`${unit.name} 无法撤退，被消灭!`)
				score_kill(unit)
				record_kill(unit)
			}
			
			const remainingDefenders = game.retreatingDefenders ? game.retreatingDefenders.filter(id => find_unit(id)) : []
			if (remainingDefenders.length > 0) {
				game.retreatingUnit = remainingDefenders[0]
				game.retreatingDefenders = remainingDefenders
				// 切换到下一个防御者时重置步数，避免继承上一个单位的撤退进度
				game.retreatRemaining = game.defenderRetreatCount || 1
				game.isExtraRetreat = false
				states.defender_retreat.prompt()
			} else {
				const advanceTarget = game.attackTarget
				const advanceAttackers = [...game.attackers]
				game.advanceTarget = advanceTarget
				game.advanceAttackers = advanceAttackers
				game.state = "advance"
			}
			return
		}
		
		view.prompt = `${unit.name} 撤退 (剩余 ${game.retreatRemaining} 格): 选择撤退目标格`
		
		for (let hex of retreatHexes) {
			gen_action("retreat_to", hex)
		}
	},
	retreat_to(hex) {
		push_undo()
		const unit = find_unit(game.retreatingUnit)
		if (!unit) {
			console.log("ERROR: unit not found!")
			// 单位不存在，从retreatingDefenders中移除
			if (game.retreatingDefenders) {
				// 移除当前retreatingUnit（如果它在数组中）
				const idx = game.retreatingDefenders.indexOf(game.retreatingUnit)
				if (idx >= 0) {
					game.retreatingDefenders.splice(idx, 1)
				}
			}
			
			// 检查是否还有其他防御者
			const remainingDefenders = game.retreatingDefenders ? game.retreatingDefenders.filter(id => find_unit(id)) : []
			if (remainingDefenders.length > 0) {
				game.retreatingUnit = remainingDefenders[0]
				game.retreatRemaining = game.defenderRetreatCount || 1
				game.isExtraRetreat = false
				states.defender_retreat.prompt()
			} else {
				// 所有防御者都已处理，进入挺进状态
				const advanceTarget = game.attackTarget
				const advanceAttackers = [...game.attackers]
				game.advanceTarget = advanceTarget
				game.advanceAttackers = advanceAttackers
				
				// 清理战斗相关状态
				game.attackTarget = null
				game.attackers = []
				game.combatRatio = null
				game.combatRoll = null
				game.combatResult = null
				game.retreatingUnit = null
				game.retreatStartHex = null
				game.retreatRemaining = 0
				game.isExtraRetreat = false
				game.retreatingDefenders = null
				game.defenderRetreatCount = null
				game.state = "advance"
			}
			return
		}
		
		const isFriendlyPosition = has_other_friendly_in_hex(hex, unit)
		
		// 校验目标格是否在当前可撤退列表中（防客户端构造非法坐标）
		const validHexes = get_valid_retreat_hexes_with_path(unit.hex, game.retreatStartHex, unit, game.retreatRemaining, game.isExtraRetreat)
		if (!validHexes.includes(hex)) {
			log("非法的撤退目标")
			return
		}
		
		if (isFriendlyPosition && !can_stack(hex, unit)) {
			if (game.retreatRemaining === 1) {
				// 满员友军格需要额外撤退 1 格（与 can_complete_retreat 一致）
				game.retreatRemaining = 1
				game.isExtraRetreat = true
				log(`${unit.name} 撤到友军位置，需再撤 1 格`)
			} else {
				game.retreatRemaining--
			}
		} else {
			game.retreatRemaining--
		}
		
		unit.hex = hex
		
		// 更新城市控制状态（撤退路径上的城市）
		update_city_control_for_hex(hex)
		
		// 检查铁路突入（只记录苏军单位）
		record_railway_occupation(hex, unit)
		
		if (game.retreatRemaining <= 0) {
			console.log("=== retreat completed ===")
			console.log("retreatRemaining:", game.retreatRemaining)
			
			unit.disorganized = true
			log(`${unit.name} 撤退完成`)
			
			// 从retreatingDefenders中移除当前单位
			if (game.retreatingDefenders) {
				const idx = game.retreatingDefenders.indexOf(unit.id)
				if (idx >= 0) {
					game.retreatingDefenders.splice(idx, 1)
				}
			}
			
			const remainingDefenders = game.retreatingDefenders ? game.retreatingDefenders.filter(id => find_unit(id)) : []
			
			if (remainingDefenders.length > 0) {
				game.retreatingUnit = remainingDefenders[0]
				game.retreatingDefenders = remainingDefenders
				game.retreatRemaining = game.defenderRetreatCount || 1
				game.isExtraRetreat = false
				states.defender_retreat.prompt()
			} else {
				// 先保存攻击目标和攻击者
				const advanceTarget = game.attackTarget
				const advanceAttackers = [...game.attackers]
				
				// 然后清理战斗相关状态
				game.attackTarget = null
				game.attackers = []
				game.combatRatio = null
				game.combatRoll = null
				game.combatResult = null
				game.retreatingUnit = null
				game.retreatStartHex = null
				game.retreatRemaining = 0
				game.isExtraRetreat = false
				game.retreatingDefenders = null
				game.defenderRetreatCount = null
				
				// 设置advance状态
				game.advanceTarget = advanceTarget
				game.advanceAttackers = advanceAttackers
				game.state = "advance"
			}
		}
	}
}

states.advance = {
	inactive: "战后挺进",
	prompt() {
		if (!game.advanceTarget || !game.advanceAttackers || game.advanceAttackers.length === 0) {
			game.state = getCombatState()
			return
		}
		
		view.prompt = "战后挺进: 选择一个攻击单位"
		for (let id of game.advanceAttackers) {
			const unit = find_unit(id)
			if (unit) {
				gen_action("advance_unit", id)
			}
		}
		
		gen_action("skip_advance", "不挺进")
	},
	advance_unit(id) {
		push_undo()
		const unit = find_unit(id)
		if (!unit) return
		
		const originalHex = unit.hex  // 保存原始位置，用于超堆叠时恢复
		
		// 检查目标格子是否有敌方算子
		if (has_enemy_in_hex(game.advanceTarget, unit)) {
			log(`${unit.name} 无法推进到 ${game.advanceTarget}，存在敌方算子`)
			return
		}
		

		
		unit.hex = game.advanceTarget
		
		// 更新城市控制状态（挺进路径上的城市）
		update_city_control_for_hex(game.advanceTarget)
		
		// 检查铁路突入
		record_railway_occupation(game.advanceTarget, unit)
		
		log(`${unit.name} 战后挺进到战斗格`)
		
		if (is_tank(unit) && !is_ezoc(game.advanceTarget, unit)) {
			view.prompt = "坦克可以选择继续推进第2格"
			game.pendingAdvanceUnit = id
			game.state = "advance_second"
			return
		}
		
		unit.moved = true
		
		const idx = game.advanceAttackers.indexOf(id)
		if (idx >= 0) game.advanceAttackers.splice(idx, 1)
		
		if (game.advanceAttackers.length === 0) {
			// 所有攻击者都已挺进，检查是否有超堆叠
			const overstackedHexes = check_overstacking()
			if (overstackedHexes.length > 0) {
				// 存在超堆叠，恢复当前单位到原始位置并重新加入advanceAttackers数组
				unit.hex = originalHex
				game.advanceAttackers.push(id)
				
				// 记录超堆叠信息
				for (let overstack of overstackedHexes) {
					log(`${overstack.side === GERMAN ? "德军" : "苏军"} 格子 ${overstack.hex} 超堆叠: ${overstack.count} 个单位 (上限: ${overstack.limit})`)
				}
				log("战后挺进阶段: 存在超堆叠，请调整单位位置后重新选择挺进")
				
				states.advance.prompt()
				return
			}
			
			// 没有超堆叠，正常结束挺进阶段
			game.attackTarget = null
			game.attackers = []
			game.advanceTarget = null
			game.combatRatio = null
			game.combatRoll = null
			game.combatResult = null
			game.retreatingUnit = null
			game.retreatStartHex = null
			game.retreatRemaining = 0
			game.pendingAdvanceUnit = null
			game.state = getCombatState()
		} else {
			states.advance.prompt()
		}
	},
	skip_advance() {
		push_undo()
		
		// 检查是否有超堆叠
		const overstackedHexes = check_overstacking()
		if (overstackedHexes.length > 0) {
			// 记录超堆叠信息
			for (let overstack of overstackedHexes) {
				log(`${overstack.side === GERMAN ? "德军" : "苏军"} 格子 ${overstack.hex} 超堆叠: ${overstack.count} 个单位 (上限: ${overstack.limit})`)
			}
			log("战后挺进阶段: 存在超堆叠，请调整单位位置后重新选择挺进或不挺进")
			return  // 保持当前状态，不进入战斗阶段
		}
		
		game.attackTarget = null
		game.attackers = []
		game.advanceTarget = null
		game.advanceAttackers = []
		game.combatRatio = null
		game.combatRoll = null
		game.combatResult = null
		game.retreatingUnit = null
		game.retreatStartHex = null
		game.retreatRemaining = 0
		game.pendingAdvanceUnit = null
		
		game.state = getCombatState()
	}
}

states.advance_second = {
	inactive: "战后第2格挺进",
	prompt() {
		if (!game.pendingAdvanceUnit) {
			game.state = "advance"
			states.advance.prompt()
			return
		}
		
		const unit = find_unit(game.pendingAdvanceUnit)
		if (!unit) {
			game.state = "advance"
			states.advance.prompt()
			return
		}
		
		view.prompt = "坦克可以选择继续推进第2格"
		const neighbors = get_hex_neighbors(game.advanceTarget)
		for (let hex of neighbors) {
			// 检查是否有敌方算子
			if (has_enemy_in_hex(hex, unit)) {
				continue  // 存在敌方算子，跳过这个格子
			}
				gen_action("advance_second", hex)
		}
		gen_action("skip_second", "停止挺进")
	},
	advance_second(hex) {
		push_undo()
		const unit = find_unit(game.pendingAdvanceUnit)
		if (!unit) return
		
		const originalHex = unit.hex  // 保存原始位置，用于超堆叠时恢复
		
		// 检查目标格子是否有敌方算子
		if (has_enemy_in_hex(hex, unit)) {
			log(`无法推进到 ${hex}，存在敌方算子`)
			return
		}
		
		unit.hex = hex
		
		// 更新城市控制状态（挺进第2格的城市）
		update_city_control_for_hex(hex)
		
		// 检查铁路突入
		record_railway_occupation(hex, unit)
		
		unit.moved = true
		log(`${unit.name} 战后挺进第2格到 ${hex}`)
		
		const id = game.pendingAdvanceUnit
		const idx = game.advanceAttackers.indexOf(id)
		if (idx >= 0) game.advanceAttackers.splice(idx, 1)
		
		if (game.advanceAttackers.length === 0) {
			// 所有攻击者都已挺进，检查是否有超堆叠
			const overstackedHexes = check_overstacking()
			if (overstackedHexes.length > 0) {
				// 存在超堆叠，恢复当前单位到原始位置并重新加入advanceAttackers数组
				unit.hex = originalHex
				game.advanceAttackers.push(id)
				
				// 记录超堆叠信息
				for (let overstack of overstackedHexes) {
					log(`${overstack.side === GERMAN ? "德军" : "苏军"} 格子 ${overstack.hex} 超堆叠: ${overstack.count} 个单位 (上限: ${overstack.limit})`)
				}
				log("战后挺进阶段: 存在超堆叠，请调整单位位置后重新选择挺进")
				
				states.advance.prompt()
				return
			}
			
			// 没有超堆叠，正常结束挺进阶段
			game.attackTarget = null
			game.attackers = []
			game.advanceTarget = null
			game.combatRatio = null
			game.combatRoll = null
			game.combatResult = null
			game.retreatingUnit = null
			game.retreatStartHex = null
			game.retreatRemaining = 0
			game.pendingAdvanceUnit = null
			game.state = getCombatState()
		} else {
			game.state = "advance"
			states.advance.prompt()
		}
	},
	skip_second() {
		push_undo()
		
		// 检查是否有超堆叠
		const overstackedHexes = check_overstacking()
		if (overstackedHexes.length > 0) {
			// 记录超堆叠信息
			for (let overstack of overstackedHexes) {
				log(`${overstack.side === GERMAN ? "德军" : "苏军"} 格子 ${overstack.hex} 超堆叠: ${overstack.count} 个单位 (上限: ${overstack.limit})`)
			}
			log("战后挺进阶段: 存在超堆叠，请调整单位位置后重新选择挺进或不挺进")
			return  // 保持当前状态，不进入战斗阶段
		}
		
		const unit = find_unit(game.pendingAdvanceUnit)
		if (unit) {
			unit.moved = true
		}
		
		const id = game.pendingAdvanceUnit
		const idx = game.advanceAttackers.indexOf(id)
		if (idx >= 0) game.advanceAttackers.splice(idx, 1)
		
		if (game.advanceAttackers.length === 0) {
			game.attackTarget = null
			game.attackers = []
			game.advanceTarget = null
			game.combatRatio = null
			game.combatRoll = null
			game.combatResult = null
			game.retreatingUnit = null
			game.retreatStartHex = null
			game.retreatRemaining = 0
			game.pendingAdvanceUnit = null
			game.state = getCombatState()
		} else {
			game.state = "advance"
			states.advance.prompt()
		}
	}
}

states.ex_select = {
	inactive: "选择被消灭单位",
	prompt() {
		const selectingAttacker = game.exSelectingSide === "attacker"
		
		if (selectingAttacker) {
			view.prompt = "EX结果：选择要消灭的攻击方单位"
			for (let id of game.attackers) {
				gen_action("ex_kill", id)
			}
		} else {
			view.prompt = "EX结果：选择要消灭的防守方单位"
			const defenders = find_all_units_in_hex(game.attackTarget)
			for (let defender of defenders) {
				gen_action("ex_kill", defender.id)
			}
		}
	},
	ex_kill(unitId) {
		const unit = find_unit(unitId)
		if (unit) {
			log(`${unit.name} 被消灭!`)
			score_kill(unit)
			record_kill(unit)
			const idx = game.units.indexOf(unit)
			game.units.splice(idx, 1)
		}
		
		if (game.exSelectingSide === "attacker") {
			game.exSelectingSide = "defender"
		} else {
			finishEx()
		}
	}
}

function finishEx() {
	game.attackTarget = null
	game.attackers = []
	game.combatRatio = null
	game.combatRoll = null
	game.combatResult = null
	game.exSelectingSide = null
	
	game.state = getCombatState()
}

states.attacker_retreat = {
	inactive: "攻击者撤退",
	prompt() {
		if (!game.retreatingAttackers || game.currentRetreatingAttacker >= game.retreatingAttackers.length) {
			game.retreatingAttackers = null
			game.currentRetreatingAttacker = 0
			game.attackerRetreatStartHexes = null
			game.attackerRetreatRemaining = null
			game.attackerIsExtraRetreat = null
			game.attackTarget = null
			game.attackers = []
			game.combatRatio = null
			game.combatRoll = null
			game.combatResult = null
			game.state = getCombatState()
			return
		}
		
		const unitId = game.retreatingAttackers[game.currentRetreatingAttacker]
		const unit = find_unit(unitId)

		if (!unit) {
			game.currentRetreatingAttacker++
			states.attacker_retreat.prompt()
			return
		}

		// 防御：这三个 map 可能为 null（某些战斗路径未重新初始化），惰性重建
		game.attackerRetreatStartHexes = game.attackerRetreatStartHexes || {}
		game.attackerRetreatRemaining = game.attackerRetreatRemaining || {}
		game.attackerIsExtraRetreat = game.attackerIsExtraRetreat || {}

		// 使用保存的初始位置计算撤退方向
		const startHex = game.attackerRetreatStartHexes[unitId]
		const remaining = game.attackerRetreatRemaining[unitId] || 1
		const isExtraRetreat = game.attackerIsExtraRetreat[unitId] || false
		
		// 检查是否能完成完整的撤退
		const canRetreat = can_complete_retreat(unit.hex, startHex, unit, remaining, isExtraRetreat)
		
		if (!canRetreat) {
			const idx = game.units.indexOf(unit)
			game.units.splice(idx, 1)
			log(`${unit.name} 无法撤退，被消灭!`)
			score_kill(unit)
			record_kill(unit)
			game.currentRetreatingAttacker++
			states.attacker_retreat.prompt()
			return
		}
		
		const retreatHexes = get_valid_retreat_hexes_with_path(unit.hex, startHex, unit, remaining, isExtraRetreat)
		view.prompt = `${unit.name} 撤退 (剩余 ${remaining} 格): 选择撤退目标格`
		for (let hex of retreatHexes) {
			gen_action("retreat_to", hex)
		}
	},
	retreat_to(hex) {
		if (!game.retreatingAttackers) {
			console.log("[AR retreat_to] game.retreatingAttackers 为空，跳过");
			return
		}
		
		const unitId = game.retreatingAttackers[game.currentRetreatingAttacker]
		const unit = find_unit(unitId)
		if (unit) {
			// 防御：这三个 map 可能为 null，惰性重建
			game.attackerRetreatStartHexes = game.attackerRetreatStartHexes || {}
			game.attackerRetreatRemaining = game.attackerRetreatRemaining || {}
			game.attackerIsExtraRetreat = game.attackerIsExtraRetreat || {}
			// 校验目标格是否在当前可撤退列表中（防客户端构造非法坐标）
			const startHex = game.attackerRetreatStartHexes[unitId]
			const remaining = game.attackerRetreatRemaining[unitId] || 1
			const extra = game.attackerIsExtraRetreat[unitId] || false
			const validHexes = get_valid_retreat_hexes_with_path(unit.hex, startHex, unit, remaining, extra)
			if (!validHexes.includes(hex)) {
				log("非法的撤退目标")
				return
			}
			
			push_undo()
			
			// 检查是否撤退到敌军控制区（EZOC）（防御性检查，正常路径已排除 EZOC 格）
			if (is_ezoc(hex, unit)) {
				const idx = game.units.indexOf(unit)
				game.units.splice(idx, 1)
				log(`${unit.name} 撤退到敌军控制区，被消灭!`)
				score_kill(unit)
				record_kill(unit)
				game.currentRetreatingAttacker++
				states.attacker_retreat.prompt()
				return
			}
			
			const isFriendlyPosition = has_other_friendly_in_hex(hex, unit)
			
			// 确保撤退剩余步数已初始化
			if (game.attackerRetreatRemaining[unitId] === undefined) {
				game.attackerRetreatRemaining[unitId] = 1
			}
			if (game.attackerIsExtraRetreat[unitId] === undefined) {
				game.attackerIsExtraRetreat[unitId] = false
			}
			
			if (isFriendlyPosition && !can_stack(hex, unit)) {
				if (game.attackerRetreatRemaining[unitId] === 1) {
					// 满员友军格需要额外撤退 1 格（与 can_complete_retreat 一致）
					game.attackerRetreatRemaining[unitId] = 1
					game.attackerIsExtraRetreat[unitId] = true
					log(`${unit.name} 撤到友军位置，需再撤 1 格`)
				} else {
					game.attackerRetreatRemaining[unitId]--
				}
			} else {
				game.attackerRetreatRemaining[unitId]--
			}
			
			unit.hex = hex
			
			// 更新城市控制状态（撤退路径上的城市）
			update_city_control_for_hex(hex)
			
			// 检查铁路突入（只记录苏军单位）
			record_railway_occupation(hex, unit)
			
			if (game.attackerRetreatRemaining[unitId] <= 0) {
				unit.disorganized = true
				log(`${unit.name} 撤退完成`)
				game.currentRetreatingAttacker++
			}
		} else {
			console.log(`[AR retreat_to] 找不到单位 ${unitId}，跳到下一个`);
			game.currentRetreatingAttacker++
			states.attacker_retreat.prompt()
			return
		}
		
		if (game.currentRetreatingAttacker >= game.retreatingAttackers.length) {
			game.retreatingAttackers = null
			game.currentRetreatingAttacker = 0
			game.attackerRetreatStartHexes = null
			game.attackerRetreatRemaining = null
			game.attackerIsExtraRetreat = null
			game.attackTarget = null
			game.attackers = []
			game.combatRatio = null
			game.combatRoll = null
			game.combatResult = null
			
			// AR（进攻方撤退）后不应有挺进，直接返回战斗状态
			game.state = getCombatState()
		}
	}
}

states.game_over = {
	prompt() {
		view.prompt = game.victory
	},
}

exports.is_ezoc = is_ezoc
exports.get_hex_neighbors = get_hex_neighbors
exports.get_terrain = get_terrain

