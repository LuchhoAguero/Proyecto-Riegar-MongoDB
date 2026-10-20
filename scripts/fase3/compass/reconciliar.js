// Consulta final en Compass. La lectura del secundario se verifica aparte con verificar.js.
var evidenciaCompass = JSON.parse(require('fs').readFileSync(RIEGAR_ROOT + '/evidencias/fase3/compass/verificacion.json', 'utf8'));
var eventosCompass = JSON.parse(require('fs').readFileSync(RIEGAR_ROOT + '/evidencias/fase3/compass/escritor.json', 'utf8'));
var idsConfirmadosCompass = eventosCompass.filter(function (e) { return e.estado === 'CONFIRMADO'; })
  .map(function (e) { return e.id; });
if (db.getSiblingDB('admin').runCommand({ hello: 1 }).setName !== 'riegarRS') {
  throw new Error('Seleccionar la conexion del laboratorio');
}
var persistidosCompass = db.getSiblingDB('riegar_db').resiliencia.countDocuments({ _id: { $in: idsConfirmadosCompass } });
if (persistidosCompass !== evidenciaCompass.confirmados) throw new Error('Faltan escrituras confirmadas');
var resumenCompass = {
  run: evidenciaCompass.run,
  primarioAntes: evidenciaCompass.primarioOriginal,
  primarioAhora: db.getSiblingDB('admin').runCommand({ hello: 1 }).primary,
  confirmadosPorEscritor: evidenciaCompass.confirmados,
  persistidosConsultaActualCompass: persistidosCompass,
  secundarioVerificadoExternamente: evidenciaCompass.persistidosSecundario,
  confirmadosDuranteCaida: evidenciaCompass.confirmadosDuranteCaida,
  interrupcionesReconciliadas: evidenciaCompass.interrumpidos,
  escenariosACIDAprobados: evidenciaCompass.escenariosACIDAprobados,
  accesoAnonimoCompass: evidenciaCompass.accesoAnonimoCompass,
  original27017Conservado: evidenciaCompass.original27017Conservado,
  resultado: 'PASS'
};
require('fs').writeFileSync(RIEGAR_ROOT + '/evidencias/fase3/compass/reconciliacion-compass.json',
  JSON.stringify(resumenCompass, null, 2) + '\n');
printjson(resumenCompass);
