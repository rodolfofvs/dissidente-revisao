(function () {
  'use strict';
  var RV = window.RV;
  var CFG = window.CONFIG || {};
  var SHEET_URL = (CFG.SHEET_URL || '').trim();
  var DUR_PADRAO = 1623.8; // 27:03,8 (v3), usado até o vídeo informar a duração
  var K_ITENS = 'rv-video2-itens-v1', K_NOME = 'rv-nome';
  var COR_ESTADO = { 'Aberto': 'var(--c-aberto)', 'Em andamento': 'var(--c-andamento)', 'Respondido': 'var(--c-respondido)', 'Feito': 'var(--c-feito)', 'Descartado': 'var(--c-descartado)' };

  var state = { items: [], sel: null, filtro: { tipo: '', autor: '', estado: '' }, editId: null, drafts: {}, hash: '' };
  var $ = function (id) { return document.getElementById(id); };
  var video = $('video');

  function store(op, k, v) {
    try { return op === 'get' ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch (e) { return null; }
  }
  function el(tag, props) {
    var n = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
  }
  var toastT;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2800);
  }
  function dur() { return isFinite(video.duration) && video.duration > 0 ? video.duration : DUR_PADRAO; }
  function getNome() { return ($('nome').value || '').trim(); }
  function visiveis() { return state.items.filter(function (i) { return !i.apagado; }); }
  function byId(id) { for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i]; return null; }

  /* ---------- persistência ---------- */
  function saveLocal() { store('set', K_ITENS, JSON.stringify(state.items)); }
  function loadLocal() {
    var raw = store('get', K_ITENS), out = [];
    if (!raw) return out;
    try { JSON.parse(raw).forEach(function (r) { var n = RV.normalizeItem(r); if (n) out.push(n); }); } catch (e) {}
    return out;
  }
  var pushT;
  function changed(item) {
    if (item) item.updatedAt = Date.now();
    saveLocal(); render();
    if (SHEET_URL) { setStatus('sync'); clearTimeout(pushT); pushT = setTimeout(sync, 700); }
    else setStatus('local');
  }

  /* ---------- status ---------- */
  function setStatus(s) {
    var box = $('status'), txt = $('status-txt');
    var map = { local: ['ok', 'Salvo neste aparelho'], ok: ['ok', 'Salvo e sincronizado'], sync: ['sync', 'Sincronizando'], off: ['off', 'Offline (guardado neste aparelho)'], carregando: ['sync', 'Carregando'] };
    box.setAttribute('data-s', map[s][0]); txt.textContent = map[s][1];
  }

  /* ---------- sincronização com Apps Script ---------- */
  var syncing = false, again = false;
  function sync() {
    if (!SHEET_URL) return Promise.resolve();
    if (syncing) { again = true; return Promise.resolve(); }
    syncing = true; setStatus('sync');
    var url = SHEET_URL + (SHEET_URL.indexOf('?') < 0 ? '?' : '&') + 'action=list&_=' + Date.now();
    return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (remote) {
        if (!Array.isArray(remote)) throw new Error('resposta inesperada');
        var rl = [], rmap = {};
        remote.forEach(function (r) { var n = RV.normalizeItem(r); if (n) { rl.push(n); rmap[n.id] = n; } });
        state.items = RV.mergeLists(state.items, rl);
        var push = state.items.filter(function (i) { return RV.needsPush(i, rmap[i.id]); });
        saveLocal(); render();
        return push.reduce(function (p, it) {
          return p.then(function () {
            return fetch(SHEET_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'upsert', item: it }) })
              .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); });
          });
        }, Promise.resolve());
      })
      .then(function () { setStatus('ok'); })
      .catch(function () { setStatus('off'); })
      .then(function () { syncing = false; if (again) { again = false; setTimeout(sync, 300); } });
  }

  /* ---------- linha do tempo ---------- */
  function renderTimeline() {
    var d = dur(), pinos = $('tl-pinos'), faixas = $('tl-faixas');
    pinos.textContent = ''; faixas.textContent = '';
    RV.sortItems(visiveis()).forEach(function (it) {
      if (it.semTempo) return;
      var isa = it.autor === 'Isa';
      var cor = isa ? 'var(--c-isa)' : COR_ESTADO[it.estado];
      var enc = it.estado === 'Feito' || it.estado === 'Descartado';
      if (it.tFim != null && it.tFim > it.t) {
        var f = el('div', { class: 'tl-faixa' });
        f.style.left = (it.t / d * 100) + '%'; f.style.width = ((it.tFim - it.t) / d * 100) + '%'; f.style.background = cor;
        faixas.appendChild(f);
      }
      var p = el('button', { type: 'button', class: 'pino' + (isa ? ' isa' : '') + (it.id === state.sel ? ' sel' : ''),
        title: RV.fmtTime(it.t) + ' · ' + it.tipo + ' · ' + it.autor + ' · ' + it.estado + ': ' + it.texto.slice(0, 90),
        'aria-label': 'Ir para ' + RV.fmtTime(it.t) + ', ' + it.tipo + ', ' + it.autor });
      p.style.left = Math.min(100, it.t / d * 100) + '%'; p.style.setProperty('--cor', cor);
      if (enc) p.style.opacity = '.55';
      p.addEventListener('click', function (ev) { ev.stopPropagation(); select(it.id, { seek: true, scroll: true }); });
      p.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      pinos.appendChild(p);
    });
    // régua
    var reg = $('tl-regua'); reg.textContent = '';
    var passo = d > 1200 ? 300 : d > 300 ? 60 : 30;
    for (var s = 0; s <= d; s += passo) {
      var sp = el('span', { text: RV.fmtTime(s).replace(/,\d$/, '') });
      sp.style.left = (s / d * 100) + '%'; reg.appendChild(sp);
    }
    $('tempo-total').textContent = RV.fmtTime(d);
    $('timeline').setAttribute('aria-valuemax', Math.round(d));
  }
  function updateHead() {
    var d = dur(), t = video.currentTime || 0;
    $('tl-cabeca').style.left = (t / d * 100) + '%';
    $('tempo-atual').textContent = RV.fmtTime(t);
    $('timeline').setAttribute('aria-valuenow', Math.round(t));
  }
  function seekTo(t) {
    try { video.currentTime = Math.max(0, Math.min(t, dur())); } catch (e) {}
    updateHead();
  }
  function seekPorPonteiro(ev) {
    var r = $('timeline').getBoundingClientRect();
    var x = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    seekTo(x * dur());
  }
  var arrastando = false;
  $('timeline').addEventListener('pointerdown', function (ev) {
    arrastando = true; try { this.setPointerCapture(ev.pointerId); } catch (e) {} seekPorPonteiro(ev);
  });
  $('timeline').addEventListener('pointermove', function (ev) { if (arrastando) seekPorPonteiro(ev); });
  ['pointerup', 'pointercancel'].forEach(function (n) { $('timeline').addEventListener(n, function () { arrastando = false; }); });
  $('timeline').addEventListener('keydown', function (ev) {
    if (ev.key === 'Home') { seekTo(0); ev.preventDefault(); }
    if (ev.key === 'End') { seekTo(dur()); ev.preventDefault(); }
  });

  /* ---------- lista ---------- */
  function fillSelect(sel, opts, atual) {
    sel.textContent = '';
    opts.forEach(function (o) { var op = el('option', { value: o[0], text: o[1] }); if (o[0] === atual) op.selected = true; sel.appendChild(op); });
  }
  function renderFiltros() {
    var f = state.filtro;
    fillSelect($('f-tipo'), [['', 'Todos']].concat(RV.TIPOS_TODOS.map(function (t) { return [t, t]; })), f.tipo);
    var autores = {}; visiveis().forEach(function (i) { autores[i.autor] = 1; });
    fillSelect($('f-autor'), [['', 'Todos']].concat(Object.keys(autores).sort().map(function (a) { return [a, a]; })), f.autor);
    fillSelect($('f-estado'), [['', 'Todos']].concat(RV.ESTADOS.map(function (e) { return [e, e]; })), f.estado);
  }
  function quando(it) {
    if (it.semTempo) return 'sem tempo';
    return RV.fmtTime(it.t) + (it.tFim != null ? ' a ' + RV.fmtTime(it.tFim) : '');
  }
  function renderItem(it) {
    var sel = it.id === state.sel;
    var li = el('li', { class: 'item' + (sel ? ' sel' : '') + (it.autor === 'Isa' ? ' isa' : ''), id: 'item-' + it.id });
    li.style.setProperty('--cor-estado', COR_ESTADO[it.estado]);
    var abrir = function () { select(it.id, { seek: !it.semTempo }); };
    var chipT = el('button', { type: 'button', class: 'chip-tempo', title: 'Ir para este ponto do vídeo', text: quando(it),
      onclick: function (e) { e.stopPropagation(); select(it.id, { seek: !it.semTempo }); } });
    var topo = el('div', { class: 'item-topo', onclick: abrir }, chipT,
      el('span', { class: 'chip', text: it.tipo }), el('span', { class: 'chip', text: it.autor }),
      el('span', { class: 'chip chip-estado', text: it.estado }));
    li.appendChild(topo);
    li.appendChild(el('p', { class: 'item-texto', text: it.texto, onclick: abrir }));
    var n = (it.thread || []).length;
    if (!sel && n) li.appendChild(el('div', { class: 'item-resumo', text: n + (n === 1 ? ' resposta' : ' respostas') }));
    if (sel) li.appendChild(renderDetalhe(it));
    return li;
  }
  function renderDetalhe(it) {
    var box = el('div', { class: 'detalhe' });
    var conv = el('ul', { class: 'conversa', 'aria-label': 'Conversa' });
    (it.thread || []).forEach(function (r) {
      conv.appendChild(el('li', { class: 'resp' }, el('div', { class: 'resp-meta' }, el('b', { text: r.autor }), ' · ' + RV.dataHora(r.em)), el('p', { text: r.texto })));
    });
    if (!(it.thread || []).length) conv.appendChild(el('li', { class: 'resp-meta', text: 'Sem respostas ainda.' }));
    box.appendChild(conv);
    var ta = el('textarea', { rows: '2', placeholder: it.autor === 'Isa' ? 'Responda a dúvida da Isa' : 'Escreva uma resposta', 'data-reply': it.id, 'aria-label': 'Resposta' });
    ta.value = state.drafts[it.id] || '';
    ta.addEventListener('input', function () { state.drafts[it.id] = ta.value; });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); responder(it.id, ta); } });
    box.appendChild(el('div', { class: 'responder' }, ta, el('button', { type: 'button', class: 'btn btn-peq btn-principal', text: 'Responder', onclick: function () { responder(it.id, ta); } })));
    var selE = el('select', { 'aria-label': 'Estado' });
    RV.ESTADOS.forEach(function (e) { var o = el('option', { value: e, text: e }); if (e === it.estado) o.selected = true; selE.appendChild(o); });
    selE.addEventListener('change', function () { it.estado = selE.value; changed(it); });
    box.appendChild(el('div', { class: 'acoes-item' },
      el('label', {}, 'Estado', selE),
      el('button', { type: 'button', class: 'btn btn-peq', text: 'Editar', onclick: function () { abrirForm(it); } }),
      el('button', { type: 'button', class: 'btn btn-peq btn-perigo', text: 'Apagar', onclick: function () { apagar(it); } })));
    return box;
  }
  function responder(id, ta) {
    var it = byId(id), texto = ta.value.trim(), nome = getNome();
    if (!it) return;
    if (!nome) { toast('Preencha o seu nome no topo da página.'); $('nome').focus(); return; }
    if (!texto) { ta.focus(); return; }
    it.thread = (it.thread || []).concat([{ id: RV.makeId(), autor: nome, texto: texto, em: Date.now() }]);
    if (it.autor === 'Isa' && nome !== 'Isa' && it.estado === 'Aberto') it.estado = 'Respondido';
    delete state.drafts[id];
    changed(it);
  }
  function apagar(it) {
    if (!window.confirm('Apagar esta marcação e a conversa dela?\n\n' + quando(it) + ': ' + it.texto.slice(0, 120))) return;
    it.apagado = true; if (state.sel === it.id) state.sel = null;
    changed(it); toast('Item apagado.');
  }
  function filtrados() {
    var f = state.filtro;
    return RV.sortItems(visiveis()).filter(function (i) {
      return (!f.tipo || i.tipo === f.tipo) && (!f.autor || i.autor === f.autor) && (!f.estado || i.estado === f.estado);
    });
  }
  function render() {
    var ativo = document.activeElement, foco = null;
    if (ativo && ativo.getAttribute && ativo.getAttribute('data-reply')) foco = { id: ativo.getAttribute('data-reply'), a: ativo.selectionStart, b: ativo.selectionEnd };
    renderFiltros();
    var lista = $('lista'), arr = filtrados();
    lista.textContent = '';
    arr.forEach(function (it) { lista.appendChild(renderItem(it)); });
    $('lista-vazia').hidden = arr.length > 0;
    $('contagem').textContent = '(' + arr.length + (arr.length !== visiveis().length ? ' de ' + visiveis().length : '') + ')';
    renderTimeline();
    if (foco) {
      var ta = lista.querySelector('textarea[data-reply="' + foco.id + '"]');
      if (ta) { ta.focus(); try { ta.setSelectionRange(foco.a, foco.b); } catch (e) {} }
    }
  }
  function select(id, o) {
    o = o || {};
    state.sel = id;
    var it = byId(id);
    if (o.seek && it && !it.semTempo) seekTo(it.t);
    render();
    var n = $('item-' + id);
    if (n && (o.scroll || true)) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* ---------- formulário ---------- */
  var dlg = $('dlg');
  function abrirForm(it) {
    var novo = !it;
    state.editId = novo ? null : it.id;
    $('dlg-titulo').textContent = novo ? 'Nova marcação' : 'Editar item';
    fillSelect($('fm-tipo'), RV.TIPOS_TODOS.map(function (t) { return [t, t]; }), novo ? 'Outro' : it.tipo);
    $('fm-autor').value = novo ? getNome() : it.autor;
    $('fm-ini').value = novo ? RV.fmtTime(video.currentTime || 0) : RV.fmtTime(it.t);
    $('fm-fim').value = !novo && it.tFim != null ? RV.fmtTime(it.tFim) : '';
    $('fm-texto').value = novo ? '' : it.texto;
    $('fm-erro').hidden = true;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    setTimeout(function () { (novo && !$('fm-autor').value ? $('fm-autor') : $('fm-texto')).focus(); }, 30);
  }
  function fecharForm() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
  function erroForm(m) { var e = $('fm-erro'); e.textContent = m; e.hidden = false; }
  $('form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var autor = $('fm-autor').value.trim(), texto = $('fm-texto').value.trim();
    var ini = RV.parseTime($('fm-ini').value), fimRaw = $('fm-fim').value.trim(), fim = fimRaw ? RV.parseTime(fimRaw) : null;
    if (!autor) return erroForm('Informe o autor.');
    if (ini == null) return erroForm('Tempo de início inválido. Use mm:ss,d (exemplo 12:34,5).');
    if (fimRaw && fim == null) return erroForm('Tempo de fim inválido. Use mm:ss,d.');
    if (fim != null && fim < ini) return erroForm('O fim precisa ser depois do início.');
    if (!texto) return erroForm('Descreva a alteração.');
    $('nome').value = autor; store('set', K_NOME, autor);
    var tipo = $('fm-tipo').value;
    if (state.editId) {
      var it = byId(state.editId);
      it.autor = autor; it.tipo = tipo; it.texto = texto; it.t = ini;
      if (fim != null) it.tFim = fim; else delete it.tFim;
      delete it.semTempo;
      changed(it); select(it.id, {});
    } else {
      var novo = { id: RV.makeId(), t: ini, texto: texto, tipo: tipo, autor: autor, estado: 'Aberto', thread: [], criadoEm: Date.now(), updatedAt: Date.now() };
      if (fim != null) novo.tFim = fim;
      state.items.push(novo); state.sel = novo.id; changed(novo); toast('Marcação salva em ' + RV.fmtTime(ini));
    }
    fecharForm();
  });
  $('fm-cancelar').addEventListener('click', fecharForm);
  $('fm-ini-agora').addEventListener('click', function () { $('fm-ini').value = RV.fmtTime(video.currentTime || 0); });
  $('fm-fim-agora').addEventListener('click', function () { $('fm-fim').value = RV.fmtTime(video.currentTime || 0); });
  function marcar() { video.pause(); abrirForm(null); }
  $('btn-marcar').addEventListener('click', marcar);

  /* ---------- player e atalhos ---------- */
  function playPause() { if (video.paused) { var p = video.play(); if (p && p.catch) p.catch(function () {}); } else video.pause(); }
  function pula(s) { seekTo((video.currentTime || 0) + s); }
  $('btn-play').addEventListener('click', playPause);
  Array.prototype.forEach.call(document.querySelectorAll('[data-pula]'), function (b) {
    b.addEventListener('click', function () { pula(Number(b.getAttribute('data-pula'))); });
  });
  video.addEventListener('timeupdate', updateHead);
  video.addEventListener('seeked', updateHead);
  video.addEventListener('play', function () { $('btn-play').textContent = 'Pausar'; });
  video.addEventListener('pause', function () { $('btn-play').textContent = 'Tocar'; });
  video.addEventListener('loadedmetadata', function () { renderTimeline(); updateHead(); });
  video.addEventListener('error', function () {
    var e = $('video-erro');
    e.textContent = 'Não consegui carregar o vídeo (' + (CFG.VIDEO_URL || 'sem endereço') + '). Confira VIDEO_URL em config.js. A revisão continua funcionando.';
    e.hidden = false;
  });
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.closest && t.closest('dialog'))) return;
    var k = e.key, h = true;
    if (k === ' ' || k === 'Spacebar') playPause();
    else if (k === 'ArrowLeft') pula(-5);
    else if (k === 'ArrowRight') pula(5);
    else if (k === 'j' || k === 'J') pula(-10);
    else if (k === 'l' || k === 'L') pula(10);
    else if (k === 'm' || k === 'M') marcar();
    else h = false;
    if (h) e.preventDefault();
  });

  /* ---------- filtros, nome, exportar/importar ---------- */
  ['tipo', 'autor', 'estado'].forEach(function (k) {
    $('f-' + k).addEventListener('change', function () { state.filtro[k] = this.value; render(); });
  });
  $('nome').addEventListener('change', function () { store('set', K_NOME, getNome()); });

  function baixar(nome, texto) {
    var b = new Blob([texto], { type: 'application/json' }), a = el('a', { href: URL.createObjectURL(b), download: nome });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  $('btn-exportar').addEventListener('click', function () {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    baixar('revisao-video2-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json', JSON.stringify(state.items, null, 1));
    toast('JSON exportado.');
  });
  $('btn-importar').addEventListener('click', function () { $('arq-importar').click(); });
  $('arq-importar').addEventListener('change', function () {
    var f = this.files && this.files[0], inp = this;
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var d = JSON.parse(rd.result);
        if (d && !Array.isArray(d) && Array.isArray(d.items)) d = d.items;
        if (!Array.isArray(d)) throw new Error('formato');
        var ok = [], ruins = 0;
        d.forEach(function (r) { var n = RV.normalizeItem(r); if (n) ok.push(n); else ruins++; });
        state.items = RV.mergeLists(state.items, ok, { protegerIsa: true });
        changed(); toast(ok.length + ' itens mesclados' + (ruins ? ', ' + ruins + ' ignorados (inválidos)' : '') + '.');
      } catch (e) { toast('Arquivo inválido: não é um JSON de revisão.'); }
      inp.value = '';
    };
    rd.readAsText(f);
  });
  function copiar(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(texto);
    return new Promise(function (res, rej) {
      var ta = el('textarea', { style: 'position:fixed;opacity:0' }); ta.value = texto; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? res() : rej(); } catch (e) { rej(e); } ta.remove();
    });
  }
  $('btn-resumo').addEventListener('click', function () {
    copiar(RV.summary(state.items)).then(function () { toast('Resumo copiado. Cole no chat.'); }, function () { toast('Não consegui copiar. Use Exportar JSON.'); });
  });

  /* ---------- início ---------- */
  function iniciar() {
    $('nome').value = store('get', K_NOME) || '';
    if (CFG.VIDEO_URL) video.src = CFG.VIDEO_URL; else video.dispatchEvent(new Event('error'));
    state.items = loadLocal();
    renderTimeline(); updateHead(); render(); setStatus(SHEET_URL ? 'carregando' : 'local');
    fetch('duvidas.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
      .then(function (arr) {
        var seeds = [];
        (Array.isArray(arr) ? arr : []).forEach(function (r) { var n = RV.normalizeItem(r); if (n) seeds.push(n); });
        state.items = RV.mergeLists(state.items, seeds);
        saveLocal(); render();
        if (SHEET_URL) { sync(); setInterval(sync, 20000); } else setStatus('local');
      });
    window.addEventListener('online', function () { if (SHEET_URL) sync(); });
  }
  iniciar();
})();
