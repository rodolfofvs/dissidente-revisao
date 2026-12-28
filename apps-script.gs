/**
 * Back-end do editor de revisão (Google Apps Script, ligado a uma planilha).
 * Usa a planilha ativa e a aba "marcacoes" (colunas: id, json, updatedAt).
 *   GET  ?action=list                      -> array JSON com todos os itens
 *   POST {"action":"upsert","item":{...}}  -> grava/atualiza (só se updatedAt >= o que já existe)
 *   POST {"action":"delete","id":"..."}    -> remove a linha
 * O POST chega como text/plain (evita preflight de CORS).
 */
var ABA = 'marcacoes';

function aba_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ABA);
  if (!sh) {
    sh = ss.insertSheet(ABA);
    sh.appendRow(['id', 'json', 'updatedAt']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function resposta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var acao = (e && e.parameter && e.parameter.action) || 'list';
  if (acao !== 'list') return resposta_({ ok: false, erro: 'acao desconhecida' });
  var sh = aba_();
  var ultima = sh.getLastRow();
  var itens = [];
  if (ultima >= 2) {
    var linhas = sh.getRange(2, 1, ultima - 1, 3).getValues();
    linhas.forEach(function (l) {
      try { itens.push(JSON.parse(l[1])); } catch (err) { /* linha estragada: ignora */ }
    });
  }
  return resposta_(itens);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return resposta_({ ok: false, erro: 'ocupado, tente de novo' });
  }
  try {
    var corpo = JSON.parse(e.postData.contents);
    var sh = aba_();
    var ultima = sh.getLastRow();
    var ids = ultima >= 2 ? sh.getRange(2, 1, ultima - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];

    if (corpo.action === 'upsert' && corpo.item && corpo.item.id != null) {
      var id = String(corpo.item.id);
      var upd = Number(corpo.item.updatedAt) || 0;
      var pos = ids.indexOf(id);
      if (pos >= 0) {
        var atual = Number(sh.getRange(pos + 2, 3).getValue()) || 0;
        if (atual > upd) return resposta_({ ok: true, ignorado: true });
        sh.getRange(pos + 2, 1, 1, 3).setValues([[id, JSON.stringify(corpo.item), upd]]);
      } else {
        sh.appendRow([id, JSON.stringify(corpo.item), upd]);
      }
      return resposta_({ ok: true });
    }

    if (corpo.action === 'delete' && corpo.id != null) {
      var p = ids.indexOf(String(corpo.id));
      if (p >= 0) sh.deleteRow(p + 2);
      return resposta_({ ok: true });
    }

    return resposta_({ ok: false, erro: 'acao desconhecida' });
  } catch (err2) {
    return resposta_({ ok: false, erro: String(err2) });
  } finally {
    lock.releaseLock();
  }
}
