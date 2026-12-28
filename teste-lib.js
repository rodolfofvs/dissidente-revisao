// Teste sintético da lógica (node teste-lib.js)
var RV = require('./lib.js'), assert = require('assert');
assert.strictEqual(RV.parseTime('1:02,5'), 62.5);
assert.strictEqual(RV.parseTime('01:02.5'), 62.5);
assert.strictEqual(RV.parseTime('75'), 75);
assert.strictEqual(RV.parseTime('1:02:03.4'), 3723.4);
assert.strictEqual(RV.parseTime('27:03,77'), 1623.8);
['', 'abc', '1:75', '-5', '1:2:3:4', '1,2,3'].forEach(function (x) { assert.strictEqual(RV.parseTime(x), null, x); });
assert.strictEqual(RV.fmtTime(62.5), '01:02,5');
assert.strictEqual(RV.fmtTime(1623.8), '27:03,8');
assert.strictEqual(RV.fmtTime(3723.4), '1:02:03,4');
assert.strictEqual(RV.fmtTime(59.96), '01:00,0');
// merge
var isa = RV.normalizeItem({ id: 'isa-01', t: 40.5, texto: 'x', tipo: 'Dúvida', autor: 'Isa', estado: 'Aberto', thread: [] });
var local = JSON.parse(JSON.stringify(isa));
local.estado = 'Respondido'; local.updatedAt = 1000; local.thread = [{ id: 'r1', autor: 'Rodolfo', texto: 'Silva', em: 1000 }];
// importação de um JSON antigo (Aberto, sem respostas, updatedAt maior) não sobrescreve
var antigo = JSON.parse(JSON.stringify(isa)); antigo.updatedAt = 5000;
var m = RV.mergeLists([local], [antigo], { protegerIsa: true })[0];
assert.strictEqual(m.estado, 'Respondido'); assert.strictEqual(m.thread.length, 1);
// importação com resposta nova: une conversas
var outro = JSON.parse(JSON.stringify(isa)); outro.thread = [{ id: 'r2', autor: 'Rodrigo', texto: 'ok', em: 2000 }]; outro.estado = 'Respondido'; outro.updatedAt = 2000;
m = RV.mergeLists([local], [outro], { protegerIsa: true })[0];
assert.deepStrictEqual(m.thread.map(function (r) { return r.id; }), ['r1', 'r2']);
assert.strictEqual(m.updatedAt, 2000);
// sincronização: vale o updatedAt maior
var a = RV.normalizeItem({ id: 'm1', t: 10, texto: 'a', tipo: 'Cortar', autor: 'Rodolfo', estado: 'Aberto', updatedAt: 10 });
var b = RV.normalizeItem({ id: 'm1', t: 10, texto: 'b', tipo: 'Cortar', autor: 'Rodolfo', estado: 'Feito', updatedAt: 20 });
assert.strictEqual(RV.mergeLists([a], [b])[0].texto, 'b');
assert.strictEqual(RV.mergeLists([b], [a])[0].texto, 'b');
assert.strictEqual(RV.needsPush(b, a), true); assert.strictEqual(RV.needsPush(a, b), false); assert.strictEqual(RV.needsPush(a, null), true);
// seed (updatedAt 0) não vence item editado, mas atualiza item intocado
assert.strictEqual(RV.mergeLists([b], [Object.assign({}, a, { updatedAt: 0 })])[0].texto, 'b');
// normalização rejeita lixo
assert.strictEqual(RV.normalizeItem({ texto: 'sem id', t: 1 }), null);
assert.strictEqual(RV.normalizeItem({ id: 'z', t: 'xx' }), null);
// duvidas.json
var d = require('./duvidas.json');
assert(d.length <= 25 && d.length > 0);
var ids = {}; d.forEach(function (x) { assert(RV.normalizeItem(x), x.id); assert(!ids[x.id]); ids[x.id] = 1; assert(!/[—–]/.test(x.texto)); });
assert(RV.summary(d).indexOf('Isa') > 0);
console.log('ok: ' + d.length + ' dúvidas, testes passaram');
