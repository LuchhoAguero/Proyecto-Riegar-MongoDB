load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
const database = connection();
const run = process.env.RIEGAR_RUN;
check(run, 'Falta identificador de ejecucion');
const end = Date.now() + 60000;
for (let seq = 1; Date.now() < end; seq++) {
  const id = `${run}:${seq}`;
  try {
    // w:1 permite demostrar disponibilidad con un unico miembro con datos.
    // No promete tolerar otra caida antes de que vuelva la replica.
    database.resiliencia.insertOne({ _id: id, run, seq, fecha: new Date() },
      { writeConcern: { w: 1, j: true, wtimeout: 2000 } });
    const hello = database.getSiblingDB('admin').runCommand({ hello: 1 });
    emit('insert_confirmado', { run, seq, id, primary: hello.primary, writeConcern: 'w:1,j:true' });
  } catch (error) {
    // Identificador unico y sin replay: una excepcion puede tener resultado incierto.
    emit('insert_interrumpido', { run, seq, id, code: error.code || null, name: error.name });
  }
  sleep(500);
}
emit('escritor_finalizado', { run });
