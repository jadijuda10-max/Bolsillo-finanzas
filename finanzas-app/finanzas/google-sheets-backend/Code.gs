// ============================================================
// COFRE — Backend en Google Apps Script v3
// ============================================================
// INSTRUCCIONES:
// 1. Abre script.google.com → Nuevo proyecto
// 2. Borra todo y pega ESTE código completo
// 3. Guarda (Ctrl+S)
// 4. Implementar → Nueva implementación
//    - Tipo: Aplicación web
//    - Ejecutar como: Yo
//    - Acceso: Cualquier persona
// 5. Copia la URL y pégala en Cofre → Configuración → Google Sheets
// ============================================================

function doGet(e) {
  return processRequest(e);
}

function doPost(e) {
  return processRequest(e);
}

function processRequest(e) {
  var sheetName = 'Cofre_Data';
  var version = 3;

  try {
    var action = 'load';
    if (e && e.parameter && e.parameter.action) {
      action = e.parameter.action;
    }

    if (action === 'ping') {
      return respond({ ok: true, msg: 'OK', version: version });
    }

    if (action === 'load') {
      var data = readData(sheetName);
      return respond({ ok: true, data: data, version: version });
    }

    if (action === 'save') {
      var contents = '';
      if (e && e.postData && e.postData.contents) {
        contents = e.postData.contents;
      }
      if (!contents) {
        return respond({ ok: false, error: 'Sin datos en el body' });
      }
      var parsed = JSON.parse(contents);
      if (!parsed || !parsed.data) {
        return respond({ ok: false, error: 'Formato incorrecto' });
      }
      writeData(sheetName, parsed.data);
      return respond({ ok: true, savedAt: new Date().toISOString() });
    }

    return respond({ ok: false, error: 'Accion desconocida: ' + action });

  } catch (err) {
    return respond({ ok: false, error: err.toString() });
  }
}

function readData(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    return null;
  }
  var raw = sheet.getRange('A2').getValue();
  if (!raw || raw === '') {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function writeData(sheetName, data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange('A1').setValue('datos');
    sheet.getRange('B1').setValue('actualizado');
    sheet.hideSheet();
  }
  var json = JSON.stringify(data);
  sheet.getRange('A2').setValue(json);
  sheet.getRange('B2').setValue(new Date().toISOString());
}

function respond(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
