// ============================================
// BACKUP ROUTES
// Chunked Upload für große Backups
// ============================================
const express = require('express');
const multer = require('multer');
const archiver = require('archiver');
const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

module.exports = function(deps) {
  const router = express.Router();
  const { authenticateToken, DATA_DIR, UPLOADS_DIR, io } = deps;

  const CHUNK_DIR = path.join(os.tmpdir(), 'luna-backup-chunks');
  
  // Ensure chunk dir exists
  if (!fs.existsSync(CHUNK_DIR)) {
    fs.mkdirSync(CHUNK_DIR, { recursive: true });
  }

  // Multer für Chunk-Uploads (klein, max 10MB pro Chunk)
  const chunkUpload = multer({
    dest: CHUNK_DIR,
    limits: { fileSize: 10 * 1024 * 1024 }
  });

  // Multer für Legacy-Upload (falls jemand direkt POST macht)
  const backupUpload = multer({
    dest: path.join(os.tmpdir(), 'luna-backup-uploads'),
    limits: { fileSize: 500 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (file.mimetype === 'application/zip' || file.originalname.endsWith('.zip')) {
        cb(null, true);
      } else {
        cb(new Error('Nur ZIP-Dateien erlaubt'), false);
      }
    }
  });

  // ════════════════════════════════════════════
  // ════════════════════════════════════════════
  // POST /api/backup/create
  // Erstellt ZIP auf dem Server (schnell, kein Timeout)
  // ════════════════════════════════════════════
  router.post('/api/backup/create', authenticateToken, async (req, res) => {
    try {
      console.log('📦 Backup wird erstellt...');
      
      try {
        const { flushAllDatabases } = require('../database/tenant');
        if (flushAllDatabases) flushAllDatabases();
      } catch(e) {}
      
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `firmenapp_backup_${timestamp}.zip`;
      const zipPath = path.join(os.tmpdir(), filename);
      
      // ZIP auf Disk erstellen (nicht streamen)
      await new Promise((resolve, reject) => {
        const output = fs.createWriteStream(zipPath);
        const archive = archiver('zip', { store: true });
        
        output.on('close', resolve);
        archive.on('error', reject);
        archive.pipe(output);
        
        // Daten
        const dataFiles = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
        for (const file of dataFiles) {
          archive.file(path.join(DATA_DIR, file), { name: `data/${file}` });
        }
        
        // Uploads
        if (fs.existsSync(UPLOADS_DIR)) {
          archive.directory(UPLOADS_DIR, 'uploads');
        }
        
        // Metadaten
        const metadata = {
          version: '1.0',
          created: new Date().toISOString(),
          dataFiles: dataFiles,
          totalFiles: dataFiles.length
        };
        archive.append(JSON.stringify(metadata, null, 2), { name: 'backup_metadata.json' });
        
        archive.finalize();
      });
      
      const zipSize = fs.statSync(zipPath).size;
      console.log(`✅ Backup erstellt: ${filename} (${(zipSize / 1024 / 1024).toFixed(1)} MB)`);
      
      // Backup-ID zurueckgeben, Download erfolgt chunked
      const backupId = `bak_${Date.now()}`;
      // Speichere Pfad temporaer
      if (!global._backupFiles) global._backupFiles = {};
      global._backupFiles[backupId] = { path: zipPath, filename, size: zipSize, created: Date.now() };
      
      // Alte Backups aufraumen (aelter als 1 Stunde)
      const now = Date.now();
      for (const [id, info] of Object.entries(global._backupFiles)) {
        if (now - info.created > 3600000) {
          try { fs.unlinkSync(info.path); } catch(e) {}
          delete global._backupFiles[id];
        }
      }
      
      res.json({ backupId, filename, size: zipSize });
    } catch (error) {
      console.error('Backup Create Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/backup/download/:backupId
  // Chunked Download - liefert Teile der ZIP
  // ════════════════════════════════════════════
  router.get('/api/backup/download/:backupId', authenticateToken, (req, res) => {
    try {
      const info = global._backupFiles?.[req.params.backupId];
      if (!info || !fs.existsSync(info.path)) {
        return res.status(404).json({ error: 'Backup nicht gefunden oder abgelaufen' });
      }
      
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${info.filename}"`);
      res.setHeader('Content-Length', info.size);
      
      // Stream die Datei von Disk (schnell, da lokal)
      const stream = fs.createReadStream(info.path);
      stream.pipe(res);
      stream.on('end', () => {
        // Datei nach Download loeschen
        try { fs.unlinkSync(info.path); } catch(e) {}
        delete global._backupFiles[req.params.backupId];
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/backup/export
  // ════════════════════════════════════════════
  router.get('/api/backup/export', authenticateToken, async (req, res) => {
    try {
      console.log('📦 Backup Export gestartet...');
      
      try {
        const { flushAllDatabases } = require('../database/tenant');
        if (flushAllDatabases) flushAllDatabases();
      } catch(e) {}
      
      const archive = archiver('zip', { store: true });
      
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      
      // Tenant-Isolation: nur Dateien des eigenen Prefix exportieren
      const userPrefix = req.prefix || 'nexgen_';
      const isAdmin = req.user && req.user.role === 'admin' && !req.user.isSsoUser;
      
      const allDataFiles = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
      
      // Admin bekommt alles, normale User nur ihren Tenant
      const dataFiles = isAdmin 
        ? allDataFiles 
        : allDataFiles.filter(f => f.startsWith(userPrefix) || f === 'global_users.json');
      
      // Für SSO-User: global_users.json filtern — nur eigenen User exportieren
      const filename = isAdmin 
        ? `firmenapp_backup_ADMIN_${timestamp}.zip`
        : `firmenapp_backup_${userPrefix.replace(/_$/, '')}_${timestamp}.zip`;
      
      // Gesamtgröße berechnen
      let totalSize = 0;
      for (const file of dataFiles) {
        totalSize += fs.statSync(path.join(DATA_DIR, file)).size;
      }
      
      // Uploads: nur Tenant-Ordner
      const tenantUploadsDir = path.join(UPLOADS_DIR, userPrefix.replace(/_$/, ''));
      const calcDirSize = (dir) => {
        if (!fs.existsSync(dir)) return 0;
        let size = 0;
        const items = fs.readdirSync(dir);
        for (const item of items) {
          const fullPath = path.join(dir, item);
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) size += calcDirSize(fullPath);
          else size += stat.size;
        }
        return size;
      };
      
      if (isAdmin) {
        totalSize += calcDirSize(UPLOADS_DIR);
      } else {
        totalSize += calcDirSize(tenantUploadsDir);
      }
      totalSize += 10000;
      
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', totalSize);
      
      archive.pipe(res);
      
      for (const file of dataFiles) {
        // For SSO users: filter global_users.json to only include their own user
        if (!isAdmin && file === 'global_users.json') {
          try {
            const usersData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
            const filtered = Array.isArray(usersData) 
              ? usersData.filter(u => u.id === req.user.id)
              : usersData;
            archive.append(JSON.stringify(filtered, null, 2), { name: `data/${file}` });
          } catch(e) {
            archive.file(path.join(DATA_DIR, file), { name: `data/${file}` });
          }
          continue;
        }
        archive.file(path.join(DATA_DIR, file), { name: `data/${file}` });
      }
      
      if (isAdmin && fs.existsSync(UPLOADS_DIR)) {
        archive.directory(UPLOADS_DIR, 'uploads');
      } else if (fs.existsSync(tenantUploadsDir)) {
        archive.directory(tenantUploadsDir, 'uploads');
      }
      
      const metadata = {
        version: '1.0',
        created: new Date().toISOString(),
        tenant: isAdmin ? 'ALL' : userPrefix,
        dataFiles: dataFiles,
        totalFiles: dataFiles.length,
        isAdminBackup: isAdmin
      };
      archive.append(JSON.stringify(metadata, null, 2), { name: 'backup_metadata.json' });
      
      await archive.finalize();
      console.log(`✅ Backup Export abgeschlossen (${isAdmin ? 'ADMIN' : userPrefix}: ${dataFiles.length} Dateien)`);
      
    } catch (error) {
      console.error('❌ Backup Export Fehler:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Backup-Export fehlgeschlagen', details: error.message });
      }
    }
  });

  // ════════════════════════════════════════════
  // POST /api/backup/upload-chunk
  // Empfängt einzelne Chunks einer großen ZIP
  // ════════════════════════════════════════════
  router.post('/api/backup/upload-chunk', authenticateToken, chunkUpload.single('chunk'), (req, res) => {
    try {
      const { uploadId, chunkIndex, totalChunks, fileName } = req.body;
      
      if (!uploadId || chunkIndex === undefined || !totalChunks) {
        return res.status(400).json({ error: 'Missing chunk parameters' });
      }
      
      if (!req.file) {
        return res.status(400).json({ error: 'No chunk data' });
      }

      // Chunk in Upload-spezifischen Ordner verschieben
      const uploadDir = path.join(CHUNK_DIR, uploadId);
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      
      const chunkPath = path.join(uploadDir, `chunk_${String(chunkIndex).padStart(5, '0')}`);
      fs.renameSync(req.file.path, chunkPath);
      
      // Prüfe wie viele Chunks schon da sind
      const existingChunks = fs.readdirSync(uploadDir).filter(f => f.startsWith('chunk_')).length;
      
      console.log(`📦 Chunk ${parseInt(chunkIndex) + 1}/${totalChunks} empfangen (Upload: ${uploadId})`);
      
      res.json({ 
        success: true, 
        chunkIndex: parseInt(chunkIndex),
        receivedChunks: existingChunks,
        totalChunks: parseInt(totalChunks),
        complete: existingChunks >= parseInt(totalChunks)
      });
      
    } catch (error) {
      console.error('❌ Chunk Upload Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/backup/assemble
  // Setzt Chunks zusammen und führt Import durch
  // Nutzt shell unzip statt AdmZip (spart RAM bei großen Backups)
  // ════════════════════════════════════════════
  router.post('/api/backup/assemble', authenticateToken, express.json(), async (req, res) => {
    const { uploadId, totalChunks } = req.body;
    let assembledPath = null;
    let extractDir = null;
    
    try {
      if (!uploadId) {
        return res.status(400).json({ error: 'Missing uploadId' });
      }
      
      const uploadDir = path.join(CHUNK_DIR, uploadId);
      if (!fs.existsSync(uploadDir)) {
        return res.status(400).json({ error: 'Upload not found' });
      }
      
      // Chunks sortiert lesen und zusammensetzen
      const chunkFiles = fs.readdirSync(uploadDir)
        .filter(f => f.startsWith('chunk_'))
        .sort();
      
      console.log(`🔧 Setze ${chunkFiles.length} Chunks zusammen...`);
      
      assembledPath = path.join(CHUNK_DIR, `${uploadId}.zip`);
      const writeStream = fs.createWriteStream(assembledPath);
      
      for (const chunkFile of chunkFiles) {
        const chunkData = fs.readFileSync(path.join(uploadDir, chunkFile));
        writeStream.write(chunkData);
      }
      
      await new Promise((resolve, reject) => {
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
        writeStream.end();
      });
      
      const zipSize = fs.statSync(assembledPath).size;
      console.log(`📁 ZIP zusammengesetzt: ${(zipSize / 1024 / 1024).toFixed(1)} MB`);
      
      // Alle pending DB-Writes flushen
      try {
        const { flushAllDatabases } = require('../database/tenant');
        if (flushAllDatabases) flushAllDatabases();
      } catch(e) {}
      
      // In temp-Ordner entpacken per Shell (streamt, braucht kaum RAM)
      extractDir = path.join(CHUNK_DIR, `${uploadId}_extracted`);
      fs.mkdirSync(extractDir, { recursive: true });
      
      const { execSync } = require('child_process');
      console.log('📦 Entpacke ZIP per Shell...');
      execSync(`unzip -o -q "${assembledPath}" -d "${extractDir}"`, { 
        timeout: 300000, // 5 min timeout
        maxBuffer: 10 * 1024 * 1024 
      });
      console.log('✅ ZIP entpackt');
      
      // Metadaten prüfen
      const metadataPath = path.join(extractDir, 'backup_metadata.json');
      if (!fs.existsSync(metadataPath)) {
        return res.status(400).json({ error: 'Ungültiges Backup - keine Metadaten gefunden' });
      }
      
      const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
      console.log('📋 Backup-Metadaten:', metadata);
      
      // Tenant-Isolation beim Restore
      const userPrefix = req.prefix || 'nexgen_';
      const isAdmin = req.user && req.user.role === 'admin' && !req.user.isSsoUser;
      
      // Sicherheitskopie
      const backupTimestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const preRestoreBackupDir = path.join(DATA_DIR, `_pre_restore_${backupTimestamp}`);
      fs.mkdirSync(preRestoreBackupDir, { recursive: true });
      
      const currentDataFiles = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
      // Nur eigene Dateien sichern (nicht fremde Tenants)
      const filesToBackup = isAdmin ? currentDataFiles : currentDataFiles.filter(f => f.startsWith(userPrefix));
      for (const file of filesToBackup) {
        fs.copyFileSync(path.join(DATA_DIR, file), path.join(preRestoreBackupDir, file));
      }
      console.log(`🔒 ${filesToBackup.length} aktuelle Dateien gesichert`);
      
      // JSON-Daten kopieren — nur eigene Prefix-Dateien
      let restoredFiles = 0;
      const extractedDataDir = path.join(extractDir, 'data');
      if (fs.existsSync(extractedDataDir)) {
        const jsonFiles = fs.readdirSync(extractedDataDir).filter(f => f.endsWith('.json'));
        for (const file of jsonFiles) {
          // Sicherheitscheck: Normale User dürfen nur ihren eigenen Prefix wiederherstellen
          if (!isAdmin && !file.startsWith(userPrefix) && file !== 'global_users.json') {
            console.log(`⚠️ Überspringe fremde Datei: ${file}`);
            continue;
          }
          // global_users.json: nur eigenen User-Eintrag mergen, nicht komplett überschreiben
          if (!isAdmin && file === 'global_users.json') {
            try {
              const backupUsers = JSON.parse(fs.readFileSync(path.join(extractedDataDir, file), 'utf8'));
              const currentUsers = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
              const myUser = (Array.isArray(backupUsers) ? backupUsers : []).find(u => u.id === req.user.id);
              if (myUser) {
                const idx = currentUsers.findIndex(u => u.id === req.user.id);
                if (idx >= 0) currentUsers[idx] = myUser;
                fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(currentUsers, null, 2));
                restoredFiles++;
              }
            } catch(e) {}
            continue;
          }
          fs.copyFileSync(path.join(extractedDataDir, file), path.join(DATA_DIR, file));
          restoredFiles++;
        }
      }
      
      // Uploads kopieren (rekursiv)
      let restoredUploads = 0;
      const extractedUploadsDir = path.join(extractDir, 'uploads');
      if (fs.existsSync(extractedUploadsDir)) {
        const copyRecursive = (src, dest) => {
          const items = fs.readdirSync(src);
          for (const item of items) {
            const srcPath = path.join(src, item);
            const destPath = path.join(dest, item);
            const stat = fs.statSync(srcPath);
            if (stat.isDirectory()) {
              fs.mkdirSync(destPath, { recursive: true });
              copyRecursive(srcPath, destPath);
            } else {
              fs.copyFileSync(srcPath, destPath);
              restoredUploads++;
            }
          }
        };
        copyRecursive(extractedUploadsDir, UPLOADS_DIR);
      }
      
      console.log(`✅ Import: ${restoredFiles} Daten, ${restoredUploads} Uploads`);
      
      // DB-Cache invalidieren
      const { tenantDbCache, globalDb } = require('../database');
      
      Object.values(tenantDbCache).forEach(db => {
        if (db && db._saveTimer) {
          clearTimeout(db._saveTimer);
          db._saveTimer = null;
          db._dirty = false;
        }
      });
      
      Object.keys(tenantDbCache).forEach(key => delete tenantDbCache[key]);
      globalDb.users.data = globalDb.users.load();
      globalDb.companies.data = globalDb.companies.load();
      console.log('🔄 DB-Cache neu geladen');
      
      if (io) {
        io.emit('backup_restored', { timestamp: new Date().toISOString() });
      }
      
      res.json({
        success: true,
        restoredFiles,
        restoredUploads,
        restored: { dataFiles: restoredFiles, uploadFiles: restoredUploads },
        backupDate: metadata.created,
        preRestoreBackup: preRestoreBackupDir
      });
      
    } catch (error) {
      console.error('❌ Assemble/Import Fehler:', error);
      res.status(500).json({ error: 'Import fehlgeschlagen', details: error.message });
    } finally {
      // Aufräumen
      try {
        if (assembledPath && fs.existsSync(assembledPath)) fs.unlinkSync(assembledPath);
        const chunkDir = path.join(CHUNK_DIR, uploadId);
        if (fs.existsSync(chunkDir)) fs.rmSync(chunkDir, { recursive: true });
        if (extractDir && fs.existsSync(extractDir)) fs.rmSync(extractDir, { recursive: true });
      } catch(e) {}
    }
  });

  // ════════════════════════════════════════════
  // POST /api/backup/import (Legacy - kleiner Backup)
  // ════════════════════════════════════════════
  router.post('/api/backup/import', authenticateToken, backupUpload.single('backup'), async (req, res) => {
    let tmpFilePath = null;
    try {
      console.log('📥 Backup Import (Legacy) gestartet...');
      
      if (!req.file) {
        return res.status(400).json({ error: 'Keine Backup-Datei hochgeladen' });
      }
      
      tmpFilePath = req.file.path;
      
      try {
        const { flushAllDatabases } = require('../database/tenant');
        if (flushAllDatabases) flushAllDatabases();
      } catch(e) {}
      
      const zip = new AdmZip(tmpFilePath);
      const zipEntries = zip.getEntries();
      
      const metadataEntry = zipEntries.find(e => e.entryName === 'backup_metadata.json');
      if (!metadataEntry) {
        return res.status(400).json({ error: 'Ungültiges Backup - keine Metadaten gefunden' });
      }
      
      const metadata = JSON.parse(metadataEntry.getData().toString('utf8'));
      
      const backupTimestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const preRestoreBackupDir = path.join(DATA_DIR, `_pre_restore_${backupTimestamp}`);
      fs.mkdirSync(preRestoreBackupDir, { recursive: true });
      
      const currentDataFiles = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
      for (const file of currentDataFiles) {
        fs.copyFileSync(path.join(DATA_DIR, file), path.join(preRestoreBackupDir, file));
      }
      
      let restoredFiles = 0;
      let restoredUploads = 0;
      
      for (const entry of zipEntries) {
        if (entry.isDirectory) continue;
        if (entry.entryName.startsWith('data/') && entry.entryName.endsWith('.json')) {
          fs.writeFileSync(path.join(DATA_DIR, path.basename(entry.entryName)), entry.getData());
          restoredFiles++;
        }
        if (entry.entryName.startsWith('uploads/')) {
          const destPath = path.join(UPLOADS_DIR, entry.entryName.replace('uploads/', ''));
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          fs.writeFileSync(destPath, entry.getData());
          restoredUploads++;
        }
      }
      
      const { tenantDbCache, globalDb } = require('../database');
      Object.values(tenantDbCache).forEach(db => {
        if (db && db._saveTimer) { clearTimeout(db._saveTimer); db._saveTimer = null; db._dirty = false; }
      });
      Object.keys(tenantDbCache).forEach(key => delete tenantDbCache[key]);
      globalDb.users.data = globalDb.users.load();
      globalDb.companies.data = globalDb.companies.load();
      
      if (io) io.emit('backup_restored', { timestamp: new Date().toISOString() });
      
      res.json({
        success: true, restoredFiles, restoredUploads,
        restored: { dataFiles: restoredFiles, uploadFiles: restoredUploads },
        backupDate: metadata.created, preRestoreBackup: preRestoreBackupDir
      });
      
    } catch (error) {
      console.error('❌ Backup Import Fehler:', error);
      res.status(500).json({ error: 'Import fehlgeschlagen', details: error.message });
    } finally {
      if (tmpFilePath) try { fs.unlinkSync(tmpFilePath); } catch(e) {}
    }
  });

  // ════════════════════════════════════════════
  // GET /api/backup/list
  // ════════════════════════════════════════════
  router.get('/api/backup/list', authenticateToken, (req, res) => {
    try {
      const backupDirs = fs.readdirSync(DATA_DIR)
        .filter(f => f.startsWith('_pre_restore_'))
        .map(dir => ({
          name: dir,
          date: dir.replace('_pre_restore_', '').replace(/-/g, ':').replace('T', ' ').slice(0, 19),
          path: path.join(DATA_DIR, dir)
        }));
      res.json({ backups: backupDirs });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};
