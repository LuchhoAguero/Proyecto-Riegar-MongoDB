// Pegar en la consola de la conexion Administrador. Definir RIEGAR_ROOT antes.
if (db.getSiblingDB('admin').runCommand({ hello: 1 }).setName !== 'riegarRS') {
  throw new Error('Esta prueba solo corresponde al laboratorio riegarRS');
}
var estadoMotor = db.getSiblingDB('admin').runCommand({ replSetGetStatus: 1 });
var estadoCompass = {
  fecha: new Date().toISOString(), replicaSet: estadoMotor.set, termino: Number(estadoMotor.term),
  miembros: estadoMotor.members.map(function (m) {
    return { nodo: m.name, estado: m.stateStr, disponible: m.health === 1 };
  })
};
require('fs').writeFileSync(RIEGAR_ROOT + '/evidencias/fase3/compass/' +
  (typeof ARCHIVO_ESTADO === 'undefined' ? 'estado-inicial.json' : ARCHIVO_ESTADO),
  JSON.stringify(estadoCompass, null, 2) + '\n');
printjson(estadoCompass);
