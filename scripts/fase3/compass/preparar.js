// Definir RIEGAR_ROOT en la consola antes de evaluar este archivo.
// No abre conexiones nuevas ni contiene credenciales: usa la conexion de Compass.
globalThis.F3 = {
  comprobar: function (condition, message) { if (!condition) throw new Error(message); },
  validar: function () {
    F3.comprobar(db.getSiblingDB('admin').runCommand({ hello: 1 }).setName === 'riegarRS',
      'Seleccionar una conexion del laboratorio riegarRS; nunca ejecutar sobre 27017');
  },
  guardar: function (name, value) {
    require('fs').writeFileSync(RIEGAR_ROOT + '/evidencias/fase3/compass/' + name,
      JSON.stringify(value, null, 2) + '\n');
  },
  estado: function (name) {
    F3.validar();
    var status = db.getSiblingDB('admin').runCommand({ replSetGetStatus: 1 });
    F3.comprobar(status.ok === 1, 'No se pudo consultar la topologia');
    var result = { fecha: new Date().toISOString(), replicaSet: status.set,
      termino: Number(status.term), miembros: status.members.map(function (m) {
        return { nodo: m.name, estado: m.stateStr, disponible: m.health === 1 };
      }) };
    F3.guardar(name, result);
    printjson(result);
  },
  transaccion: function (fallo) {
    F3.validar();
    var database = db.getSiblingDB('riegar_db');
    var users = database.runCommand({ connectionStatus: 1 }).authInfo.authenticatedUsers;
    F3.comprobar(users.some(function (u) { return u.user === 'riegar_app'; }),
      'Usar la conexion RiegAR Fase 3 - Aplicacion');
    var before = database.fincas.findOne({ finca_id: 'FIN002' });
    var eventsBefore = database.riegos.countDocuments({});
    var operation = new ObjectId().toHexString();
    var session = database.getMongo().startSession();
    var tx = session.getDatabase('riegar_db');
    var started = false;
    try {
      session.startTransaction({ readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority', j: true, wtimeout: 15000 }, maxCommitTimeMS: 15000 });
      started = true;
      var update = tx.fincas.updateOne({ finca_id: 'FIN002', estado: 'activa' },
        { $inc: { cantidad_riegos: 1 } });
      F3.comprobar(update.matchedCount === 1, 'Finca no habilitada');
      tx.riegos.insertOne({ _id: operation, finca_id: 'FIN002', fecha: new Date(),
        duracion_minutos: 30, origen: 'compass-fase3' });
      if (fallo) throw new Error('FALLO_NEGOCIO_PROVOCADO');
      session.commitTransaction();
      started = false;
    } catch (error) {
      if (error.hasErrorLabel && error.hasErrorLabel('UnknownTransactionCommitResult')) {
        printjson({ operacion: operation, resultado: 'COMMIT_INCIERTO_RECONCILIAR' });
        throw error;
      }
      if (started) {
        try { session.abortTransaction(); }
        catch (abortError) { if (abortError.code !== 251) throw abortError; }
      }
      if (!fallo || error.message !== 'FALLO_NEGOCIO_PROVOCADO') throw error;
    } finally { session.endSession(); }
    var after = database.fincas.findOne({ finca_id: 'FIN002' });
    var eventsAfter = database.riegos.countDocuments({});
    var exists = database.riegos.findOne({ _id: operation }) !== null;
    F3.comprobar(after.cantidad_riegos === before.cantidad_riegos + (fallo ? 0 : 1), 'Contador incorrecto');
    F3.comprobar(eventsAfter === eventsBefore + (fallo ? 0 : 1), 'Historial incorrecto');
    F3.comprobar(exists === !fallo, 'Resultado incorrecto del evento');
    if (fallo) F3.comprobar(EJSON.stringify(before) === EJSON.stringify(after), 'Rollback incompleto');
    var result = { fecha: new Date().toISOString(), escenario: fallo ? 'FALLO_PROVOCADO' : 'EXITO',
      control: fallo ? 'abortTransaction()' : 'commitTransaction()', usuario: 'riegar_app',
      operacion: operation, contadorAntes: before.cantidad_riegos, contadorDespues: after.cantidad_riegos,
      eventosAntes: eventsBefore, eventosDespues: eventsAfter, eventoExiste: exists,
      documentoCompletoIntacto: fallo ? EJSON.stringify(before) === EJSON.stringify(after) : null,
      resultado: 'PASS' };
    F3.guardar(fallo ? 'transaccion-rollback.json' : 'transaccion-commit.json', result);
    printjson(result);
  },
  seguridad: function () {
    F3.validar();
    var database = db.getSiblingDB('riegar_db');
    var results = [];
    function denied(name, action) {
      var code = null;
      try { var reply = action(); code = reply && reply.code; } catch (error) { code = error.code; }
      F3.comprobar(code === 13, 'Se esperaba Unauthorized en ' + name);
      results.push({ prueba: name, codigo: code, resultado: 'PASS' });
    }
    var users = database.runCommand({ connectionStatus: 1 }).authInfo.authenticatedUsers;
    if (users.length === 0) {
      denied('lectura anonima de fincas', function () { return database.runCommand({ find: 'fincas', filter: {}, limit: 1 }); });
      denied('escritura anonima de riegos', function () { return database.runCommand({ insert: 'riegos', documents: [{ _id: new ObjectId() }] }); });
      var anonymous = { fecha: new Date().toISOString(), autenticados: users, pruebas: results };
      F3.guardar('seguridad-anonimo.json', anonymous);
      printjson(anonymous);
      return;
    }
    F3.comprobar(users.some(function (u) { return u.user === 'riegar_app'; }), 'Usar la conexion Aplicacion o Sin autenticacion');
    F3.comprobar(database.fincas.countDocuments({}) === 10, 'La aplicacion debe leer las fincas');
    results.push({ prueba: 'lectura autorizada en riegar_db', resultado: 'PASS' });
    denied('lectura de admin.system.users', function () { return database.getSiblingDB('admin').runCommand({ find: 'system.users', filter: {} }); });
    denied('escritura fuera de riegar_db', function () { return database.getSiblingDB('otra_base').runCommand({ insert: 'prueba', documents: [{ _id: new ObjectId() }] }); });
    denied('administracion de usuarios', function () { return database.runCommand({ usersInfo: 1 }); });
    var app = { fecha: new Date().toISOString(), autenticados: users, pruebas: results };
    F3.guardar('seguridad-aplicacion.json', app);
    printjson(app);
  },
  escribir: function () {
    F3.validar();
    var database = db.getSiblingDB('riegar_db');
    var run = new ObjectId().toHexString();
    var deadline = Date.now() + 60000;
    var events = [];
    F3.guardar('escritor-inicio.json', { run: run, fecha: new Date().toISOString() });
    for (var seq = 1; Date.now() < deadline; seq++) {
      var id = run + ':' + seq;
      var event = { fecha: new Date().toISOString(), run: run, secuencia: seq, id: id };
      try {
        database.resiliencia.insertOne({ _id: id, run: run, seq: seq, origen: 'compass', fecha: new Date() },
          { writeConcern: { w: 1, j: true, wtimeout: 2000 } });
        event.primario = database.getSiblingDB('admin').runCommand({ hello: 1 }).primary;
        event.estado = 'CONFIRMADO';
      } catch (error) { event.estado = 'INTERRUMPIDO'; event.codigo = error.code || null; }
      events.push(event);
      print(event.fecha + ' | #' + seq + ' | ' + event.estado + ' | ' + (event.primario || 'eleccion en curso'));
      F3.guardar('escritor.json', events);
      sleep(500);
    }
    print('ESCRITOR FINALIZADO | ' + run);
  }
};
db = db.getSiblingDB('riegar_db');
F3.validar();
print('Fase 3 preparada en Compass. Conexion actual: riegarRS / riegar_db.');
