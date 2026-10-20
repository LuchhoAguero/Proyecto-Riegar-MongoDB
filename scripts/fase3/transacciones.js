load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
waitHealthy();
const database = connection();
const results = [];
// Una operacion de negocio afecta DOS documentos en DOS colecciones:
// el contador de la finca y el registro independiente del riego.
for (const fail of [false, true]) {
  const operation = new ObjectId().toHexString();
  const before = database.fincas.findOne({ finca_id: 'FIN002' });
  const countBefore = database.riegos.countDocuments({});
  check(before && before.estado === 'activa', 'FIN002 debe existir y estar activa');
  const session = database.getMongo().startSession();
  const transactionalDb = session.getDatabase('riegar_db');
  let outcome;
  let transactionStarted = false;
  try {
    // Snapshot consistente; confirmacion durable por los DOS miembros con datos.
    session.startTransaction({ readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority', j: true, wtimeout: 15000 }, maxCommitTimeMS: 15000 });
    transactionStarted = true;
    const changed = transactionalDb.fincas.updateOne(
      { finca_id: 'FIN002', estado: 'activa' }, { $inc: { cantidad_riegos: 1 } });
    check(changed.matchedCount === 1, 'La finca no esta habilitada para regar');
    transactionalDb.riegos.insertOne({ _id: operation, finca_id: 'FIN002',
      fecha: new Date(), duracion_minutos: 30, origen: 'laboratorio-fase3' });
    // El fallo se provoca DESPUES de ambas escrituras, antes del commit.
    if (fail) throw new Error('FALLO_NEGOCIO_PROVOCADO');
    session.commitTransaction();
    transactionStarted = false;
    outcome = 'commitTransaction';
  } catch (error) {
    // No se repite automaticamente la transaccion ni un commit de resultado incierto.
    // Las etiquetas de error permiten distinguir el fallo deliberado de un problema real.
    if (error.hasErrorLabel && error.hasErrorLabel('UnknownTransactionCommitResult')) {
      emit('commit_incierto', { operation, code: error.code || null });
      throw new Error('Reconciliar por operation antes de una nueva ejecucion');
    }
    if (transactionStarted) {
      try { session.abortTransaction(); }
      catch (abortError) {
        // Un error del servidor puede haber abortado la transaccion antes.
        if (abortError.code !== 251) throw abortError;
      }
    }
    if (!fail || error.message !== 'FALLO_NEGOCIO_PROVOCADO') throw error;
    outcome = 'abortTransaction';
  } finally {
    session.endSession();
  }
  // Lectura externa a la sesion: comprueba lo que efectivamente quedo persistido.
  const after = database.fincas.findOne({ finca_id: 'FIN002' });
  const countAfter = database.riegos.countDocuments({});
  const inserted = database.riegos.findOne({ _id: operation });
  check(after.cantidad_riegos === before.cantidad_riegos + (fail ? 0 : 1), 'Contador inconsistente');
  check(countAfter === countBefore + (fail ? 0 : 1), 'Cantidad de registros inconsistente');
  check(fail ? inserted === null : inserted !== null, 'Registro de riego inconsistente');
  if (fail) check(EJSON.stringify(before) === EJSON.stringify(after), 'Rollback incompleto de la finca');
  const result = { scenario: fail ? 'fallo_provocado' : 'exito', operation, outcome,
    counterBefore: before.cantidad_riegos, counterAfter: after.cantidad_riegos,
    recordsBefore: countBefore, recordsAfter: countAfter,
    documentUnchanged: fail ? EJSON.stringify(before) === EJSON.stringify(after) : false, passed: true };
  results.push(result);
  emit('transaccion_verificada', result);
}
save('transacciones.json', { time: new Date().toISOString(), results });
