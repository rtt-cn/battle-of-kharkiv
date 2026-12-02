// ========== 全局配置（适配你的尺寸和路径） ==========
const CONFIG = {
    // 六角格尺寸（按你的要求：水平90px，垂直104px）
    hexWidth: 90,          // 水平像素
    hexHeight: 104,        // 垂直像素
    hexSize: 90 / Math.sqrt(3), // 六角格边长（推导值）
    // 画布和地图配置
    canvasId: 'gameCanvas',
    mapImagePath: 'images/mainmap.jpg', // 背景地图路径
    // 颜色配置（贴合兵棋风格）
    colors: {
        hexBorder: '#504030', // 六角格边框（仿纸质兵棋）
        hexFill: 'rgba(245, 240, 220, 0.2)', // 半透明填充（不遮挡地图）
        label: '#33281e' // 坐标标签色
    },
    // 网格数量（可根据你的地图大小调整）
    gridCols: 12,  // 列数
    gridRows: 10   // 行数
};

// ========== 核心变量 ==========
let canvas, ctx;       // Canvas上下文
let mapImage = new Image(); // 背景地图对象

// ========== 初始化函数（入口） ==========
function initGame() {
    // 1. 获取Canvas和上下文
    canvas = document.getElementById(CONFIG.canvasId);
    ctx = canvas.getContext('2d');

    // 2. 加载背景地图（加载完成后再绘制六角格）
    mapImage.src = CONFIG.mapImagePath;
    mapImage.onload = function() {
        // 先绘制背景地图（铺满画布）
        ctx.drawImage(mapImage, 0, 0, canvas.width, canvas.height);
        // 再绘制六角格网格（叠加在地图上）
        drawHexGrid();
    };

    // 处理地图加载失败的情况
    mapImage.onerror = function() {
        alert(`背景地图加载失败，请检查路径：${CONFIG.mapImagePath}`);
        // 即使地图加载失败，仍绘制六角格（方便调试）
        drawHexGrid();
    };
}

// ========== 六角格坐标转换（偏移规则） ==========
/**
 * 六角格行列坐标 → Canvas像素坐标
 * @param {number} col 列数
 * @param {number} row 行数
 * @returns {object} {x, y} 格子中心像素坐标
 */
function hexToPixel(col, row) {
    // 奇数行向右偏移半个格子宽度（保证无缝拼接）
    const x = CONFIG.hexWidth * col + (row % 2 === 1 ? CONFIG.hexWidth / 2 : 0);
    // 垂直方向间距：六角格高度的0.75倍（标准偏移规则）
    const y = CONFIG.hexHeight * row * 0.75;
    // 整体偏移（避免格子贴画布边缘，可根据地图调整）
    return {
        x: x + 80, 
        y: y + 60
    };
}

// ========== 绘制单个六角格 ==========
/**
 * 绘制单个六角格（带边框+半透明填充+坐标标签）
 * @param {number} col 列
 * @param {number} row 行
 */
function drawHexagon(col, row) {
    const center = hexToPixel(col, row);
    ctx.beginPath();

    // 计算6个顶点坐标（角度从30°开始，每次+60°）
    for (let i = 0; i < 6; i++) {
        const angle = Math.PI / 180 * (30 + i * 60);
        const x = center.x + CONFIG.hexSize * Math.cos(angle);
        const y = center.y + CONFIG.hexSize * Math.sin(angle);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();

    // 半透明填充（不遮挡背景地图）
    ctx.fillStyle = CONFIG.colors.hexFill;
    ctx.fill();

    // 绘制边框
    ctx.strokeStyle = CONFIG.colors.hexBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 绘制坐标标签（兵棋常用的格子编号，可替换为自定义编号）
    ctx.fillStyle = CONFIG.colors.label;
    ctx.font = '14px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${String.fromCharCode(65+col)}${row+1}`, center.x, center.y);
}

// ========== 绘制整个六角格网格 ==========
function drawHexGrid() {
    for (let row = 0; row < CONFIG.gridRows; row++) {
        for (let col = 0; col < CONFIG.gridCols; col++) {
            drawHexagon(col, row);
        }
    }
}

// ========== 启动游戏 ==========
window.onload = initGame;