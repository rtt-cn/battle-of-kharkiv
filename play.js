"use strict"

/* global view, player, send_action, action_button */

const RAILWAY_ORANGE_HEXES = [
	'1636', '1637', '1730', '1731', '1732', '1733', '1734', '1735',
	'1830', '1929', '1928', '2026', '2027', '2028', '2120', '2121',
	'2122', '2123', '2124', '2125', '2019', '2020', '2118', '2218',
	'2317', '2417', '2516'
]

const RAILWAY_YELLOW_HEXES = [
	'2215', '2216', '2217', '2218', '2312', '2313', '2314', '2412', '2511'
]

let mapData = null
let unitsData = null
let hexElements = {}
let unitElements = {}
let mapImage = null
let coordToTileMap = null
let mapRendered = false
let middleClickAlertSetupDone = false
let lastAlertTimestamp = 0
let unitsHidden = false
let alertMode = false

console.log("=== play.js 已加载 (版本: 2026-03-09-v3) ===");

let ui = {
	german_score: document.getElementById("german_score"),
	allied_score: document.getElementById("allied_score"),
	map: document.getElementById("map"),
	prompt: document.getElementById("prompt"),
	log: document.getElementById("log"),
}

function init_dialog_drag() {
	const dialogs = document.querySelectorAll('.dialog')
	dialogs.forEach(dialog => {
		const header = dialog.querySelector('.dialog_header')
		if (!header) return
		
		let isDragging = false
		let offsetX = 0
		let offsetY = 0
		
		// 鼠标事件（桌面端）
		header.addEventListener('mousedown', (e) => {
			isDragging = true
			const rect = dialog.getBoundingClientRect()
			offsetX = e.clientX - rect.left
			offsetY = e.clientY - rect.top
			dialog.style.transform = 'none'
			dialog.style.left = rect.left + 'px'
			dialog.style.top = rect.top + 'px'
		})
		
		document.addEventListener('mousemove', (e) => {
			if (!isDragging) return
			dialog.style.left = (e.clientX - offsetX) + 'px'
			dialog.style.top = (e.clientY - offsetY) + 'px'
		})
		
		document.addEventListener('mouseup', () => {
			isDragging = false
		})
		
		// 触摸事件（移动端）
		header.addEventListener('touchstart', (e) => {
			if (e.touches.length !== 1) return
			isDragging = true
			const touch = e.touches[0]
			const rect = dialog.getBoundingClientRect()
			offsetX = touch.clientX - rect.left
			offsetY = touch.clientY - rect.top
			dialog.style.transform = 'none'
			dialog.style.left = rect.left + 'px'
			dialog.style.top = rect.top + 'px'
		}, { passive: false })
		
		document.addEventListener('touchmove', (e) => {
			if (!isDragging) return
			e.preventDefault()
			const touch = e.touches[0]
			dialog.style.left = (touch.clientX - offsetX) + 'px'
			dialog.style.top = (touch.clientY - offsetY) + 'px'
		}, { passive: false })
		
		document.addEventListener('touchend', () => {
			isDragging = false
		})
	})
}

document.addEventListener('DOMContentLoaded', init_dialog_drag)

function translateResult(result) {
	if (result === "DE") return "防御者消灭"
	if (result === "AE") return "攻击者消灭"
	if (result === "AR") return "攻击者撤退"
	if (result.startsWith("DR")) {
		const count = result.substring(2) || "1"
		return `防御者撤退 ${count} 格`
	}
	return result
}

function on_init() {
	loadGameData()
	if (typeof drag_element_with_mouse === 'function') {
		drag_element_with_mouse("#crt_dialog", "#crt_dialog .dialog_header")
	}
}

function buildCoordMap() {
	if (!mapData || coordToTileMap) return
	coordToTileMap = new Map()
	for (let tile of mapData.tiles) {
		const coord = tile.coordID || tile.displayCoord
		if (coord) {
			coordToTileMap.set(coord, tile)
		}
	}
}

function loadGameData(renderMapAfterLoad = true) {
	Promise.all([
		fetch('chengpin.json').then(r => r.json()),
		fetch('units.json').then(r => r.json())
	])
	.then(([map, units]) => {
		mapData = map
		unitsData = units
		buildCoordMap()
		if (renderMapAfterLoad) {
			renderMap()
		}
		if (view) {
			renderUnits()
			highlightHexes()
			highlightUnits()
			updateCityControlIcons()
		}
	})
	.catch(error => {
		console.error('Error loading game data:', error)
	})
}

function hexToPixel(q, r, radius, offX, offY) {
	const sqrt3 = Math.sqrt(3)
	const x = radius * sqrt3 * (q + r / 2) + offX
	const y = radius * 1.5 * r + offY
	return { x, y }
}

function getHexCorners(q, r, radius, offX, offY) {
	const center = hexToPixel(q, r, radius, offX, offY)
	const corners = []
	for (let i = 0; i < 6; i++) {
		const angle = Math.PI / 180 * (60 * i - 30)
		corners.push({
			x: center.x + radius * Math.cos(angle),
			y: center.y + radius * Math.sin(angle)
		})
	}
	return corners
}

function coordToHex(coord) {
	if (!coordToTileMap) return null
	const tile = coordToTileMap.get(coord)
	if (tile) {
		return { q: tile.q, r: tile.r }
	}
	return null
}

function renderMap() {
	if (!mapData || !ui.map) return
	if (mapRendered) return

	mapRendered = true
	
	// Clear previous content
	ui.map.innerHTML = ''
	hexElements = {}

	const { baseRadius: hexRadius, gOffX, gOffY, tiles } = mapData

	mapImage = document.createElement('img')
	mapImage.src = 'images/map50.png?t=' + Date.now()
	mapImage.style.display = 'block'
	mapImage.onload = function() {
		ui.map.style.width = mapImage.naturalWidth + 'px'
		ui.map.style.height = mapImage.naturalHeight + 'px'
		const mapwrap = document.getElementById('mapwrap')
		if (mapwrap) {
			mapwrap.style.width = mapImage.naturalWidth + 'px'
			mapwrap.style.height = mapImage.naturalHeight + 'px'
		}
		if (typeof update_zoom === 'function') {
			update_zoom()
		}
	}
	mapImage.onerror = function() {
		console.error('Failed to load map image:', mapImage.src)
	}
	ui.map.appendChild(mapImage)

	const grid = document.createElement('div')
	grid.className = 'hex-grid'

	const hexWidth = hexRadius * Math.sqrt(3)
	const hexHeight = hexRadius * 2

	tiles.forEach(tile => {
		const { q, r, coordID, displayCoord } = tile
		const pos = hexToPixel(q, r, hexRadius, gOffX, gOffY)
		
		// 使用与rules.js相同的坐标逻辑
		const cityCoord = displayCoord || coordID

		const hex = document.createElement('div')
		hex.className = 'hex'
		hex.dataset.q = q
		hex.dataset.r = r
		hex.dataset.coord = cityCoord

		hex.style.width = hexWidth + 'px'
		hex.style.height = hexHeight + 'px'
		hex.style.left = (pos.x - hexWidth / 2) + 'px'
		hex.style.top = (pos.y - hexHeight / 2) + 'px'

		// 使用与rules.js初始化相同的逻辑获取layers
		const tileLayers = tile.layers || (tile.data && tile.data.layers) || []
		
		/* 地形类（测试用，暂时注释掉）
		if (tileLayers.includes('forest')) {
			hex.classList.add('terrain-forest')
		} else if (tileLayers.includes('mountain')) {
			hex.classList.add('terrain-mountain')
		} else if (tileLayers.includes('urban')) {
			hex.classList.add('terrain-urban')
		} else if (tileLayers.includes('water')) {
			hex.classList.add('terrain-water')
		} else if (tileLayers.includes('sea')) {
			hex.classList.add('terrain-sea')
		}
		*/

		if (tileLayers.includes('city')) {
			// hex.classList.add('has-city') // 不显示城市背景，只显示控制标记
			
			// 创建城市控制图标容器
			const controlIcon = document.createElement('div')
			controlIcon.className = 'city-control-icon'
			controlIcon.dataset.coord = cityCoord
			hex.appendChild(controlIcon)
		}

		// 检查是否是铁路格子（橙色或黄色铁路）
		const isOrangeRailway = RAILWAY_ORANGE_HEXES.includes(cityCoord)
		const isYellowRailway = RAILWAY_YELLOW_HEXES.includes(cityCoord)
		if (isOrangeRailway || isYellowRailway) {
			// 检查是否已经存在控制图标（可能也是城市）
			const existingIcon = hex.querySelector('.city-control-icon')
			if (!existingIcon) {
				// 创建铁路控制图标容器
				const controlIcon = document.createElement('div')
				controlIcon.className = 'city-control-icon railway-control-icon'
				controlIcon.dataset.coord = cityCoord
				hex.appendChild(controlIcon)
			}
		}

		/* 铁路（测试用，暂时注释掉）
		if (tileLayers.includes('railway')) {
			hex.classList.add('has-railway')
		}
		*/

		// 添加点击和触摸事件支持
		hex.addEventListener('click', () => onHexClick(q, r, coordID))
		
		// 移动端触摸事件优化
		let touchHandled = false
		hex.addEventListener('touchstart', (e) => {
			touchHandled = false
			hex.classList.add('touch-active')
		}, { passive: true })
		
		hex.addEventListener('touchmove', (e) => {
			touchHandled = true
			hex.classList.remove('touch-active')
		}, { passive: true })
		
		hex.addEventListener('touchend', (e) => {
			hex.classList.remove('touch-active')
			if (!touchHandled && e.touches.length === 0) {
				// 延迟执行以避免与click事件冲突
				setTimeout(() => {
					onHexClick(q, r, coordID)
				}, 50)
			}
		}, { passive: true })

		grid.appendChild(hex)
		hexElements[`${q},${r}`] = hex
	})

	const edges = mapData.edges || []
	if (edges.length > 0) {
		// 河流突出显示（暂时禁用）
		/*
		const edgeLayer = document.createElement('div')
		edgeLayer.className = 'edge-layer'
		edgeLayer.style.position = 'absolute'
		edgeLayer.style.top = '0'
		edgeLayer.style.left = '0'
		edgeLayer.style.width = '100%'
		edgeLayer.style.height = '100%'
		edgeLayer.style.pointerEvents = 'none'
		edgeLayer.style.zIndex = '5'

		const hexWidth = hexRadius * Math.sqrt(3)
		const hexHeight = hexRadius * 2

		edges.forEach(edge => {
			if (!edge || edge.length < 2) return
			const [hexPair, edgeType] = edge
			if (edgeType !== 'small-river' && edgeType !== 'big-river') return

			const [hex1, hex2] = hexPair.split('|')
			const [q1, r1] = hex1.split(',').map(Number)
			const [q2, r2] = hex2.split(',').map(Number)

			const c1 = hexToPixel(q1, r1, hexRadius, gOffX, gOffY)
			const c2 = hexToPixel(q2, r2, hexRadius, gOffX, gOffY)

			const midX = (c1.x + c2.x) / 2
			const midY = (c1.y + c2.y) / 2

			const dx = c2.x - c1.x
			const dy = c2.y - c1.y
			const len = Math.sqrt(dx*dx + dy*dy)
			const nx = -dy / len
			const ny = dx / len

			const edgeLen = hexRadius * Math.sqrt(3)
			const x1 = midX + nx * edgeLen / 2
			const y1 = midY + ny * edgeLen / 2
			const x2 = midX - nx * edgeLen / 2
			const y2 = midY - ny * edgeLen / 2

			const svgNS = "http://www.w3.org/2000/svg"
			const svg = document.createElementNS(svgNS, "svg")
			svg.setAttribute("class", "edge-svg")
			svg.style.position = "absolute"
			svg.style.top = "0"
			svg.style.left = "0"
			svg.style.width = "100%"
			svg.style.height = "100%"
			svg.style.pointerEvents = "none"
			svg.style.zIndex = "4"

			const line = document.createElementNS(svgNS, "line")
			line.setAttribute("x1", x1)
			line.setAttribute("y1", y1)
			line.setAttribute("x2", x2)
			line.setAttribute("y2", y2)
			line.setAttribute("stroke", edgeType === 'big-river' ? "#0044aa" : "#0088cc")
			line.setAttribute("stroke-width", edgeType === 'big-river' ? 6 : 4)
			line.setAttribute("stroke-linecap", "round")

			svg.appendChild(line)
			edgeLayer.appendChild(svg)
		})

		ui.map.appendChild(edgeLayer)
		*/
	}

	ui.map.appendChild(grid)
	
	renderEntryZones()
	updateCityControlIcons()
	// setupMiddleClickAlert() // 禁用鼠标中键提醒，改用按钮模式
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

const ENTRY_ZONE_COLORS = {
	german: {
		"A": "rgba(80, 120, 255, 0.6)",   // 深蓝色（冷色调）
		"B": "rgba(0, 180, 100, 0.6)",    // 绿色
		"C": "rgba(140, 80, 255, 0.6)",   // 紫色（冷色调）
		"D": "rgba(0, 180, 220, 0.6)"     // 蓝绿色（冷色调）
	},
	allied: {
		"1Gd": "rgba(255, 220, 0, 0.6)",     // 亮金色（暖色调）
		"Ppv": "rgba(255, 182, 193, 0.6)",   // 粉色（暖色调）
		"6A": "rgba(255, 140, 0, 0.6)",      // 橙色（暖色调）
		"3TA": "rgba(255, 80, 80, 0.6)",     // 红色（暖色调）
		"5TA": "rgba(220, 100, 255, 0.6)",   // 暖紫色（暖色调）
		"3GdA": "rgba(255, 255, 80, 0.6)",   // 黄色（暖色调）
		"40A": "rgba(200, 100, 60, 0.6)"     // 棕色（暖色调）
	}
}

function setupMiddleClickAlert() {
    if (middleClickAlertSetupDone) return;
    if (!ui.map) return;
    
    ui.map.addEventListener('mousedown', function(event) {
        if (event.button === 1) { // 鼠标中键
            event.preventDefault();
            // 寻找被点击的hex元素
            let target = event.target;
            while (target && !target.classList.contains('hex') && target !== ui.map) {
                target = target.parentElement;
            }
            if (target && target.classList.contains('hex') && target.dataset.coord) {
                const coord = target.dataset.coord;
                send_action('alert_opponent', coord);
                console.log(`鼠标中键提醒对手: 坐标 ${coord}`);
            }
        }
    });
    
    middleClickAlertSetupDone = true;
    console.log('鼠标中键提醒功能已启用');
}

let lastProcessedAlertId = 0;
let lastProcessedAlertLogId = 0;

function processOpponentAlert(view) {
    if (!view) {
        return;
    }
    
    let latestAlert = null;
    
    if (view.alert_history && view.alert_history.length > 0) {
        const alerts = view.alert_history;
        latestAlert = alerts[alerts.length - 1];
        console.log(`[ALERT_CLIENT] 从alert_history获取: ID=${latestAlert?.id}, 坐标=${latestAlert?.coord}`);
    } else if (view.log && view.log.length > 0) {
        const alertPattern = /ALERT:(\d+):(\w+):(\w+)/;
        for (let i = view.log.length - 1; i >= 0; i--) {
            const match = view.log[i].match(alertPattern);
            if (match) {
                const logId = parseInt(match[1], 10);
                if (logId > lastProcessedAlertLogId) {
                    lastProcessedAlertLogId = logId;
                    latestAlert = {
                        id: logId,
                        timestamp: logId,
                        from: match[2],
                        coord: match[3]
                    };
                    console.log(`[ALERT_CLIENT] 从log获取: ID=${logId}, 坐标=${latestAlert.coord}`);
                    break;
                }
            }
        }
    }
    
    if (!latestAlert || !latestAlert.coord) {
        return;
    }
    
    if (latestAlert.id && latestAlert.id <= lastProcessedAlertId) {
        return;
    }
    
    if (latestAlert.id) {
        lastProcessedAlertId = latestAlert.id;
    } else if (latestAlert.timestamp) {
        lastProcessedAlertId = latestAlert.timestamp;
    }
    
    const coord = latestAlert.coord;
    const fromPlayer = latestAlert.from;
    const isSender = (fromPlayer === player);
    
    console.log(`[ALERT_CLIENT] 处理提醒: 坐标=${coord}, 发送方=${fromPlayer}, 当前玩家=${player}, 是发送方=${isSender}`);
    
    showAlertMarker(coord, isSender);
    
    console.log(`[ALERT_CLIENT] 准备移动视角: isSender=${isSender}, !isSender=${!isSender}`);
    if (!isSender) {
        console.log(`[ALERT_CLIENT] 正在调用 centerMapOnHex(${coord})`);
        centerMapOnHex(coord);
    }
}

function createAlertMarker(isSender, title) {
    const marker = document.createElement('div');
    marker.className = 'alert-marker';
    marker.style.position = 'absolute';
    marker.style.zIndex = '1000';
    marker.style.pointerEvents = 'none';
    marker.style.width = '30px';
    marker.style.height = '30px';
    marker.style.borderRadius = '50%';
    
    // 根据发送方/接收方设置不同样式
    if (isSender) {
        // 发送方：蓝色确认标记
        marker.style.backgroundColor = 'rgba(0, 100, 255, 0.7)';
        marker.style.border = '3px solid white';
        marker.style.boxShadow = '0 0 10px rgba(0, 100, 255, 0.9)';
        marker.title = `已提醒对手关注坐标 ${title}`;
    } else {
        // 接收方：红色提醒标记
        marker.style.backgroundColor = 'rgba(255, 0, 0, 0.7)';
        marker.style.border = '3px solid white';
        marker.style.boxShadow = '0 0 10px rgba(255, 0, 0, 0.9)';
        marker.title = `对手提醒关注坐标 ${title}`;
    }
    
    // 添加动画
    marker.style.animation = 'alert-pulse 1s infinite';
    
    return marker;
}

function scheduleMarkerRemoval(marker, coord) {
    // 5秒后自动移除
    setTimeout(() => {
        if (marker.parentNode) {
            marker.remove();
            console.log(`提醒标记已移除: 坐标 ${coord}`);
        }
    }, 5000);
}

function showAlertMarker(coord, isSender = false) {

    
    // 方法1：使用格子系统精确显示标记
    if (mapData && hexElements && ui.map) {
        const hexCoord = coordToHex(coord);
        if (hexCoord) {
            const hexEl = hexElements[`${hexCoord.q},${hexCoord.r}`];
            if (hexEl) {
                const marker = createAlertMarker(isSender, `坐标 ${coord}`);
                // 将标记放置在hex的中心 - 作为hex的子元素，相对于hex定位
                marker.style.left = '50%';
                marker.style.top = '50%';
                marker.style.transform = 'translate(-50%, -50%)';
                hexEl.appendChild(marker);
                console.log(`显示提醒标记（精确）: 坐标 ${coord}, 发送方=${isSender}`);
                scheduleMarkerRemoval(marker, coord);
                return;
            }
        }
    }
    
    // 方法2：降级方案 - 在地图中心显示标记
    console.log(`showAlertMarker: 使用降级方案显示标记，坐标 ${coord}`);
    if (!ui.map) {
        console.log(`showAlertMarker: ui.map 为 null，无法显示标记`);
        return;
    }
    
    const marker = createAlertMarker(isSender, `坐标 ${coord}`);
    // 在地图容器中心显示标记
    marker.style.position = 'absolute';
    marker.style.left = '50%';
    marker.style.top = '50%';
    marker.style.transform = 'translate(-50%, -50%)';
    marker.style.zIndex = '1000';
    ui.map.appendChild(marker);
    console.log(`显示提醒标记（降级）: 坐标 ${coord}, 发送方=${isSender}, 位置: 地图中心`);
    scheduleMarkerRemoval(marker, coord);
}
    
    // 检查是否已存在标记，有则移除所有标记
    const existingMarkers = document.querySelectorAll('.alert-marker');
    if (existingMarkers.length > 0) {
        console.log(`移除 ${existingMarkers.length} 个现有提醒标记`);
        existingMarkers.forEach(marker => marker.remove());
}

function centerMapOnHex(coord) {
    if (!mapData || !hexElements) {
        console.log(`centerMapOnHex: mapData 或 hexElements 未加载，无法移动视角到坐标 ${coord}`);
        return;
    }
    const hexCoord = coordToHex(coord);
    if (!hexCoord) {
        console.log(`centerMapOnHex: 无法转换坐标 ${coord} 为 hex`);
        return;
    }
    
    const hexEl = hexElements[`${hexCoord.q},${hexCoord.r}`];
    if (!hexEl) return;
    
    const mapwrap = document.getElementById('mapwrap');
    if (!mapwrap) return;
    
    console.log(`尝试居中地图到坐标 ${coord}, hexEl:`, hexEl);
    
    const map = document.getElementById('map');
    if (map) {
        const hexLeft = hexEl.offsetLeft;
        const hexTop = hexEl.offsetTop;
        
        const viewWidth = window.innerWidth || 800;
        const viewHeight = window.innerHeight || 600;
        
        const targetScrollLeft = hexLeft - viewWidth / 2;
        const targetScrollTop = hexTop - viewHeight / 2;
        
        console.log(`hex pos: left=${hexLeft}, top=${hexTop}`);
        console.log(`目标滚动: left=${targetScrollLeft}, top=${targetScrollTop}`);
        
        // 强制立即滚动，不使用平滑
        mapwrap.scrollLeft = Math.max(0, targetScrollLeft);
        mapwrap.scrollTop = Math.max(0, targetScrollTop);
        
        console.log(`实际滚动: left=${mapwrap.scrollLeft}, top=${mapwrap.scrollTop}`);
        
        return;
    }
    
    console.warn(`无法居中到坐标 ${coord}: 找不到 #map 元素`);
}

function get_entry_zone_color(side, zoneName) {
	const sideColors = ENTRY_ZONE_COLORS[side.toLowerCase()]
	if (!sideColors) return null
	return sideColors[zoneName] || null
}

function clearEntryZones() {
	for (let key in hexElements) {
		const hexEl = hexElements[key]
		if (hexEl) {
			hexEl.classList.remove('entry-zone', 'entry-zone-german', 'entry-zone-allied')
			hexEl.style.borderColor = ''
			hexEl.style.backgroundColor = ''
			delete hexEl.dataset.entryZone
		}
	}
}

function renderEntryZones() {
	if (!mapData || !ui.map) return
	
	const reinforcementsDialog = document.getElementById("reinforcements_dialog")
	if (reinforcementsDialog && reinforcementsDialog.hidden) {
		clearEntryZones()
		return
	}
	
	const { baseRadius: hexRadius, gOffX, gOffY } = mapData
	
	for (let zoneName in ENTRY_ZONES.german) {
		const hexes = ENTRY_ZONES.german[zoneName]
		const zoneColor = get_entry_zone_color('german', zoneName)
		hexes.forEach(coord => {
			const hexCoord = coordToHex(coord)
			if (hexCoord) {
				const hexEl = hexElements[`${hexCoord.q},${hexCoord.r}`]
				if (hexEl) {
					hexEl.classList.add('entry-zone', 'entry-zone-german')
					hexEl.dataset.entryZone = zoneName
					if (zoneColor) {
						hexEl.style.borderColor = zoneColor
						hexEl.style.backgroundColor = zoneColor.replace('0.6', '0.22')
					}
				}
			}
		})
	}
	
	for (let zoneName in ENTRY_ZONES.allied) {
		const hexes = ENTRY_ZONES.allied[zoneName]
		const zoneColor = get_entry_zone_color('allied', zoneName)
		hexes.forEach(coord => {
			const hexCoord = coordToHex(coord)
			if (hexCoord) {
				const hexEl = hexElements[`${hexCoord.q},${hexCoord.r}`]
				if (hexEl) {
					hexEl.classList.add('entry-zone', 'entry-zone-allied')
					hexEl.dataset.entryZone = zoneName
					if (zoneColor) {
						hexEl.style.borderColor = zoneColor
						hexEl.style.backgroundColor = zoneColor.replace('0.6', '0.22')
					}
				}
			}
		})
	}
}

function renderUnits() {
	if (!view || !view.units) return
	if (!mapData) return

	const { baseRadius: hexRadius, gOffX, gOffY } = mapData
	const hexWidth = hexRadius * Math.sqrt(3)
	const size = hexWidth * 0.6

	const currentUnitIds = new Set(view.units.map(u => u.id))
	for (let id in unitElements) {
		if (!currentUnitIds.has(id)) {
			unitElements[id].remove()
			delete unitElements[id]
		}
	}

	// 按 hex 分组单位
	const hexGroups = {}
	view.units.forEach(unit => {
		if (!hexGroups[unit.hex]) hexGroups[unit.hex] = []
		hexGroups[unit.hex].push(unit)
	})

	// 计算每个 hex 中单位的偏移（纵向排列，以下半部分显示为主）
	function getStackOffset(index, total) {
		if (total <= 1) return { x: 0, y: 0 }
		const spacing = size * 0.5
		// 第一个算子在最下面，最后一个在最上面
		const startOffset = ((total - 1) * spacing) / 2
		return {
			x: 0,
			y: startOffset - index * spacing
		}
	}

	view.units.forEach((unit, unitIndex) => {
		const hexCoord = coordToHex(unit.hex)
		if (!hexCoord) return

		const pos = hexToPixel(hexCoord.q, hexCoord.r, hexRadius, gOffX, gOffY)
		let unitEl = unitElements[unit.id]

		// 获取该 hex 的堆叠信息
		const hexUnits = hexGroups[unit.hex] || []
		const stackIndex = hexUnits.indexOf(unit)
		const offset = getStackOffset(stackIndex, hexUnits.length)

		if (!unitEl) {
			unitEl = document.createElement('div')
			unitEl.className = 'unit ' + (unit.side === 'German' ? 'unit-german' : 'unit-allied')
			unitEl.dataset.id = unit.id
			unitEl.dataset.side = unit.side
			unitEl.style.position = 'absolute'
			unitEl.style.zIndex = '10'
			if (unitsHidden) {
				unitEl.style.display = 'none'
			}

			const img = document.createElement('img')
			img.src = 'images/' + getUnitImage(unit.id)
			img.draggable = false
			img.style.width = '100%'
			img.style.height = '100%'

			const stats = document.createElement('div')
			stats.className = 'unit-stats'
			stats.textContent = `${unit.combat}-${unit.movement}`

			unitEl.appendChild(img)
			unitEl.appendChild(stats)

			unitEl.addEventListener('click', (e) => {
				e.stopPropagation()
				onUnitClick(unit.id)
			})
			
			// 移动端触摸事件优化
			let touchTimer = null
			let touchHandled = false
			
			unitEl.addEventListener('touchstart', (e) => {
				touchHandled = false
				unitEl.classList.add('touch-active')
				
				// 长按检测（用于显示右键菜单）
				touchTimer = setTimeout(() => {
					touchHandled = true
					unitEl.classList.remove('touch-active')
					const state = view.unitStates && view.unitStates[unit.id]
					if (state && state.stackCount > 1 && state.hexUnits) {
						showStackPopup(unit.id, state)
					} else {
						showUnitInfo(unit)
					}
				}, 500)
			}, { passive: true })
			
			unitEl.addEventListener('touchmove', (e) => {
				touchHandled = true
				unitEl.classList.remove('touch-active')
				if (touchTimer) {
					clearTimeout(touchTimer)
					touchTimer = null
				}
			}, { passive: true })
			
			unitEl.addEventListener('touchend', (e) => {
				unitEl.classList.remove('touch-active')
				if (touchTimer) {
					clearTimeout(touchTimer)
					touchTimer = null
				}
				if (!touchHandled && e.touches.length === 0) {
					// 延迟执行以避免与click事件冲突
					setTimeout(() => {
						onUnitClick(unit.id)
					}, 50)
				}
			}, { passive: true })
			
			unitEl.addEventListener('contextmenu', (e) => {
				e.preventDefault()
				e.stopPropagation()
				const state = view.unitStates && view.unitStates[unit.id]
				if (state && state.stackCount > 1 && state.hexUnits) {
					showStackPopup(unit.id, state)
				} else {
					showUnitInfo(unit)
				}
			})

			ui.map.appendChild(unitEl)
			unitElements[unit.id] = unitEl
		}

		unitEl.classList.toggle('disorganized', !!unit.disorganized)
		if (unitsHidden) {
			unitEl.style.display = 'none'
		} else {
			unitEl.style.display = ''
		}
		unitEl.style.width = size + 'px'
		unitEl.style.height = size + 'px'
		unitEl.style.left = (pos.x - size / 2 + offset.x) + 'px'
		unitEl.style.top = (pos.y - size / 2 + offset.y) + 'px'
	})
}

let currentStackPopup = null
let currentUnitInfoPopup = null

function showStackPopup(unitId, state) {
	if (currentStackPopup) {
		currentStackPopup.remove()
		currentStackPopup = null
	}
	if (currentUnitInfoPopup) {
		currentUnitInfoPopup.remove()
		currentUnitInfoPopup = null
	}
	
	const unit = view.units.find(u => u.id === unitId)
	if (!unit) return
	
	const hexCoord = coordToHex(unit.hex)
	if (!hexCoord) return
	
	const { baseRadius: hexRadius, gOffX, gOffY } = mapData
	const pos = hexToPixel(hexCoord.q, hexCoord.r, hexRadius, gOffX, gOffY)
	
	const popup = document.createElement('div')
	popup.className = 'stack-popup'
	popup.style.position = 'absolute'
	popup.style.left = pos.x + 'px'
	popup.style.top = (pos.y - 30) + 'px'
	popup.style.transform = 'translateX(-50%)'
	popup.style.zIndex = '100'
	
	const unitIds = state.hexUnits
	unitIds.forEach((uid, idx) => {
		const u = view.units.find(u => u.id === uid)
		if (!u) return
		
		const item = document.createElement('div')
		item.className = 'stack-popup-item'
		item.style.display = 'flex'
		item.style.alignItems = 'center'
		item.style.gap = '8px'
		item.style.padding = '4px 8px'
		item.style.background = u.side === 'German' ? '#555' : '#446644'
		item.style.color = 'white'
		item.style.borderRadius = '4px'
		item.style.marginBottom = '4px'
		item.style.cursor = 'pointer'
		item.style.fontSize = '12px'
		
		const img = document.createElement('img')
		img.src = 'images/' + getUnitImage(uid)
		img.style.width = '30px'
		img.style.height = '30px'
		
		const info = document.createElement('span')
		info.textContent = `${u.name} (${u.combat}-${u.movement})`
		
		item.appendChild(img)
		item.appendChild(info)
		popup.appendChild(item)
	})
	
	ui.map.appendChild(popup)
	currentStackPopup = popup
	
	document.addEventListener('click', function closePopup(e) {
		if (!popup.contains(e.target)) {
			popup.remove()
			currentStackPopup = null
			document.removeEventListener('click', closePopup)
		}
	})
}

function showUnitInfo(unit) {
	if (currentUnitInfoPopup) {
		currentUnitInfoPopup.remove()
		currentUnitInfoPopup = null
	}
	if (currentStackPopup) {
		currentStackPopup.remove()
		currentStackPopup = null
	}
	
	const hexCoord = coordToHex(unit.hex)
	if (!hexCoord) return
	
	const { baseRadius: hexRadius, gOffX, gOffY } = mapData
	const pos = hexToPixel(hexCoord.q, hexCoord.r, hexRadius, gOffX, gOffY)
	
	const popup = document.createElement('div')
	popup.className = 'unit-info-popup'
	popup.style.position = 'absolute'
	popup.style.left = pos.x + 'px'
	popup.style.top = (pos.y - 40) + 'px'
	popup.style.transform = 'translateX(-50%)'
	popup.style.zIndex = '100'
	popup.style.background = 'rgba(0, 0, 0, 0.85)'
	popup.style.borderRadius = '8px'
	popup.style.padding = '10px'
	popup.style.color = 'white'
	popup.style.fontSize = '12px'
	popup.style.minWidth = '120px'
	popup.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.5)'
	
	const state = view.unitStates && view.unitStates[unit.id]
	
	popup.innerHTML = `
		<div style="font-weight: bold; margin-bottom: 5px;">${unit.name}</div>
		<div>战斗力: ${unit.combat}</div>
		<div>移动力: ${unit.movement}</div>
		<div>剩余移动: ${state ? state.movementRemaining : unit.movement}</div>
		<div>状态: ${unit.disorganized ? '混乱' : '正常'}</div>
		<div>位置: ${unit.hex}</div>
		${state ? `<div>可移动: ${state.canMove ? '是' : '否'}</div>` : ''}
		${state ? `<div>可攻击: ${state.canAttack ? '是' : '否'}</div>` : ''}
	`
	
	ui.map.appendChild(popup)
	currentUnitInfoPopup = popup
	
	document.addEventListener('click', function closePopup(e) {
		if (!popup.contains(e.target)) {
			popup.remove()
			currentUnitInfoPopup = null
			document.removeEventListener('click', closePopup)
		}
	})
}

function getUnitImage(id) {
	if (!unitsData) return '1-1.jpg'
	
	// Search all arrays for the unit
	if (unitsData.german) {
		const german = unitsData.german.find(u => u.id === id)
		if (german) return german.image
	}
	
	if (unitsData.allied) {
		const allied = unitsData.allied.find(u => u.id === id)
		if (allied) return allied.image
	}
	
	if (unitsData.italian) {
		const italian = unitsData.italian.find(u => u.id === id)
		if (italian) return italian.image
	}
	
	if (unitsData.british) {
		const british = unitsData.british.find(u => u.id === id)
		if (british) return british.image
	}
	
	return '1-1.jpg'
}

function onHexClick(q, r, coord) {
	// 检查是否处于提醒模式
	if (alertMode) {
		console.log(`[ALERT] 准备发送提醒: 坐标=${coord}, 当前玩家=${player}`);
		console.log(`[ALERT] game_cookie:`, game_cookie);
		// 绕过send_action的检查，直接发送
		console.log(`提醒对手: 坐标 ${coord}`);
		send_message("action", ["alert_opponent", coord, game_cookie]);
		console.log(`已发送提醒动作`);
		// 立即显示发送方确认标记
		if (mapData && hexElements) {
			showAlertMarker(coord, true);
			console.log(`已显示发送方确认标记: ${coord}`);
		} else {
			console.log(`地图未加载，无法显示标记: ${coord}`);
		}
		// 保持提醒模式，让用户可以继续提醒其他位置
		return;
	}
	
	if (view && view.actions) {
		if (view.actions.move && Array.isArray(view.actions.move)) {
			for (let moveArg of view.actions.move) {
				const [hex, cost] = moveArg.split(':')
				if (hex === coord) {
					send_action('move', moveArg)
					return
				}
			}
		}
		if (view.actions.target && Array.isArray(view.actions.target) && view.actions.target.includes(coord)) {
			send_action('target', coord)
			return
		}
		if (view.actions.retreat_to && Array.isArray(view.actions.retreat_to) && view.actions.retreat_to.includes(coord)) {
			send_action('retreat_to', coord)
			return
		}
		if (view.actions.advance_second && Array.isArray(view.actions.advance_second)) {
			if (view.actions.advance_second.includes(coord)) {
				send_action('advance_second', coord)
				return
			}
		}
		if (selectedReinforcementUnitIdx >= 0) {
			const pending = view.pending_reinforcements || {}
			const activeSide = view.active
			const currentPending = pending[activeSide.toLowerCase()] || []
			if (selectedReinforcementUnitIdx < currentPending.length) {
				const unit = currentPending[selectedReinforcementUnitIdx]
				if (unit && unit.validHexes && unit.validHexes.includes(coord)) {
					send_action('deploy_reinforcement', unit.id + '_' + coord)
					selectedReinforcementUnitIdx = -1
					return
				}
			}
		}
	}
}

function onUnitClick(id) {
	try {
		if (!view) return
		const actions = view.actions
		if (!actions) return
		
		if (Array.isArray(actions.unit) && actions.unit.includes(id)) {
			send_action('unit', id)
			return
		}
		
		if (Array.isArray(actions.add_attacker) && actions.add_attacker.includes(id)) {
			send_action('add_attacker', id)
			return
		}
		
		if (Array.isArray(actions.advance_unit)) {
			const matched = actions.advance_unit.find(a => a === id || a.startsWith(id + ":"))
			if (matched) {
				send_action('advance_unit', matched)
				return
			}
		}
		
		if (Array.isArray(actions.remove_attacker) && actions.remove_attacker.includes(id)) {
			send_action('remove_attacker', id)
			return
		}
		
		if (Array.isArray(actions.ex_kill) && actions.ex_kill.includes(id)) {
			send_action('ex_kill', id)
			return
		}
		
		// 点击友军算子视为点击该格子（适用于移动、增援、挺进、撤退等）
		const unit = view.units.find(u => u.id === id)
		if (unit) {
			const hex = unit.hex
			
			// 移动操作 - 检查 moveArg 格式为 "hex:cost"
			if (Array.isArray(actions.move)) {
				const matched = actions.move.find(moveArg => {
					const [targetHex] = moveArg.split(":")
					return targetHex === hex
				})
				if (matched) {
					send_action('move', matched)
					return
				}
			}
			
			// 增援操作 - 部署增援
			if (Array.isArray(actions.deploy_reinforcement)) {
				// deploy_reinforcement 的格式是 "unitId_hex"
				const matched = actions.deploy_reinforcement.find(arg => {
					const parts = arg.split("_")
					return parts.length === 2 && parts[1] === hex
				})
				if (matched) {
					send_action('deploy_reinforcement', matched)
					return
				}
			}
			
			// 挺进操作 - 选择挺进目标
			if (Array.isArray(actions.advance_target)) {
				if (actions.advance_target.includes(hex)) {
					send_action('advance_target', hex)
					return
				}
			}
			
			// 第二次挺进操作
			if (Array.isArray(actions.advance_second)) {
				if (actions.advance_second.includes(hex)) {
					send_action('advance_second', hex)
					return
				}
			}
			
			// 撤退操作
			if (Array.isArray(actions.retreat_to)) {
				if (actions.retreat_to.includes(hex)) {
					send_action('retreat_to', hex)
					return
				}
			}
			
			// 目标操作 - 选择攻击目标
			if (Array.isArray(actions.target)) {
				if (actions.target.includes(hex)) {
					send_action('target', hex)
					return
				}
			}
			

		}
	} catch (e) {
		console.error('onUnitClick error:', e)
	}
}

function highlightHexes() {
	if (!view || !mapData) return

	const highlightSet = new Set()
	const targetSet = new Set()
	const retreatSet = new Set()
	const deploySet = new Set()

	if (view.actions) {
		if (view.actions.move && Array.isArray(view.actions.move)) {
			view.actions.move.forEach(moveArg => {
				const [hex] = moveArg.split(':')
				highlightSet.add(hex)
			})
		}

		if (view.actions.target && Array.isArray(view.actions.target)) {
			view.actions.target.forEach(hex => targetSet.add(hex))
		}
		
		if (view.actions.retreat_to && Array.isArray(view.actions.retreat_to)) {
			view.actions.retreat_to.forEach(hex => retreatSet.add(hex))
		}
		
		if (view.actions.advance_target && Array.isArray(view.actions.advance_target)) {
			view.actions.advance_target.forEach(hex => targetSet.add(hex))
		}
		
		if (view.actions.advance_second && Array.isArray(view.actions.advance_second)) {
			view.actions.advance_second.forEach(hex => targetSet.add(hex))
		}
	}
	
	if (selectedReinforcementUnitIdx >= 0) {
		const pending = view.pending_reinforcements || {}
		const activeSide = view.active
		const currentPending = pending[activeSide.toLowerCase()] || []
		if (selectedReinforcementUnitIdx < currentPending.length) {
			const unit = currentPending[selectedReinforcementUnitIdx]
			if (unit && unit.validHexes) {
				unit.validHexes.forEach(hex => deploySet.add(hex))
			}
		}
	}

	for (let key in hexElements) {
		const hexEl = hexElements[key]
		const coord = hexEl.dataset.coord
		hexEl.classList.toggle('highlight', highlightSet.has(coord))
		hexEl.classList.toggle('attack-target', targetSet.has(coord))
		hexEl.classList.toggle('retreat-target', retreatSet.has(coord))
		hexEl.classList.toggle('deploy-target', deploySet.has(coord))
	}
}

function highlightUnits() {
	if (!view || !view.actions) return

	const selectableSet = new Set(view.actions.unit || [])
	const addAttackerSet = new Set(view.actions.add_attacker || [])
	const removeAttackerSet = new Set(view.actions.remove_attacker || [])
	const advanceSet = new Set((view.actions.advance_unit || []).map(a => a.split(":")[0]))

	for (let id in unitElements) {
		const unitEl = unitElements[id]
		const isSelectable = selectableSet.has(id)
		const canAttack = addAttackerSet.has(id) || advanceSet.has(id)
		const isAttacker = removeAttackerSet.has(id)
		
		let canMove = false
		let hasMoved = false
		let hasAttacked = false
		
		if (view.unitStates && view.unitStates[id]) {
			const state = view.unitStates[id]
			canMove = state.canMove
			hasMoved = state.moved
			hasAttacked = state.attacked
		}

		unitEl.classList.toggle('selectable', isSelectable)
		unitEl.classList.toggle('can-attack', canAttack)
		unitEl.classList.toggle('attacker', isAttacker)
		unitEl.classList.toggle('can-move', canMove)
		unitEl.classList.toggle('has-moved', hasMoved)
		unitEl.classList.toggle('attacked', hasAttacked)
	}
}

function on_update() {
	console.log(`=== on_update 被调用 === 玩家: ${player}`);
	if (view) {
		console.log(`[ALERT] alert_history:`, view.alert_history);
		console.log(`[ALERT] game.log 长度:`, view.log ? view.log.length : 0);
		if (view.log && view.log.length > 0) {
			const last3 = view.log.slice(-3);
			console.log(`[ALERT] log最后3条:`, last3);
		}
		processOpponentAlert(view);
		if (view.german_score !== undefined)
			ui.german_score.textContent = view.german_score
		if (view.allied_score !== undefined)
			ui.allied_score.textContent = view.allied_score

		update_victory_dialog()
		update_reinforcements_dialog()
		update_eliminated_dialog()

		if (!mapData) {
			loadGameData()
		} else {
			renderUnits()
			highlightHexes()
			highlightUnits()
		}
		
		// 无论地图是否加载，只要视图存在就更新城市控制图标
		if (view) {
			updateCityControlIcons()
		}

		let roleGerman = document.getElementById("role_German")
		let roleAllied = document.getElementById("role_Allied")

		if (roleGerman)
			roleGerman.classList.toggle("present", player === "German")
		if (roleAllied)
			roleAllied.classList.toggle("present", player === "Allied")

		let turnInfo = document.getElementById("turn_info")
		if (turnInfo && view.turn) {
			let phaseText = ""
			let isAllied = false
			if (view.phase === "allied_move") { phaseText = "苏军移动"; isAllied = true; }
			else if (view.phase === "allied_combat") { phaseText = "苏军战斗"; isAllied = true; }
			else if (view.phase === "german_move") phaseText = "德军移动"
			else if (view.phase === "german_combat") phaseText = "德军战斗"
			turnInfo.innerHTML = `<div class="turn_header">1943年</div><div class="turn_number">第 ${view.turn} 回合</div><div class="turn_date">${view.turn_date}</div><div class="turn_phase">${phaseText}</div>`
			turnInfo.classList.toggle("turn_allied", isAllied)
		}
	}

	const actionsDiv = document.getElementById("actions")
	if (actionsDiv) {
		actionsDiv.replaceChildren()
	}
	
	if (view && view.actions) {
		if (view.active === player) {
			action_button("done", "结束")
		}
	
		if (view.active === player) {
			if (view.actions.roll) {
				action_button("roll", "掷骰进攻")
			}
			if (view.actions.select_all) {
				action_button("select_all", "全选")
			}
			if (view.actions.cancel) {
				action_button("cancel", "取消")
			}
			if (view.actions.finish) {
				action_button("finish", "完成")
			}
			if (view.actions.skip_advance) {
				action_button("skip_advance", "不挺进")
			}
			if (view.actions.skip_second) {
				action_button("skip_second", "停止挺进")
			}
			if (view.actions.end_reinforcement) {
				action_button("end_reinforcement", "结束增援")
			}
		}
		
		// 撤销相关按钮放在最右边，避免误触
		if (view.undo_request_from) {
			action_button("accept_undo", "同意撤销")
			action_button("reject_undo", "拒绝撤销")
		} else if (view.undo_request_pending) {
			const pending = document.createElement("span")
			pending.textContent = "等待对手同意撤销..."
			pending.style.marginLeft = "8px"
			pending.style.fontStyle = "italic"
			actionsDiv.appendChild(pending)
		} else if (view.active === player) {
			action_button("undo", "撤销")
		}
	}
	
	if (view && view.undo_request_pending && view.active !== player) {
		const status = document.getElementById("status")
		if (status) {
			status.textContent = "已发送撤销请求，等待对手同意..."
		}
	}
}

function on_log(text) {
	let p = document.createElement("div")
	p.textContent = text
	return p
}

function toggle_crt() {
	const dialog = document.getElementById("crt_dialog")
	if (dialog) {
		dialog.hidden = !dialog.hidden
		if (!dialog.hidden) {
			centerDialog(dialog)
		}
	}
}

function toggle_victory() {
	const dialog = document.getElementById("victory_dialog")
	if (dialog) {
		dialog.hidden = !dialog.hidden
		if (!dialog.hidden) {
			centerDialog(dialog)
		}
	}
}

function toggle_reinforcements() {
	const dialog = document.getElementById("reinforcements_dialog")
	if (dialog) {
		dialog.hidden = !dialog.hidden
		if (!dialog.hidden) {
			centerDialog(dialog)
		}
		renderEntryZones()
	}
}

let selectedReinforcementUnitIdx = -1

window.select_reinforcement_unit = function(idx) {
	if (!view) return
	
	selectedReinforcementUnitIdx = idx
	
	const pending = view.pending_reinforcements || {}
	const activeSide = view.active
	const currentPending = pending[activeSide.toLowerCase()] || []
	
	if (idx >= 0 && idx < currentPending.length) {
		const unit = currentPending[idx]
		// 发送选择动作到服务器
		send_action('select_reinforcement', unit.id)
	}
	
	highlightHexes()
}

window.end_reinforcement_phase = function() {
	selectedReinforcementUnitIdx = -1
	send_action('end_reinforcement', '')
}

function toggle_eliminated() {
	const dialog = document.getElementById("eliminated_dialog")
	if (dialog) {
		dialog.hidden = !dialog.hidden
		if (!dialog.hidden) {
			centerDialog(dialog)
		}
	}
}

function toggle_units_visibility() {
	unitsHidden = !unitsHidden;
	
	// 更新按钮文本/状态
	const button = document.getElementById("hide_units_button");
	if (button) {
		if (unitsHidden) {
			button.innerHTML = "👁️🚫";
			button.title = "显示单位（当前隐藏）";
		} else {
			button.innerHTML = "👁️";
			button.title = "隐藏单位（查看地形）";
		}
	}
	
	// 隐藏或显示所有单位
	updateUnitsVisibility();
}

function updateUnitsVisibility() {
	// 遍历所有单位元素并设置可见性
	for (let id in unitElements) {
		const unitEl = unitElements[id];
		if (unitEl) {
			if (unitsHidden) {
				unitEl.style.display = 'none';
			} else {
				unitEl.style.display = '';
			}
		}
	}
}

function toggle_alert_mode() {
	alertMode = !alertMode;
	
	console.log(`提醒模式切换: alertMode = ${alertMode}`);
	
	// 确保有alert-mode的CSS样式
	if (!window.alertModeStyleAdded) {
		const style = document.createElement('style');
		style.textContent = `
			body.alert-mode #mapwrap,
			body.alert-mode #map,
			body.alert-mode main,
			body.alert-mode #mapwrap *,
			body.alert-mode #map *,
			body.alert-mode main * {
				cursor: crosshair !important;
			}
			
			/* 激活状态下按钮样式 */
			body.alert-mode #alert_button {
				background-color: rgba(255, 0, 0, 0.2) !important;
				border: 2px solid red !important;
			}
		`;
		document.head.appendChild(style);
		window.alertModeStyleAdded = true;
		console.log("已添加 alert-mode CSS 样式");
	}
	
	// 更新按钮文本/状态
	const button = document.getElementById("alert_button");
	if (button) {
		if (alertMode) {
			button.innerHTML = "🔔⏺️";
			button.title = "提醒模式已激活（点击地图提醒对手）";
			// 添加alert-mode类到body
			document.body.classList.add('alert-mode');
			console.log("已添加 alert-mode 类到 body");
		} else {
			button.innerHTML = "🔔";
			button.title = "提醒对手（点击后点地图）";
			// 移除alert-mode类
			document.body.classList.remove('alert-mode');
			console.log("已移除 alert-mode 类从 body");
		}
	}
}

function centerDialog(dialog) {
	dialog.style.left = '50%'
	dialog.style.top = '50%'
	dialog.style.transform = 'translate(-50%, -50%)'
}

function update_victory_dialog() {
	const content = document.getElementById("victory_content")
	if (!content || !view) return
	
	const germanVP = view.victory_track?.german || 0
	const alliedVP = view.victory_track?.allied || 0
	const germanHistory = view.score_history?.german || []
	const alliedHistory = view.score_history?.allied || []
	
	// 计算分数来源统计
	const germanSources = {}
	const alliedSources = {}
	
	germanHistory.forEach(record => {
		const source = record.source || 'unknown'
		germanSources[source] = (germanSources[source] || 0) + record.points
	})
	
	alliedHistory.forEach(record => {
		const source = record.source || 'unknown'
		alliedSources[source] = (alliedSources[source] || 0) + record.points
	})
	
	// 源类型到中文名称的映射
	const sourceNameMap = {
		'kill_infantry': '消灭步兵',
		'kill_tank': '消灭坦克',
		'city_control': '控制城市',
		'city_breakthrough': '突入城市',
		'city_capture': '占领城市',
		'city_recapture': '夺回城市',
		'railway_breakthrough': '突入铁路'
	}
	
	// 生成分类统计HTML
	function generateSummaryHTML(sources, sideName) {
		const sourceKeys = Object.keys(sources)
		if (sourceKeys.length === 0) {
			return `<div class="summary-empty">暂无分数分类</div>`
		}
		
		// 按分数值排序（绝对值降序）
		const sortedSources = sourceKeys.sort((a, b) => Math.abs(sources[b]) - Math.abs(sources[a]))
		
		// 计算所有分数的绝对值总和（用于百分比计算）
		let absoluteTotal = 0
		sortedSources.forEach(source => {
			absoluteTotal += Math.abs(sources[source])
		})
		
		let html = `<div class="summary-list">`
		
		sortedSources.forEach(source => {
			const points = sources[source]
			const sourceName = sourceNameMap[source] || source || '未知来源'
			const pointsClass = points > 0 ? 'points-positive' : 'points-negative'
			const pointsSign = points > 0 ? '+' : ''
			
			// 计算该来源的绝对值占总绝对值的百分比
			let percent = 0
			if (absoluteTotal > 0) {
				percent = Math.round(Math.abs(points) / absoluteTotal * 100)
			}
			
			html += `
				<div class="summary-item">
					<div class="summary-source">${sourceName}</div>
					<div class="summary-bar">
						<div class="summary-bar-fill ${pointsClass}" style="width: ${Math.min(percent, 100)}%"></div>
					</div>
					<div class="summary-points ${pointsClass}">${pointsSign}${points}</div>
				</div>
			`
		})
		
		html += `</div>`
		return html
	}
	
	// 生成详细历史HTML
	function generateHistoryHTML(history, sideName) {
		if (history.length === 0) {
			return `<div class="history-empty">暂无分数记录</div>`
		}
		
		let html = `<div class="history-list">`
		// 按时间倒序显示最新的记录在前
		const reversedHistory = [...history].reverse()
		reversedHistory.forEach((record, index) => {
			const sourceName = sourceNameMap[record.source] || record.source || '未知来源'
			const pointsClass = record.points > 0 ? 'points-positive' : 'points-negative'
			const pointsSign = record.points > 0 ? '+' : ''
			const turnInfo = record.turn ? `第${record.turn}回合` : ''
			const hexInfo = record.hex ? ` (${record.hex})` : ''
			
			html += `
				<div class="history-item">
					<div class="history-points ${pointsClass}">${pointsSign}${record.points}</div>
					<div class="history-details">
						<div class="history-description">${record.description || sourceName}${hexInfo}</div>
						<div class="history-meta">${sourceName} • ${turnInfo}</div>
					</div>
				</div>
			`
		})
		html += `</div>`
		return html
	}
	
	content.innerHTML = `
		<div class="vp-header">
			<div class="vp-total-row">
				<div class="vp-side vp-german">
					<div class="vp-side-label">德军</div>
					<div class="vp-value">${germanVP}</div>
				</div>
				<div class="vp-side vp-allied">
					<div class="vp-side-label">苏军</div>
					<div class="vp-value">${alliedVP}</div>
				</div>
			</div>
		</div>
		
		<div class="vp-summary">
			<div class="vp-summary-section">
				<h3 class="vp-summary-title">德军分数分类统计</h3>
				${generateSummaryHTML(germanSources, '德军')}
			</div>
			<div class="vp-summary-section">
				<h3 class="vp-summary-title">苏军分数分类统计</h3>
				${generateSummaryHTML(alliedSources, '苏军')}
			</div>
		</div>
		
		<div class="vp-details">
			<div class="vp-detail-section">
				<h3 class="vp-detail-title">德军详细分数记录</h3>
				${generateHistoryHTML(germanHistory, '德军')}
			</div>
			<div class="vp-detail-section">
				<h3 class="vp-detail-title">苏军详细分数记录</h3>
				${generateHistoryHTML(alliedHistory, '苏军')}
			</div>
		</div>
	`
}

function update_reinforcements_dialog() {
	const content = document.getElementById("reinforcements_content")
	if (!content || !view) return
	
	const schedule = view.reinforcements_schedule || {}
	const pending = view.pending_reinforcements || { german: [], allied: [] }
	const currentTurn = view.turn || 1
	
	let activeSide = view.active
	let currentPending = pending[activeSide.toLowerCase()] || []
	
	// 根据服务器选择的增援ID更新客户端选择索引
	if (view.selectedReinforcementId !== undefined && view.selectedReinforcementId !== null) {
		// 在待部署列表中查找匹配的单位
		const index = currentPending.findIndex(u => u.id === view.selectedReinforcementId)
		if (index >= 0) {
			selectedReinforcementUnitIdx = index
		} else {
			selectedReinforcementUnitIdx = -1
		}
	} else {
		// 如果没有服务器选择，保持当前选择或清除
		// selectedReinforcementUnitIdx = -1 // 可选：清除选择
	}
	
	let pendingHtml = ''
	let scheduleHtml = ''
	
	if (currentPending.length > 0) {
		pendingHtml += `<div class="pending-section"><div class="pending-header">待部署 (点击缩略图选择进场区)</div>`
		pendingHtml += `<div class="pending-units">`
		
		currentPending.forEach((u, idx) => {
			const zone = u.zone || '任意'
			const hexes = u.validHexes || []
			const hexList = hexes.slice(0, 5).join(', ') + (hexes.length > 5 ? '...' : '')
			const zoneColor = get_entry_zone_color(activeSide.toLowerCase(), u.zone)
			let styleAttr = ''
			if (zoneColor) {
				const bgColor = zoneColor.replace('0.6', '0.25')
				styleAttr = `style="border-color: ${zoneColor}; background-color: ${bgColor};"`
			}
			
			if (u.image) {
				const selectedClass = idx === selectedReinforcementUnitIdx ? 'selected' : ''
				pendingHtml += `<div class="pending-unit ${selectedClass}" onclick="window.select_reinforcement_unit(${idx});" data-idx="${idx}" title="${u.name} - 进场区: ${zone} 可选: ${hexList}" ${styleAttr}>
					<img src="images/${u.image}" class="unit-thumb-pending" alt="${u.name}">
					<span class="unit-name-pending">${u.name}</span>
				</div>`
			} else {
				const selectedClass = idx === selectedReinforcementUnitIdx ? 'selected' : ''
				pendingHtml += `<div class="pending-unit ${selectedClass}" onclick="window.select_reinforcement_unit(${idx});" data-idx="${idx}" title="${u.name} - 进场区: ${zone}" ${styleAttr}>
					<span class="unit-name-only">${u.name}</span>
				</div>`
			}
		})
		
		pendingHtml += `</div>`
		pendingHtml += `</div>`
	}
	
	scheduleHtml += `<div class="schedule-section"><div class="schedule-header">增援时间表</div>`
	
	for (let turn = 1; turn <= 8; turn++) {
		const turnData = schedule[turn] || { german: [], allied: [] }
		const germanUnits = turnData.german || []
		const alliedUnits = turnData.allied || []
		const isCurrentTurn = turn === currentTurn
		
		scheduleHtml += `
			<div class="turn-section ${isCurrentTurn ? 'current-turn' : ''}">
				<div class="turn-header">第 ${turn} 回合${isCurrentTurn ? ' (当前)' : ''}</div>
				<div class="turn-body">
		`
		if (germanUnits.length > 0) {
			scheduleHtml += `<div class="side-row"><span class="side-label german-label">德军:</span><div class="zone-groups">`
			
			const germanByZone = {}
			germanUnits.forEach(u => {
				const zone = u.zone || u.entryZone || '未知'
				if (!germanByZone[zone]) {
					germanByZone[zone] = []
				}
				germanByZone[zone].push(u)
			})
			
			for (const zone in germanByZone) {
				const zoneUnits = germanByZone[zone]
				const zoneColor = get_entry_zone_color('german', zone)
				let zoneStyle = ''
				if (zoneColor) {
					const borderColor = zoneColor
					const bgColor = zoneColor.replace('0.6', '0.17')
					zoneStyle = `style="border-color: ${borderColor}; background-color: ${bgColor};"`
				}
				
				scheduleHtml += `<div class="zone-group" ${zoneStyle}>
					<div class="zone-header">进场区: ${zone}</div>
					<div class="zone-units">`
				
				zoneUnits.forEach(u => {
					const zoneText = zone ? `进场区: ${zone}` : ''
					const title = u.name + (zoneText ? ` (${zoneText})` : '')
					
					if (u.image) {
						scheduleHtml += `<div class="schedule-unit-item" title="${title}">
							<img src="images/${u.image}" class="schedule-unit-thumb" alt="${u.name}">
							<div class="schedule-unit-info">
								<div class="schedule-unit-name">${u.name}</div>
							</div>
						</div>`
					} else {
						scheduleHtml += `<div class="schedule-unit-item text-only" title="${title}">
							<div class="schedule-unit-info">
								<div class="schedule-unit-name">${u.name}</div>
							</div>
						</div>`
					}
				})
				
				scheduleHtml += `</div></div>`
			}
			
			scheduleHtml += `</div></div>`
		} else {
			scheduleHtml += `<div class="side-row"><span class="side-label german-label">德军:</span><span class="unit-list">-</span></div>`
		}
		if (alliedUnits.length > 0) {
			scheduleHtml += `<div class="side-row"><span class="side-label allied-label">苏军:</span><div class="zone-groups">`
			
			const alliedByZone = {}
			alliedUnits.forEach(u => {
				const zone = u.zone || u.entryZone || '未知'
				if (!alliedByZone[zone]) {
					alliedByZone[zone] = []
				}
				alliedByZone[zone].push(u)
			})
			
			for (const zone in alliedByZone) {
				const zoneUnits = alliedByZone[zone]
				const zoneColor = get_entry_zone_color('allied', zone)
				let zoneStyle = ''
				if (zoneColor) {
					const borderColor = zoneColor
					const bgColor = zoneColor.replace('0.6', '0.17')
					zoneStyle = `style="border-color: ${borderColor}; background-color: ${bgColor};"`
				}
				
				scheduleHtml += `<div class="zone-group" ${zoneStyle}>
					<div class="zone-header">进场区: ${zone}</div>
					<div class="zone-units">`
				
				zoneUnits.forEach(u => {
					const zoneText = zone ? `进场区: ${zone}` : ''
					const title = u.name + (zoneText ? ` (${zoneText})` : '')
					
					if (u.image) {
						scheduleHtml += `<div class="schedule-unit-item" title="${title}">
							<img src="images/${u.image}" class="schedule-unit-thumb" alt="${u.name}">
							<div class="schedule-unit-info">
								<div class="schedule-unit-name">${u.name}</div>
							</div>
						</div>`
					} else {
						scheduleHtml += `<div class="schedule-unit-item text-only" title="${title}">
							<div class="schedule-unit-info">
								<div class="schedule-unit-name">${u.name}</div>
							</div>
						</div>`
					}
				})
				
				scheduleHtml += `</div></div>`
			}
			
			scheduleHtml += `</div></div>`
		} else {
			scheduleHtml += `<div class="side-row"><span class="side-label allied-label">苏军:</span><span class="unit-list">-</span></div>`
		}
		scheduleHtml += `</div></div>`
	}
	
	scheduleHtml += `</div>`
	
	const html = pendingHtml + scheduleHtml
	content.innerHTML = html
}

function update_eliminated_dialog() {
	const content = document.getElementById("eliminated_content")
	if (!content || !view) return
	
	const eliminated = view.eliminated_units || { german: [], allied: [] }
	const germanUnits = eliminated.german || []
	const alliedUnits = eliminated.allied || []
	
	let html = ''
	
	html += `
		<div class="side-section">
			<div class="side-title german-title">德军 (${germanUnits.length})</div>
	`
	if (germanUnits.length > 0) {
		html += `<div class="pending-units eliminated-units german-units">`
		germanUnits.forEach(u => {
			if (typeof u === 'object' && u.image) {
				html += `<div class="pending-unit eliminated-unit" title="${u.fullName || u.name}">
					<img src="images/${u.image}" class="unit-thumb-pending" alt="${u.name}">
					<span class="unit-name-pending">${u.name}</span>
				</div>`
			} else {
				html += `<div class="pending-unit eliminated-unit text-only" title="${typeof u === 'object' ? (u.fullName || u.name) : u}">
					<span class="unit-name-only">${typeof u === 'object' ? (u.fullName || u.name) : u}</span>
				</div>`
			}
		})
		html += `</div>`
	} else {
		html += '<div class="empty-msg">无</div>'
	}
	html += '</div>'
	
	html += `
		<div class="side-section">
			<div class="side-title allied-title">苏军 (${alliedUnits.length})</div>
	`
	if (alliedUnits.length > 0) {
		html += `<div class="pending-units eliminated-units allied-units">`
		alliedUnits.forEach(u => {
			if (typeof u === 'object' && u.image) {
				html += `<div class="pending-unit eliminated-unit" title="${u.fullName || u.name}">
					<img src="images/${u.image}" class="unit-thumb-pending" alt="${u.name}">
					<span class="unit-name-pending">${u.name}</span>
				</div>`
			} else {
				html += `<div class="pending-unit eliminated-unit text-only" title="${typeof u === 'object' ? (u.fullName || u.name) : u}">
					<span class="unit-name-only">${typeof u === 'object' ? (u.fullName || u.name) : u}</span>
				</div>`
			}
		})
		html += `</div>`
	} else {
		html += '<div class="empty-msg">无</div>'
	}
	html += '</div>'
	
	content.innerHTML = html
}

function updateCityControlIcons() {
	if (!view || !view.cityControl || !view.cityHexes) return
	
	const icons = document.querySelectorAll('.city-control-icon')
	if (icons.length === 0) return
	
	icons.forEach((icon) => {
		const coord = icon.dataset.coord
		if (!coord) return
		
		icon.innerHTML = ''
		icon.className = 'city-control-icon'
		
		const control = view.cityControl[coord]
		const isAlliedOccupied = view.alliedOccupiedCities && view.alliedOccupiedCities.includes(coord)
		const isRailwayOccupied = view.railwayOccupied && view.railwayOccupied.includes(coord)
		
		// 创建控制标记图片（仅城市有控制标记）
		if (control === 'german' || control === 'allied') {
			const img = document.createElement('img')
			img.style.width = '22px'
			img.style.height = '22px'
			img.style.display = 'block'
			img.style.margin = 'auto'
			
			if (control === 'german') {
				img.src = 'images/tieshizi.png'
				img.alt = '德军铁十字'
				icon.appendChild(img)
				icon.classList.add('german-control')
			} else if (control === 'allied') {
				img.src = 'images/liandaochuizi.png'
				img.alt = '苏军镰刀锤子'
				icon.appendChild(img)
				icon.classList.add('allied-control')
			}
		}
		
		// 如果苏军突入过（城市或铁路），添加红星标记
		if (isAlliedOccupied || isRailwayOccupied) {
			icon.classList.add('allied-occupied')
			
			// 创建红星标记（突入标记）
			const starImg = document.createElement('img')
			starImg.src = 'images/Red_star.gif'
			starImg.alt = '苏军突入'
			starImg.style.position = 'absolute'
			starImg.style.bottom = '-2px'
			starImg.style.right = '-2px'
			starImg.style.width = '10px'
			starImg.style.height = '10px'
			icon.appendChild(starImg)
		}
	})
}
