// ============================================
// TASKS EXTENDED ROUTES
// Tasks mit Messages, Archive, etc.
// ============================================
// Enthält:
// - GET /api/tasks
// - GET /api/tasks/:id
// - POST /api/tasks
// - PUT /api/tasks/:id
// - DELETE /api/tasks/:id
// - GET /api/tasks/:id/messages
// - POST /api/tasks/:id/messages
// - POST /api/tasks/:id/archive
// - POST /api/tasks/:id/unarchive
// - GET /api/tasks/users/list
// ============================================

const express = require('express');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    db,
    globalDb,
    io,
    DATA_DIR
  } = deps;

  // Tasks-Datei Pfad
  const getTasksFile = (prefix = 'nexgen_') => path.join(DATA_DIR, `${prefix}tasks.json`);
  const getTaskMessagesFile = (prefix = 'nexgen_') => path.join(DATA_DIR, `${prefix}task_messages.json`);

  // Tasks initialisieren
  const initTasksData = (prefix = 'nexgen_') => {
    const tasksFile = getTasksFile(prefix);
    const messagesFile = getTaskMessagesFile(prefix);
    
    if (!fs.existsSync(tasksFile)) {
      fs.writeFileSync(tasksFile, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(messagesFile)) {
      fs.writeFileSync(messagesFile, JSON.stringify([], null, 2));
    }
  };

  // Helper: Tasks laden
  const loadTasks = (prefix) => {
    initTasksData(prefix);
    return JSON.parse(fs.readFileSync(getTasksFile(prefix), 'utf-8'));
  };

  // Helper: Tasks speichern
  const saveTasks = (prefix, tasks) => {
    fs.writeFileSync(getTasksFile(prefix), JSON.stringify(tasks, null, 2));
  };

  // Helper: Messages laden
  const loadMessages = (prefix) => {
    initTasksData(prefix);
    return JSON.parse(fs.readFileSync(getTaskMessagesFile(prefix), 'utf-8'));
  };

  // Helper: Messages speichern
  const saveMessages = (prefix, messages) => {
    fs.writeFileSync(getTaskMessagesFile(prefix), JSON.stringify(messages, null, 2));
  };


  // ════════════════════════════════════════════
  // GET /api/tasks
  // Alle Tasks abrufen
  // ════════════════════════════════════════════
  router.get('/api/tasks', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      
      // Filter: archived, assignee, status
      let filtered = tasks;
      
      if (req.query.archived === 'true') {
        filtered = filtered.filter(t => t.archived);
      } else if (req.query.archived !== 'all') {
        filtered = filtered.filter(t => !t.archived);
      }
      
      if (req.query.assignee) {
        filtered = filtered.filter(t => t.assignee === req.query.assignee);
      }
      
      if (req.query.status) {
        filtered = filtered.filter(t => t.status === req.query.status);
      }
      
      res.json(filtered);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/tasks/:id
  // Einzelne Task abrufen
  // ════════════════════════════════════════════
  router.get('/api/tasks/:id', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      const task = tasks.find(t => t.id === req.params.id);
      
      if (!task) {
        return res.status(404).json({ error: 'Task nicht gefunden' });
      }
      
      res.json(task);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/tasks
  // Neue Task erstellen
  // ════════════════════════════════════════════
  router.post('/api/tasks', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      
      const newTask = {
        id: uuidv4(),
        ...req.body,
        createdAt: new Date().toISOString(),
        createdBy: req.user?.id || req.user?.email,
        updatedAt: new Date().toISOString(),
        archived: false,
        status: req.body.status || 'open'
      };
      
      tasks.push(newTask);
      saveTasks(prefix, tasks);
      
      io.emit('data_updated', { type: 'task', action: 'create', data: newTask, prefix });
      
      res.status(201).json(newTask);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // PUT /api/tasks/:id
  // Task aktualisieren
  // ════════════════════════════════════════════
  router.put('/api/tasks/:id', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      const index = tasks.findIndex(t => t.id === req.params.id);
      
      if (index === -1) {
        return res.status(404).json({ error: 'Task nicht gefunden' });
      }
      
      tasks[index] = {
        ...tasks[index],
        ...req.body,
        id: req.params.id,
        updatedAt: new Date().toISOString()
      };
      
      saveTasks(prefix, tasks);
      
      io.emit('data_updated', { type: 'task', action: 'update', data: tasks[index], prefix });
      
      res.json(tasks[index]);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // DELETE /api/tasks/:id
  // Task löschen
  // ════════════════════════════════════════════
  router.delete('/api/tasks/:id', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      const index = tasks.findIndex(t => t.id === req.params.id);
      
      if (index === -1) {
        return res.status(404).json({ error: 'Task nicht gefunden' });
      }
      
      const deleted = tasks.splice(index, 1)[0];
      saveTasks(prefix, tasks);
      
      // Auch Messages löschen
      const messages = loadMessages(prefix);
      const filteredMessages = messages.filter(m => m.taskId !== req.params.id);
      saveMessages(prefix, filteredMessages);
      
      io.emit('data_updated', { type: 'task', action: 'delete', data: deleted, prefix });
      
      res.json({ success: true, deleted });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /api/tasks/:id/messages
  // Messages einer Task abrufen
  // ════════════════════════════════════════════
  router.get('/api/tasks/:id/messages', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const messages = loadMessages(prefix);
      const taskMessages = messages.filter(m => m.taskId === req.params.id);
      
      res.json(taskMessages.sort((a, b) => 
        new Date(a.createdAt) - new Date(b.createdAt)
      ));
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/tasks/:id/messages
  // Neue Message zu einer Task
  // ════════════════════════════════════════════
  router.post('/api/tasks/:id/messages', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      const task = tasks.find(t => t.id === req.params.id);
      
      if (!task) {
        return res.status(404).json({ error: 'Task nicht gefunden' });
      }
      
      const messages = loadMessages(prefix);
      
      const newMessage = {
        id: uuidv4(),
        taskId: req.params.id,
        content: req.body.content,
        author: req.user?.name || req.user?.email || 'Unbekannt',
        authorId: req.user?.id || req.user?.email,
        createdAt: new Date().toISOString(),
        attachments: req.body.attachments || []
      };
      
      messages.push(newMessage);
      saveMessages(prefix, messages);
      
      io.emit('task_message', { taskId: req.params.id, message: newMessage, prefix });
      
      res.status(201).json(newMessage);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/tasks/:id/archive
  // Task archivieren
  // ════════════════════════════════════════════
  router.post('/api/tasks/:id/archive', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      const index = tasks.findIndex(t => t.id === req.params.id);
      
      if (index === -1) {
        return res.status(404).json({ error: 'Task nicht gefunden' });
      }
      
      tasks[index].archived = true;
      tasks[index].archivedAt = new Date().toISOString();
      tasks[index].updatedAt = new Date().toISOString();
      
      saveTasks(prefix, tasks);
      
      io.emit('data_updated', { type: 'task', action: 'archive', data: tasks[index], prefix });
      
      res.json(tasks[index]);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/tasks/:id/unarchive
  // Task aus Archiv holen
  // ════════════════════════════════════════════
  router.post('/api/tasks/:id/unarchive', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const tasks = loadTasks(prefix);
      const index = tasks.findIndex(t => t.id === req.params.id);
      
      if (index === -1) {
        return res.status(404).json({ error: 'Task nicht gefunden' });
      }
      
      tasks[index].archived = false;
      delete tasks[index].archivedAt;
      tasks[index].updatedAt = new Date().toISOString();
      
      saveTasks(prefix, tasks);
      
      io.emit('data_updated', { type: 'task', action: 'unarchive', data: tasks[index], prefix });
      
      res.json(tasks[index]);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/tasks/users/list
  // Alle User für Task-Zuweisung
  // ════════════════════════════════════════════
  router.get('/api/tasks/users/list', authenticateToken, (req, res) => {
    try {
      const users = globalDb.users.getAll();
      
      const safeUsers = users.map(u => ({
        id: u.id || u.email,
        name: u.name || u.email,
        email: u.email,
        role: u.role
      }));
      
      res.json(safeUsers);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ Tasks Extended Routes (10 Endpunkte)');
  return router;
};
