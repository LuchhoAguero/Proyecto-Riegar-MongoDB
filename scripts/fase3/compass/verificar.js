// Verificacion independiente en Mongosh externo, luego de la demostracion en Compass.
load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
const directory = path.join(root, 'evidencias', 'fase3', 'compass');
const readEvidence = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const events = readEvidence('escritor.json');
const control = readEvidence('control-caida.json');
check(events.length > 0 && events.every(e => e.run === control.run), 'Corridas mezcladas');
const confirmed = events.filter(e => e.estado === 'CONFIRMADO');
const interrupted = events.filter(e => e.estado === 'INTERRUMPIDO');
const duringOutage = confirmed.filter(e => e.fecha > control.caida && e.fecha < control.reinicio && e.primario === control.nuevoPrimarioEsperado);
check(confirmed.some(e => e.fecha < control.caida), 'Faltan confirmaciones previas a la caida');
check(duringOutage.length > 0, 'No se demostro continuidad con el nodo original detenido');
const state = waitHealthy();
const database = connection('admin');
database.control_laboratorio.insertOne({ _id: new ObjectId(), origen: 'barrera-final-compass', fecha: new Date() },
  { writeConcern: { w: 'majority', j: true, wtimeout: 15000 } });
const ids = confirmed.map(e => e.id);
const primaryCount = database.resiliencia.countDocuments({ _id: { $in: ids } });
check(primaryCount === ids.length, 'Faltan escrituras confirmadas en el primario');
const second = state.members.find(m => m.state === 'SECONDARY');
const replica = connection('admin', Number(second.name.split(':')[1]));
replica.getMongo().setReadPref('secondary');
let replicaCount;
const deadline = Date.now() + 30000;
do {
  replicaCount = replica.resiliencia.countDocuments({ _id: { $in: ids } });
  if (replicaCount === ids.length) break;
  sleep(500);
} while (Date.now() < deadline);
check(replicaCount === ids.length, 'La replica recuperada no contiene todas las confirmaciones');
const commit = readEvidence('transaccion-commit.json');
const rollback = readEvidence('transaccion-rollback.json');
check(commit.resultado === 'PASS' && rollback.resultado === 'PASS' && rollback.documentoCompletoIntacto, 'Fallo ACID');
const security = readEvidence('seguridad-aplicacion.json');
check(security.pruebas.length === 4 && security.pruebas.every(p => p.resultado === 'PASS'), 'Fallo de privilegios');
const anonymous = readEvidence('seguridad-anonimo-compass.json');
check(anonymous.resultado === 'RECHAZADO', 'Falta evidencia del rechazo de Compass');
// La captura de la interfaz es evidencia manual; la autorizacion del motor se
// vuelve a comprobar aqui con una operacion anonima real, no con un marcador JSON.
let anonymousCode;
try {
  const anonymousDatabase = connect('mongodb://localhost:27117,localhost:27118/riegar_db?replicaSet=riegarRS&serverSelectionTimeoutMS=3000');
  const reply = anonymousDatabase.runCommand({ find: 'fincas', filter: {}, limit: 1 });
  anonymousCode = reply.code;
} catch (error) { anonymousCode = error.code; }
check(anonymousCode === 13, 'El motor no rechazo una consulta anonima real');
const original = connect('mongodb://127.0.0.1:27017/riegar_db?directConnection=true&serverSelectionTimeoutMS=3000');
check(original.fincas.countDocuments({}) === 10 && original.usuarios.countDocuments({}) === 10 &&
  original.fincas.findOne({ finca_id: 'FIN002' }).cantidad_riegos === 15, 'La referencia original cambio');
const report = { fecha: new Date().toISOString(), run: control.run, primarioOriginal: control.primarioOriginal,
  nuevoPrimario: control.nuevoPrimarioEsperado, caida: control.caida, reinicio: control.reinicio,
  confirmados: confirmed.length, persistidosPrimario: primaryCount, persistidosSecundario: replicaCount,
  interrumpidos: interrupted.length, reconciliados: interrupted.map(e => ({ id: e.id, persistido: database.resiliencia.countDocuments({ _id: e.id }) === 1 })),
  confirmadosDuranteCaida: duringOutage.length, escenariosACIDAprobados: 2, pruebasPermisosAprobadas: security.pruebas.length,
  accesoAnonimoCompass: anonymous.resultado, codigoConsultaAnonimaMotor: anonymousCode,
  original27017Conservado: true, estadoFinal: state.members, resultado: 'PASS' };
fs.writeFileSync(path.join(directory, 'verificacion.json'), JSON.stringify(report, null, 2) + '\n');
print(JSON.stringify(report));
