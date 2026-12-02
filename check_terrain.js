const fs = require('fs');
const map = JSON.parse(fs.readFileSync('./chengpin.json', 'utf8'));

const terrain = {};
const city = [];
const mountain = [];
const road = [];
const town = [];

map.tiles.forEach(t => {
    if (!t.data.layers) return;
    if (t.data.layers.includes('city')) city.push(t.displayCoord);
    if (t.data.layers.includes('mountain')) mountain.push(t.displayCoord);
    if (t.data.layers.includes('road')) road.push(t.displayCoord);
    if (t.data.layers.includes('town')) town.push(t.displayCoord);
});

console.log('=== 山地 (mountain) ===');
console.log(mountain.join(', '));

console.log('\n=== 城市 (city) ===');
console.log(city.join(', '));

console.log('\n=== 道路 (road) ===');
console.log(road.join(', '));

console.log('\n=== 城镇 (town) ===');
console.log(town.join(', '));
