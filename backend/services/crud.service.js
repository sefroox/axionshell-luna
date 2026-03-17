// ============================================
// CRUD ROUTES GENERATOR
// Extrahiert aus server.js Zeile 1036-1222
// ============================================

/**
 * Erstellt CRUD-Service mit Dependencies
 * @param {Object} deps - Dependencies (authenticateToken, io, getTenantDb, etc.)
 */
const createCrudService = (deps) => {
  const { 
    authenticateToken, 
    io, 
    getTenantDb, 
    logActivity, 
    getNextNumber, 
    getNextNumberForTenant 
  } = deps;

  // ============================================
  // STANDARD CRUD ROUTES (für globale DBs)
  // Aus server.js Zeile 1036-1104
  // ============================================
  const createCrudRoutes = (router, basePath, database, options = {}) => {
    router.get(basePath, authenticateToken, (req, res) => {
      res.json(database.getAll());
    });

    router.get(`${basePath}/:id`, authenticateToken, (req, res) => {
      const item = database.getById(req.params.id);
      res.json(item || null);
    });

    router.post(basePath, authenticateToken, async (req, res) => {
      const data = { ...req.body };
      if (options.autoNumber) {
        data.number = data.number || getNextNumber(options.autoNumber);
      }
      if (options.createdBy) {
        data.createdBy = req.user?.id;
      }
      const item = database.create(data);
      
      // WebSocket Broadcast
      if (options.socketType) {
        io.emit('data_updated', { type: options.socketType, action: 'create', data: item });
      }
      
      // Post-save callback
      if (options.postSave) {
        await options.postSave(item, 'create');
      }
      
      res.json(item);
    });

    router.put(`${basePath}/:id`, authenticateToken, async (req, res) => {
      const item = database.update(req.params.id, req.body);
      if (options.socketType) {
        io.emit('data_updated', { type: options.socketType, action: 'update', data: item });
      }
      
      // Post-save callback
      if (options.postSave && item) {
        await options.postSave(item, 'update');
      }
      
      res.json(item || { success: false });
    });

    router.delete(`${basePath}/:id`, authenticateToken, async (req, res) => {
      // preDelete callback - vor dem Löschen ausführen (z.B. Dateien löschen)
      if (options.preDelete) {
        const item = database.getById(req.params.id);
        if (item) {
          await options.preDelete(item);
        }
      }
      
      const deleted = database.delete(req.params.id);
      if (options.socketType) {
        io.emit('data_updated', { type: options.socketType, action: 'delete', data: { id: req.params.id } });
      }
      
      // postDelete callback - nach dem Löschen ausführen
      if (options.postDelete && deleted) {
        await options.postDelete(null, 'delete');
      }
      
      res.json({ success: !!deleted });
    });
  };

  // ============================================
  // MULTI-TENANT CRUD ROUTES
  // Aus server.js Zeile 1106-1222
  // ============================================
  const createTenantCrudRoutes = (router, basePath, dbType, options = {}) => {
    // Modul-Name für Audit-Log
    const moduleName = options.auditModule || dbType;
    
    router.get(basePath, authenticateToken, (req, res) => {
      const prefix = req.prefix;
      const database = getTenantDb(dbType, prefix);
      res.json(database.getAll());
    });

    router.get(`${basePath}/:id`, authenticateToken, (req, res) => {
      const prefix = req.prefix;
      const database = getTenantDb(dbType, prefix);
      const item = database.getById(req.params.id);
      res.json(item || null);
    });

    router.post(basePath, authenticateToken, async (req, res) => {
      const prefix = req.prefix;
      const database = getTenantDb(dbType, prefix);
      const data = { ...req.body };
      
      // Validate data if validator provided
      if (options.validate) {
        const validation = options.validate(data, 'create');
        if (!validation.valid) {
          return res.status(400).json({ 
            error: validation.error || 'Validierung fehlgeschlagen',
            field: validation.field,
            requiredFields: validation.requiredFields
          });
        }
      }
      
      if (options.autoNumber) {
        const seqDb = getTenantDb('sequences', prefix);
        data.number = data.number || getNextNumberForTenant(options.autoNumber, seqDb);
      }
      if (options.createdBy) {
        data.createdBy = req.user?.id;
      }
      const item = database.create(data);
      
      // WebSocket Broadcast with prefix
      if (options.socketType) {
        io.emit('data_updated', { type: options.socketType, action: 'create', data: item, prefix });
      }
      
      // AUDIT LOG
      logActivity('create', moduleName, {
        id: item.id,
        number: item.number,
        name: item.name || item.companyName || item.supplier || item.customer || item.title,
        amount: item.grossAmount || item.amount
      }, req.user, prefix);
      
      // Post-save callback
      if (options.postSave) {
        await options.postSave(item, 'create', prefix);
      }
      
      res.json(item);
    });

    router.put(`${basePath}/:id`, authenticateToken, async (req, res) => {
      const prefix = req.prefix;
      const database = getTenantDb(dbType, prefix);
      
      // Validate data if validator provided
      if (options.validate) {
        const validation = options.validate(req.body, 'update');
        if (!validation.valid) {
          return res.status(400).json({ 
            error: validation.error || 'Validierung fehlgeschlagen',
            field: validation.field,
            requiredFields: validation.requiredFields
          });
        }
      }
      
      const oldItem = database.getById(req.params.id);
      const item = database.update(req.params.id, req.body);
      
      if (options.socketType) {
        io.emit('data_updated', { type: options.socketType, action: 'update', data: item, prefix });
      }
      
      // AUDIT LOG
      if (item) {
        logActivity('update', moduleName, {
          id: item.id,
          number: item.number,
          name: item.name || item.companyName || item.supplier || item.customer || item.title,
          changes: Object.keys(req.body).filter(k => k !== 'id')
        }, req.user, prefix);
      }
      
      // Post-save callback
      if (options.postSave && item) {
        await options.postSave(item, 'update', prefix);
      }
      
      res.json(item || { success: false });
    });

    router.delete(`${basePath}/:id`, authenticateToken, async (req, res) => {
      const prefix = req.prefix;
      const database = getTenantDb(dbType, prefix);
      
      // Item vor dem Löschen holen für Audit-Log
      const itemToDelete = database.getById(req.params.id);
      
      // preDelete callback
      if (options.preDelete) {
        if (itemToDelete) {
          await options.preDelete(itemToDelete, prefix);
        }
      }
      
      const deleted = database.delete(req.params.id);
      if (options.socketType) {
        io.emit('data_updated', { type: options.socketType, action: 'delete', data: { id: req.params.id }, prefix });
      }
      
      // AUDIT LOG
      if (deleted && itemToDelete) {
        logActivity('delete', moduleName, {
          id: req.params.id,
          number: itemToDelete.number,
          name: itemToDelete.name || itemToDelete.companyName || itemToDelete.supplier || itemToDelete.customer || itemToDelete.title
        }, req.user, prefix);
      }
      
      // postDelete callback
      if (options.postDelete && deleted) {
        await options.postDelete(null, 'delete', prefix);
      }
      
      res.json({ success: !!deleted });
    });
  };

  return {
    createCrudRoutes,
    createTenantCrudRoutes
  };
};

module.exports = createCrudService;
