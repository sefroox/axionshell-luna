// ============================================
// JSON DATABASE HELPER (keine native Module!)
// Extrahiert aus server.js Zeile 129-215
// OPTIMIERT: Debounced async writes + bulkUpsert
// ============================================
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const { DATA_DIR } = require('../config/paths.config');

class JsonDB {
  constructor(filename) {
    this.filepath = path.join(DATA_DIR, filename);
    this.filename = filename;
    this.data = this.load();
    this._saveTimer = null;
    this._dirty = false;
    this._saving = false;
    console.log(`📂 ${filename}: ${Array.isArray(this.data) ? this.data.length : 'object'} Einträge geladen`);
  }

  load() {
    try {
      if (fs.existsSync(this.filepath)) {
        const content = fs.readFileSync(this.filepath, 'utf8');
        const parsed = JSON.parse(content);
        return parsed;
      }
    } catch (err) {
      console.error(`❌ Fehler beim Laden von ${this.filepath}:`, err.message);
    }
    return [];
  }

  // Debounced save - sammelt Writes und schreibt asynchron
  _scheduleSave() {
    this._dirty = true;
    if (this._saveTimer) return; // Bereits geplant
    
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._flushToDisk();
    }, 500); // 500ms sammeln, dann einmal schreiben
  }

  _flushToDisk() {
    if (!this._dirty || this._saving) return;
    this._dirty = false;
    this._saving = true;
    
    try {
      const dir = path.dirname(this.filepath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      
      const jsonStr = JSON.stringify(this.data, null, 2);
      
      // Asynchroner Write - blockiert Event-Loop nicht
      fs.writeFile(this.filepath, jsonStr, 'utf8', (err) => {
        this._saving = false;
        if (err) {
          console.error(`❌ Fehler beim Speichern von ${this.filepath}:`, err.message);
          this._dirty = true; // Retry beim nächsten Schedule
        }
      });
    } catch (err) {
      this._saving = false;
      console.error(`❌ Fehler beim Speichern von ${this.filepath}:`, err.message);
    }
  }

  // Sofortiger synchroner Save (nur für kritische Operationen wie Shutdown)
  save() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this._dirty = false;
    
    try {
      const dir = path.dirname(this.filepath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filepath, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error(`❌ Fehler beim Speichern von ${this.filepath}:`, err.message);
    }
  }

  // Flush: Sicherstellen dass alles geschrieben ist (z.B. vor Shutdown)
  flush() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    if (this._dirty) {
      this.save();
    }
  }

  getAll() {
    return this.data;
  }

  getById(id) {
    return Array.isArray(this.data) 
      ? this.data.find(item => item.id === id)
      : this.data;
  }

  create(item) {
    if (!item.id) item.id = uuidv4();
    item.createdAt = new Date().toISOString();
    item.updatedAt = item.createdAt;
    this.data.push(item);
    this._scheduleSave();
    return item;
  }

  update(id, updates) {
    const index = this.data.findIndex(item => item.id === id);
    if (index !== -1) {
      this.data[index] = { ...this.data[index], ...updates, updatedAt: new Date().toISOString() };
      this._scheduleSave();
      return this.data[index];
    }
    return null;
  }

  delete(id) {
    const index = this.data.findIndex(item => item.id === id);
    if (index !== -1) {
      const deleted = this.data.splice(index, 1)[0];
      this._scheduleSave();
      return deleted;
    }
    return null;
  }

  upsert(item) {
    const index = this.data.findIndex(i => i.id === item.id);
    if (index !== -1) {
      this.data[index] = { ...this.data[index], ...item, updatedAt: new Date().toISOString() };
    } else {
      item.createdAt = item.createdAt || new Date().toISOString();
      item.updatedAt = new Date().toISOString();
      this.data.push(item);
    }
    this._scheduleSave();
    return item;
  }

  // Bulk-Upsert - viele Items auf einmal, nur einmal speichern
  bulkUpsert(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    
    const now = new Date().toISOString();
    for (const item of items) {
      const index = this.data.findIndex(i => i.id === item.id);
      if (index !== -1) {
        this.data[index] = { ...this.data[index], ...item, updatedAt: now };
      } else {
        item.createdAt = item.createdAt || now;
        item.updatedAt = now;
        this.data.push(item);
      }
    }
    this._scheduleSave(); // Nur EINMAL am Ende
    return items;
  }
}

module.exports = JsonDB;
