// Pegar en Mongosh de Compass conectado como riegar_app al Replica Set.
// Definir antes RIEGAR_ROOT con la ruta local del repositorio.
// Ejecutar FINAL.consulta(1) hasta FINAL.consulta(8), en ese orden.
// Las escrituras usan una finca temporal propia; no modifican las fincas reales.
globalThis.FINAL = {
  comprobar: function (condition, message) { if (!condition) throw new Error(message); },
  validar: function () {
    var database = db.getSiblingDB('riegar_db');
    var hello = database.getSiblingDB('admin').runCommand({ hello: 1 });
    FINAL.comprobar(hello.setName === 'riegarRS', 'Usar riegarRS, nunca localhost:27017');
    var info = database.runCommand({ connectionStatus: 1 }).authInfo;
    FINAL.comprobar(info.authenticatedUsers.length === 1 &&
      info.authenticatedUsers[0].user === 'riegar_app' &&
      info.authenticatedUsers[0].db === 'riegar_db', 'Conectar como riegar_app');
    return database;
  },
  iniciar: function () {
    var database = FINAL.validar();
    FINAL.run = new ObjectId().toHexString();
    FINAL.codigo = 'FINAL_PRUEBA_' + FINAL.run;
    FINAL.paso = 0;
    FINAL.resultados = [];
    FINAL.base = { fincas: database.fincas.countDocuments({}), usuarios: database.usuarios.countDocuments({}) };
    FINAL.directorio = RIEGAR_ROOT + '/evidencias/final/consultas/' + FINAL.run;
    require('fs').mkdirSync(FINAL.directorio, { recursive: true });
    print('Preparado: riegarRS / riegar_db / riegar_app. Ejecutar FINAL.consulta(1)..(8).');
  },
  consulta: function (numero) {
    var database = FINAL.validar();
    FINAL.comprobar(numero === FINAL.paso + 1 && numero >= 1 && numero <= 8, 'Ejecutar los pasos 1 a 8 en orden; no repetir escrituras');
    var resultado = { paso: numero, run: FINAL.run, replicaSet: 'riegarRS', base: 'riegar_db', usuario: 'riegar_app' };
    var filtro, documentos, cambio, antes, despues;
    // Se materializan los cursores para verificar y conservar el resultado.
    if (numero === 1) {
      filtro = { estado: 'activa' };
      documentos = database.fincas.find(filtro, { _id: 0, finca_id: 1, estado: 1 }).sort({ finca_id: 1 }).toArray();
      FINAL.comprobar(documentos.length > 0 && documentos.every(function (d) { return d.estado === 'activa'; }), 'Filtro exacto incorrecto');
      resultado.titulo = 'Coincidencia exacta: fincas activas';
      resultado.mql = "db.fincas.find({estado:'activa'}, {_id:0,finca_id:1,estado:1}).sort({finca_id:1})";
    } else if (numero === 2) {
      filtro = { superficie_hectareas: { $gt: 20 } };
      documentos = database.fincas.find(filtro, { _id: 0, finca_id: 1, superficie_hectareas: 1 }).sort({ finca_id: 1 }).toArray();
      FINAL.comprobar(documentos.length > 0 && documentos.every(function (d) { return d.superficie_hectareas > 20; }), 'Comparacion incorrecta');
      resultado.titulo = 'Comparacion: fincas de mas de 20 hectareas';
      resultado.mql = "db.fincas.find({superficie_hectareas:{$gt:20}}, {_id:0,finca_id:1,superficie_hectareas:1}).sort({finca_id:1})";
    } else if (numero === 3) {
      filtro = { 'ubicacion.localidad': 'San Martin' };
      documentos = database.fincas.find(filtro, { _id: 0, finca_id: 1, 'ubicacion.localidad': 1 }).sort({ finca_id: 1 }).toArray();
      FINAL.comprobar(documentos.length > 0 && documentos.every(function (d) { return d.ubicacion.localidad === 'San Martin'; }), 'Notacion de punto incorrecta');
      resultado.titulo = 'Notacion de punto: fincas de San Martin';
      resultado.mql = "db.fincas.find({'ubicacion.localidad':'San Martin'}, {_id:0,finca_id:1,'ubicacion.localidad':1}).sort({finca_id:1})";
    } else if (numero === 4) {
      documentos = database.usuarios.find({ activo: true }, { _id: 0, nombre: 1, apellido: 1, email: 1, rol: 1 }).sort({ nombre: 1 }).toArray();
      FINAL.comprobar(documentos.length > 0 && documentos.every(function (d) { return !Object.prototype.hasOwnProperty.call(d, '_id'); }), 'Proyeccion incorrecta');
      resultado.titulo = 'Proyeccion: usuarios activos sin _id';
      resultado.mql = "db.usuarios.find({activo:true}, {_id:0,nombre:1,apellido:1,email:1,rol:1}).sort({nombre:1})";
    } else if (numero === 5) {
      filtro = { calculos_hidraulicos: { $elemMatch: { caudal_l_min: { $gt: 300 }, presion_bar: { $gte: 2.5 } } } };
      documentos = database.fincas.find(filtro, { _id: 0, finca_id: 1, calculos_hidraulicos: 1 }).sort({ finca_id: 1 }).toArray();
      FINAL.comprobar(documentos.length > 0 && documentos.every(function (d) {
        return d.calculos_hidraulicos.some(function (c) { return c.caudal_l_min > 300 && c.presion_bar >= 2.5; });
      }), 'Filtro de arreglo incorrecto');
      resultado.titulo = 'Arreglos: caudal y presion en el mismo calculo';
      resultado.mql = "db.fincas.find({calculos_hidraulicos:{$elemMatch:{caudal_l_min:{$gt:300},presion_bar:{$gte:2.5}}}}, {_id:0,finca_id:1,calculos_hidraulicos:1}).sort({finca_id:1})";
    } else {
      filtro = { finca_id: FINAL.codigo, registro_prueba: true, corrida_final: FINAL.run };
      if (numero === 6) {
        // Preparacion explicita de una fixture exclusiva de esta corrida.
        FINAL.comprobar(database.fincas.countDocuments({ finca_id: FINAL.codigo }) === 0, 'Ya existe la finca temporal');
        database.fincas.insertOne({ finca_id: FINAL.codigo, nombre_finca: 'Finca temporal de demostracion',
          registro_prueba: true, corrida_final: FINAL.run, estado: 'activa', cantidad_riegos: 0 }, { writeConcern: { w: 'majority' } });
        antes = database.fincas.findOne(filtro, { _id: 0 });
        FINAL.comprobar(!Object.prototype.hasOwnProperty.call(antes, 'revision_final'), 'El campo nuevo ya existia');
        cambio = database.fincas.updateOne(filtro, { $set: { estado: 'mantenimiento', revision_final: true } }, { writeConcern: { w: 'majority' } });
        despues = database.fincas.findOne(filtro, { _id: 0 });
        FINAL.comprobar(cambio.matchedCount === 1 && cambio.modifiedCount === 1 && despues.estado === 'mantenimiento' && despues.revision_final === true, 'No se verifico $set');
        resultado.titulo = '$set: modificar estado y agregar revision_final';
        resultado.mql = 'db.fincas.updateOne(' + JSON.stringify(filtro) + ', {$set:{estado:"mantenimiento",revision_final:true}})';
      } else if (numero === 7) {
        antes = database.fincas.findOne(filtro, { _id: 0 });
        FINAL.comprobar(antes !== null && antes.cantidad_riegos === 0, 'Estado previo inesperado');
        cambio = database.fincas.updateOne(filtro, { $inc: { cantidad_riegos: 1 } }, { writeConcern: { w: 'majority' } });
        despues = database.fincas.findOne(filtro, { _id: 0 });
        FINAL.comprobar(cambio.matchedCount === 1 && cambio.modifiedCount === 1 && despues.cantidad_riegos === antes.cantidad_riegos + 1, 'No se verifico $inc');
        resultado.titulo = '$inc: incrementar contador de prueba';
        resultado.mql = 'db.fincas.updateOne(' + JSON.stringify(filtro) + ', {$inc:{cantidad_riegos:1}})';
      } else {
        antes = database.fincas.findOne(filtro, { _id: 0 });
        FINAL.comprobar(antes !== null && antes.cantidad_riegos === 1, 'Falta el documento esperado');
        cambio = database.fincas.deleteOne(filtro, { writeConcern: { w: 'majority' } });
        despues = database.fincas.findOne(filtro, { _id: 0 });
        FINAL.comprobar(cambio.deletedCount === 1 && despues === null, 'No se verifico el borrado');
        FINAL.comprobar(database.fincas.countDocuments({}) === FINAL.base.fincas && database.usuarios.countDocuments({}) === FINAL.base.usuarios, 'Totales finales distintos');
        resultado.titulo = 'deleteOne: borrar exclusivamente la finca temporal';
        resultado.mql = 'db.fincas.deleteOne(' + JSON.stringify(filtro) + ')';
        resultado.totalesFinales = FINAL.base;
      }
      resultado.antes = antes;
      resultado.operacion = cambio;
      resultado.despues = despues;
    }
    if (documentos) { resultado.cantidad = documentos.length; resultado.documentos = documentos; }
    resultado.resultado = 'PASS';
    // Se guarda antes de avanzar: si hay un fallo de archivo, reconciliar la
    // escritura por FINAL.codigo en lugar de repetir el paso a ciegas.
    require('fs').writeFileSync(FINAL.directorio + '/0' + numero + '.json', JSON.stringify(resultado, null, 2) + '\n');
    FINAL.paso = numero;
    FINAL.resultados.push(resultado);
    if (numero === 8) require('fs').writeFileSync(FINAL.directorio + '/resumen.json', JSON.stringify({ run: FINAL.run,
      resultado: 'PASS', consultasAprobadas: FINAL.resultados.length, base: FINAL.base, temporalEliminado: true }, null, 2) + '\n');
    FINAL.mostrar(resultado);
  },
  mostrar: function (r) {
    // Vista compacta de los resultados reales; el JSON conserva el detalle.
    print('\n' + r.paso + '/8 - ' + r.titulo);
    print('Replica Set: ' + r.replicaSet + ' | DB: ' + r.base + ' | Usuario: ' + r.usuario);
    print('Corrida: ' + r.run);
    print('MQL: ' + r.mql);
    if (r.documentos) {
      print('Documentos encontrados: ' + r.cantidad);
      r.documentos.forEach(function (d) { print(JSON.stringify(d)); });
    } else {
      var resumen = function (d) { return d === null ? null : { estado: d.estado,
        cantidad_riegos: d.cantidad_riegos, revision_final: d.revision_final }; };
      print('Antes: ' + JSON.stringify(resumen(r.antes)));
      print('Operacion: ' + JSON.stringify(r.operacion));
      print('Despues: ' + JSON.stringify(resumen(r.despues)));
      if (r.totalesFinales) print('Totales finales: ' + JSON.stringify(r.totalesFinales));
    }
    print('Verificacion: ' + r.resultado);
  }
};
FINAL.iniciar();
