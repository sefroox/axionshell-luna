// ============================================
// SETTINGS DATABASE (einzelnes Objekt statt Array)
// Extrahiert aus server.js Zeile 217-246
// OPTIMIERT: Debounced async writes
// ============================================
const path = require('path');
const fs = require('fs');

const { DATA_DIR } = require('../config/paths.config');

class SettingsDB {
  constructor(filename) {
    this.filepath = path.join(DATA_DIR, filename);
    this.filename = filename;
    this.data = this.load();
    this._saveTimer = null;
    this._dirty = false;
  }

  load() {
    try {
      if (fs.existsSync(this.filepath)) {
        return JSON.parse(fs.readFileSync(this.filepath, 'utf8'));
      }
    } catch (err) {}
    return {};
  }

  _scheduleSave() {
    this._dirty = true;
    if (this._saveTimer) return;
    
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._flushToDisk();
    }, 500);
  }

  _flushToDisk() {
    if (!this._dirty) return;
    this._dirty = false;
    
    try {
      const dir = path.dirname(this.filepath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const jsonStr = JSON.stringify(this.data, null, 2);
      fs.writeFile(this.filepath, jsonStr, 'utf8', (err) => {
        if (err) {
          console.error(`❌ Fehler beim Speichern von ${this.filepath}:`, err.message);
          this._dirty = true;
        }
      });
    } catch (err) {
      console.error(`❌ Fehler beim Speichern von ${this.filepath}:`, err.message);
    }
  }

  save() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this._dirty = false;
    const dir = path.dirname(this.filepath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filepath, JSON.stringify(this.data, null, 2), 'utf8');
  }

  flush() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    if (this._dirty) {
      this.save();
    }
  }

  get() {
    return this.data;
  }

  set(data) {
    this.data = { ...this.data, ...data };
    this._scheduleSave();
    return this.data;
  }
}

module.exports = SettingsDB;
