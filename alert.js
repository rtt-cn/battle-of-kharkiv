"use strict"

console.log("=== alert.js 已加载 (版本: 2026-03-09-独立版) ===");

var ALERT_SYSTEM_VERSION = "2026-03-09-独立版";

function init_alert_system(game) {
	if (!game.alert_history) {
		game.alert_history = [];
		console.log("[ALERT] 初始化游戏提醒系统");
	}
	if (!game.alert_counter) {
		game.alert_counter = 0;
	}
	return game;
}

function handle_alert_opponent_server(game, coord, fromPlayer) {
	if (!game.alert_history) {
		game.alert_history = [];
	}
	if (!game.alert_counter) {
		game.alert_counter = 0;
	}
	
	var timestamp = Date.now();
	game.alert_counter = game.alert_counter + 1;
	
	var alert_entry = {
		id: game.alert_counter,
		coord: coord,
		from: fromPlayer,
		timestamp: timestamp
	};
	
	game.alert_history.push(alert_entry);
	
	if (game.log) {
		game.log.push("ALERT:" + timestamp + ":" + fromPlayer + ":" + coord);
	}
	
	console.log("[ALERT_SERVER] 处理提醒: ID=" + alert_entry.id + ", 坐标=" + coord + ", 从=" + fromPlayer + ", 时间=" + timestamp);
	
	if (typeof game.markModified === 'function') {
		game.markModified('alert_history');
		console.log("[ALERT_SERVER] 已调用 markModified");
	} else {
		console.log("[ALERT_SERVER] game.markModified 不存在，将通过日志广播");
	}
	
	return alert_entry;
}

function get_alert_view_data(game) {
	var alert_history = game.alert_history || [];
	var latest_alert = null;
	
	if (alert_history.length > 0) {
		latest_alert = alert_history[alert_history.length - 1];
	}
	
	return {
		alert_history: alert_history,
		latest_alert: latest_alert,
		alert_count: alert_history.length
	};
}

function process_alert_on_client(view, player, showMarkerFn, centerMapFn) {
	console.log("[ALERT_CLIENT] ===== process_alert_on_client 开始 =====");
	console.log("[ALERT_CLIENT] player=" + player);
	console.log("[ALERT_CLIENT] view=" + (view ? "存在" : "null"));
	
	if (!view) {
		console.log("[ALERT_CLIENT] view为空，跳过");
		return;
	}
	
	var latest_alert = null;
	var alert_history = view.alert_history || [];
	var game_log = view.log || [];
	
	console.log("[ALERT_CLIENT] alert_history 长度: " + alert_history.length);
	console.log("[ALERT_CLIENT] game_log 长度: " + game_log.length);
	
	if (alert_history.length > 0) {
		latest_alert = alert_history[alert_history.length - 1];
		console.log("[ALERT_CLIENT] 从alert_history获取最新提醒: " + JSON.stringify(latest_alert));
	} else if (game_log.length > 0) {
		console.log("[ALERT_CLIENT] alert_history为空，从game_log解析");
		var alertPattern = /ALERT:(\d+):(\w+):(\w+)/;
		var maxTimestamp = 0;
		
		for (var i = game_log.length - 1; i >= 0; i--) {
			var logEntry = game_log[i];
			var match = logEntry.match(alertPattern);
			if (match) {
				var timestamp = parseInt(match[1], 10);
				var fromPlayer = match[2];
				var coord = match[3];
				
				if (timestamp > maxTimestamp) {
					maxTimestamp = timestamp;
					latest_alert = {
						coord: coord,
						from: fromPlayer,
						timestamp: timestamp
					};
				}
			}
		}
		
		if (latest_alert) {
			console.log("[ALERT_CLIENT] 从game_log解析到提醒: " + JSON.stringify(latest_alert));
		}
	}
	
	if (!latest_alert) {
		console.log("[ALERT_CLIENT] 无提醒可处理");
		return;
	}
	
	var coord = latest_alert.coord;
	var fromPlayer = latest_alert.from;
	var timestamp = latest_alert.timestamp;
	
	console.log("[ALERT_CLIENT] ===== 处理提醒 =====");
	console.log("[ALERT_CLIENT] 坐标=" + coord);
	console.log("[ALERT_CLIENT] 发送方=" + fromPlayer);
	console.log("[ALERT_CLIENT] 当前玩家=" + player);
	console.log("[ALERT_CLIENT] 时间戳=" + timestamp);
	
	if (fromPlayer === player) {
		console.log("[ALERT_CLIENT] 自己发送的提醒，显示蓝色确认标记");
		if (showMarkerFn) {
			showMarkerFn(coord, true);
		}
	} else {
		console.log("[ALERT_CLIENT] 对手发送的提醒，显示红色标记并移动视角");
		if (showMarkerFn) {
			showMarkerFn(coord, false);
		}
		if (centerMapFn) {
			centerMapFn(coord);
		}
	}
	console.log("[ALERT_CLIENT] ===== process_alert_on_client 结束 =====");
}

function create_alert_marker_element(isSender, coord) {
	var marker = document.createElement('div');
	marker.className = 'alert-marker';
	marker.style.position = 'absolute';
	marker.style.width = '40px';
	marker.style.height = '40px';
	marker.style.borderRadius = '50%';
	marker.style.zIndex = '1000';
	marker.style.pointerEvents = 'none';
	marker.style.transform = 'translate(-50%, -50%)';
	marker.style.animation = 'alert-pulse 1s infinite';
	
	if (isSender) {
		marker.style.backgroundColor = 'rgba(0, 100, 255, 0.8)';
		marker.style.border = '3px solid white';
		marker.style.boxShadow = '0 0 15px rgba(0, 100, 255, 1)';
		marker.title = '您已提醒对手关注坐标 ' + coord;
	} else {
		marker.style.backgroundColor = 'rgba(255, 0, 0, 0.8)';
		marker.style.border = '3px solid white';
		marker.style.boxShadow = '0 0 15px rgba(255, 0, 0, 1)';
		marker.title = '对手提醒您关注坐标 ' + coord;
	}
	
	return marker;
}

function show_alert_marker_on_map(coord, isSender, mapData, hexElements, uiMap) {
	var existingMarkers = document.querySelectorAll('.alert-marker');
	for (var i = 0; i < existingMarkers.length; i++) {
		existingMarkers[i].remove();
	}
	
	var marker = create_alert_marker_element(isSender, coord);
	
	if (mapData && hexElements) {
		var hexCoord = coord_to_hex_standalone(coord);
		if (hexCoord) {
			var hexKey = hexCoord.q + ',' + hexCoord.r;
			var hexEl = hexElements[hexKey];
			if (hexEl) {
				marker.style.left = '50%';
				marker.style.top = '50%';
				hexEl.appendChild(marker);
				console.log("[ALERT_MARKER] 显示在格子上: " + coord);
				setTimeout(function() {
					if (marker.parentNode) {
						marker.remove();
					}
				}, 5000);
				return true;
			}
		}
	}
	
	if (uiMap) {
		marker.style.left = '50%';
		marker.style.top = '50%';
		uiMap.appendChild(marker);
		console.log("[ALERT_MARKER] 显示在地图中心: " + coord);
		setTimeout(function() {
			if (marker.parentNode) {
				marker.remove();
			}
		}, 5000);
		return true;
	}
	
	console.log("[ALERT_MARKER] 无法显示标记: 缺少必要元素");
	return false;
}

function coord_to_hex_standalone(coord) {
	if (!coord || typeof coord !== 'string') {
		return null;
	}
	
	var q = 0;
	var r = 0;
	var charIndex = 0;
	
	while (charIndex < coord.length) {
		var char = coord.charAt(charIndex);
		var digit = parseInt(char, 10);
		
		if (!isNaN(digit)) {
			q = q * 10 + digit;
		} else {
			break;
		}
		charIndex++;
	}
	
	while (charIndex < coord.length) {
		var char = coord.charAt(charIndex);
		var digit = parseInt(char, 10);
		
		if (!isNaN(digit)) {
			r = r * 10 + digit;
		}
		charIndex++;
	}
	
	if (q === 0 && r === 0) {
		return null;
	}
	
	return { q: q, r: r };
}

function center_map_on_hex(coord, mapData, hexElements, mapwrap) {
	if (!coord) {
		console.log("[ALERT_CENTER] 坐标为空");
		return false;
	}
	
	var hexCoord = coord_to_hex_standalone(coord);
	if (!hexCoord) {
		console.log("[ALERT_CENTER] 无法转换坐标: " + coord);
		return false;
	}
	
	if (!hexElements) {
		console.log("[ALERT_CENTER] hexElements为空");
		return false;
	}
	
	var hexKey = hexCoord.q + ',' + hexCoord.r;
	var hexEl = hexElements[hexKey];
	if (!hexEl) {
		console.log("[ALERT_CENTER] 找不到格子元素: " + hexKey);
		return false;
	}
	
	if (!mapwrap) {
		mapwrap = document.getElementById('mapwrap');
	}
	
	if (!mapwrap) {
		console.log("[ALERT_CENTER] 找不到mapwrap元素");
		return false;
	}
	
	var mapEl = document.getElementById('map');
	if (!mapEl) {
		console.log("[ALERT_CENTER] 找不到map元素");
		return false;
	}
	
	var hexLeft = hexEl.offsetLeft;
	var hexTop = hexEl.offsetTop;
	var hexWidth = hexEl.offsetWidth || 50;
	var hexHeight = hexEl.offsetHeight || 50;
	
	var targetLeft = hexLeft + hexWidth / 2 - mapwrap.clientWidth / 2;
	var targetTop = hexTop + hexHeight / 2 - mapwrap.clientHeight / 2;
	
	var maxLeft = mapEl.scrollWidth - mapwrap.clientWidth;
	var maxTop = mapEl.scrollHeight - mapwrap.clientHeight;
	
	var clampedLeft = Math.max(0, Math.min(targetLeft, maxLeft));
	var clampedTop = Math.max(0, Math.min(targetTop, maxTop));
	
	mapwrap.scrollTo({
		left: clampedLeft,
		top: clampedTop,
		behavior: 'smooth'
	});
	
	console.log("[ALERT_CENTER] 视角已移动到: " + coord);
	return true;
}

console.log("[ALERT] 提醒系统模块加载完成");
