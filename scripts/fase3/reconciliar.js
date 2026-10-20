load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
const state = waitHealthy();
const database = connection('admin');
// La barrera majority garantiza que la replica recuperada alcanzo las escrituras previas.
database.control_laboratorio.insertOne({ _id: new ObjectId(), tipo: 'barrera-despues-caida', fecha: new Date() },
  { writeConcern: { w: 'majority', j: true, wtimeout: 15000 } });
const events = fs.readFileSync(path.join(evidenceDir, 'failover-escritor.jsonl'), 'utf8')
  .split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const run = events.find(e => e.run).run;
const control = JSON.parse(fs.readFileSync(path.join(evidenceDir, 'failover-control.json'), 'utf8'));
const confirmed = events.filter(e => e.event === 'insert_confirmado');
const ids = confirmed.map(e => e.id);
const persisted = database.resiliencia.countDocuments({ _id: { $in: ids } });
const interrupted = events.filter(e => e.event === 'insert_interrumpido');
const reconciled = interrupted.map(e => ({ id: e.id, persisted: database.resiliencia.countDocuments({ _id: e.id }) === 1 }));
const duringOutage = confirmed.filter(e => e.time > control.killedAt && e.time < control.restartedAt && e.primary === control.newPrimary);
check(confirmed.some(e => e.time < control.killedAt), 'Faltan inserciones anteriores a la caida');
check(duringOutage.length > 0, 'Faltan inserciones con el primario original detenido');
check(persisted === confirmed.length, 'No se conservaron todas las inserciones confirmadas');
const second = state.members.find(m => m.state === 'SECONDARY');
const replica = connection('admin', Number(second.name.split(':')[1]));
replica.getMongo().setReadPref('secondary');
const replicationDeadline = Date.now() + 30000;
let replicaCount;
do {
  replicaCount = replica.resiliencia.countDocuments({ _id: { $in: ids } });
  if (replicaCount === confirmed.length) break;
  sleep(500);
} while (Date.now() < replicationDeadline);
check(replicaCount === confirmed.length, 'La replica no contiene todas las inserciones confirmadas');
const report = { time: new Date().toISOString(), run, confirmed: confirmed.length, persisted,
  interrupted: interrupted.length, reconciled, writesDuringOutage: duringOutage.length,
  originalPrimary: control.originalPrimary, newPrimary: control.newPrimary,
  recoveredSecondary: second.name, passed: true };
save('failover-resumen.json', report);
emit('failover_verificado', report);
