/* Lógica pura (sem DOM): tempo, normalização, merge e resumo. Funciona no navegador (global RV) e no node (module.exports). */
(function (root) {
  'use strict';
  var ESTADOS = ['Aberto', 'Em andamento', 'Respondido', 'Feito', 'Descartado'];
  var TIPOS = ['Cortar', 'Trocar imagem', 'Texto na tela', 'Áudio/SFX', 'Grafia/fato', 'Outro'];
  var TIPOS_TODOS = TIPOS.concat(['Dúvida']);

  // Aceita "75", "75,5", "1:15", "01:15,5", "1:02:03.4". Devolve segundos (0,1 de precisão) ou null.
  function parseTime(s) {
    if (typeof s === 'number') return isFinite(s) && s >= 0 ? Math.round(s * 10) / 10 : null;
    if (s == null) return null;
    s = String(s).trim().replace(',', '.');
    if (!s || !/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return null;
    var parts = s.split(':');
    var sec = parseFloat(parts.pop());
    var min = parts.length ? parseInt(parts.pop(), 10) : 0;
    var h = parts.length ? parseInt(parts.pop(), 10) : 0;
    if (min || h || parts.length || s.indexOf(':') >= 0) { if (sec >= 60) return null; }
    if (h && min >= 60) return null;
    return Math.round((h * 3600 + min * 60 + sec) * 10) / 10;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // mm:ss,d (com horas se passar de 1h)
  function fmtTime(t) {
    t = Math.max(0, Number(t) || 0);
    var tenths = Math.round(t * 10);
    var d = tenths % 10, total = Math.floor(tenths / 10);
    var s = total % 60, m = Math.floor(total / 60) % 60, h = Math.floor(total / 3600);
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s) + ',' + d;
  }

  function makeId() { return 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function normalizeReply(r) {
    if (!r || typeof r !== 'object' || !r.id || typeof r.texto !== 'string') return null;
    return { id: String(r.id), autor: String(r.autor || ''), texto: r.texto, em: Number(r.em) || 0 };
  }

  // Valida e completa um item vindo de fora (JSON importado, planilha, duvidas.json). Devolve null se inválido.
  function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object' || raw.id == null || raw.id === '') return null;
    var t = parseTime(raw.t);
    if (t == null) return null;
    var it = {
      id: String(raw.id),
      t: t,
      texto: typeof raw.texto === 'string' ? raw.texto : '',
      tipo: TIPOS_TODOS.indexOf(raw.tipo) >= 0 ? raw.tipo : 'Outro',
      autor: String(raw.autor || 'Anônimo'),
      estado: ESTADOS.indexOf(raw.estado) >= 0 ? raw.estado : 'Aberto',
      thread: [],
      criadoEm: Number(raw.criadoEm) || 0,
      updatedAt: Number(raw.updatedAt) || 0
    };
    if (raw.tFim != null && raw.tFim !== '') {
      var f = parseTime(raw.tFim);
      if (f != null && f >= t) it.tFim = f;
    }
    if (raw.semTempo) it.semTempo = true;
    if (raw.apagado) it.apagado = true;
    if (Array.isArray(raw.thread)) {
      raw.thread.forEach(function (r) { var n = normalizeReply(r); if (n) it.thread.push(n); });
    }
    return it;
  }

  function mergeThread(a, b) {
    var seen = {}, out = [];
    (a || []).concat(b || []).forEach(function (r) { if (r && !seen[r.id]) { seen[r.id] = 1; out.push(r); } });
    out.sort(function (x, y) { return (x.em - y.em) || (x.id < y.id ? -1 : 1); });
    return out;
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // Junta dois itens de mesmo id. Vale o de updatedAt maior (empate: o recebido); a conversa é a união das respostas.
  // opts.protegerIsa: item da Isa já respondido (estado diferente de Aberto, ou com respostas) não é sobrescrito, só ganha respostas.
  function mergeItem(local, incoming, opts) {
    opts = opts || {};
    var thread = mergeThread(local.thread, incoming.thread);
    var winner;
    if (opts.protegerIsa && local.autor === 'Isa' && (local.estado !== 'Aberto' || (local.thread && local.thread.length))) {
      winner = local;
    } else {
      winner = incoming.updatedAt >= local.updatedAt ? incoming : local;
    }
    var out = clone(winner);
    out.thread = thread;
    out.updatedAt = Math.max(local.updatedAt, incoming.updatedAt);
    return out;
  }

  // Junta uma lista recebida (já normalizada) a uma lista local. Devolve nova lista.
  function mergeLists(localArr, incomingArr, opts) {
    var map = {}, order = [];
    localArr.forEach(function (it) { map[it.id] = it; order.push(it.id); });
    incomingArr.forEach(function (inc) {
      if (map[inc.id]) map[inc.id] = mergeItem(map[inc.id], inc, opts);
      else { map[inc.id] = inc; order.push(inc.id); }
    });
    return order.map(function (id) { return map[id]; });
  }

  // Precisa enviar à planilha? (não existe lá, é mais novo, ou tem respostas que lá faltam)
  function needsPush(merged, remote) {
    if (!remote) return true;
    if (merged.updatedAt > remote.updatedAt) return true;
    return (merged.thread || []).length > (remote.thread || []).length;
  }

  function sortItems(arr) {
    return arr.slice().sort(function (a, b) { return (a.t - b.t) || ((a.criadoEm || 0) - (b.criadoEm || 0)) || (a.id < b.id ? -1 : 1); });
  }

  function dataHora(ms) {
    if (!ms) return '';
    var d = new Date(ms);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  // Resumo em texto para colar no chat
  function summary(items) {
    var vis = sortItems(items.filter(function (i) { return !i.apagado; }));
    if (!vis.length) return 'Nenhuma marcação.';
    var lines = ['REVISÃO · VÍDEO 2 · O PROFESSOR DISSIDENTE (' + vis.length + ' itens)', ''];
    vis.forEach(function (i) {
      var quando = i.semTempo ? 'sem tempo' : fmtTime(i.t) + (i.tFim != null ? ' a ' + fmtTime(i.tFim) : '');
      lines.push('[' + quando + '] ' + i.tipo + ' | ' + i.autor + ' | ' + i.estado);
      lines.push('  ' + i.texto.replace(/\n/g, '\n  '));
      (i.thread || []).forEach(function (r) {
        lines.push('  > ' + r.autor + (r.em ? ' (' + dataHora(r.em) + ')' : '') + ': ' + r.texto.replace(/\n/g, ' '));
      });
      lines.push('');
    });
    return lines.join('\n').replace(/\n+$/, '\n');
  }

  var api = { ESTADOS: ESTADOS, TIPOS: TIPOS, TIPOS_TODOS: TIPOS_TODOS, parseTime: parseTime, fmtTime: fmtTime,
    makeId: makeId, normalizeItem: normalizeItem, mergeThread: mergeThread, mergeItem: mergeItem,
    mergeLists: mergeLists, needsPush: needsPush, sortItems: sortItems, summary: summary, dataHora: dataHora };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RV = api;
})(typeof window !== 'undefined' ? window : this);
