// ============================================
// DOKUMENTENARCHIV ROUTES
// Zentrale Dokumenten-Bibliothek
// ============================================
// Enthält:
// - GET /api/dokumentenarchiv/folders
// - GET /api/dokumentenarchiv/projekte
// - GET /api/dokumentenarchiv/projekte/:folderName
// - GET /api/dokumentenarchiv/emails (5 Varianten)
// - GET /api/dokumentenarchiv/lohnzettel (3 Varianten)
// - POST /api/dokumentenarchiv/folders
// - DELETE /api/dokumentenarchiv/folders/:name
// - GET /api/dokumentenarchiv/files/:folder
// - POST /api/dokumentenarchiv/sync
// - POST /api/dokumentenarchiv/upload/:folder
// - DELETE /api/dokumentenarchiv/files/:folder/:filename
// ============================================

const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    getTenantArchiveDir,
    UPLOADS_DIR,
    DATA_DIR,
    io
  } = deps;

  // ════════════════════════════════════════════
  // HELPER FUNKTIONEN
  // ════════════════════════════════════════════
  
  const SOURCE_FOLDERS = [
    'eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 
    'emails', 'projekte', 'kontakte', 'darlehen', 
    'subunternehmer', 'lohnzettel', 'sonstiges'
  ];

  // Ordner-Konfiguration mit deutschen Labels, Icons und Farben
  const FOLDER_CONFIG = {
    eingangsrechnungen: { label: 'Eingangsrechnungen', icon: 'receipt', color: 'red' },
    ausgangsrechnungen: { label: 'Ausgangsrechnungen', icon: 'file-text', color: 'green' },
    angebote:           { label: 'Angebote', icon: 'file-signature', color: 'amber' },
    emails:             { label: 'E-Mails', icon: 'mail', color: 'blue' },
    projekte:           { label: 'Projekte', icon: 'folder', color: 'purple' },
    kontakte:           { label: 'Kontakte', icon: 'users', color: 'cyan' },
    darlehen:           { label: 'Darlehen', icon: 'landmark', color: 'emerald' },
    subunternehmer:     { label: 'Subunternehmer', icon: 'users', color: 'indigo' },
    lohnzettel:         { label: 'Lohnzettel', icon: 'wallet', color: 'pink' },
    sonstiges:          { label: 'Sonstiges', icon: 'file', color: 'slate' }
  };
  
  const getArchiveDir = getTenantArchiveDir;
  
  // Custom folders
  const CUSTOM_FOLDERS_FILE = path.join(DATA_DIR, 'archive_folders.json');
  
  const loadCustomFolders = () => {
    try {
      if (fs.existsSync(CUSTOM_FOLDERS_FILE)) {
        return JSON.parse(fs.readFileSync(CUSTOM_FOLDERS_FILE, 'utf-8'));
      }
    } catch (e) {}
    return [];
  };
  
  const saveCustomFolders = (folders) => {
    fs.writeFileSync(CUSTOM_FOLDERS_FILE, JSON.stringify(folders, null, 2));
  };

  // Dateien rekursiv zählen
  const countFilesRecursive = (dirPath) => {
    let count = 0;
    let size = 0;
    if (!fs.existsSync(dirPath)) return { count: 0, size: 0 };
    
    const items = fs.readdirSync(dirPath);
    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      try {
        const stat = fs.statSync(itemPath);
        if (stat.isFile()) {
          count++;
          size += stat.size;
        } else if (stat.isDirectory()) {
          const sub = countFilesRecursive(itemPath);
          count += sub.count;
          size += sub.size;
        }
      } catch (e) {}
    }
    return { count, size };
  };

  // Upload für Archiv-Ordner
  const archiveFolderUpload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => {
        const prefix = req.prefix;
        const folder = req.params.folder || 'sonstiges';
        const archiveDir = getArchiveDir(prefix);
        const destDir = path.join(archiveDir, folder);
        if (!fs.existsSync(destDir)) {
          fs.mkdirSync(destDir, { recursive: true });
        }
        cb(null, destDir);
      },
      filename: (req, file, cb) => {
        const timestamp = Date.now();
        const safeName = file.originalname.replace(/[^a-zA-Z0-9äöüÄÖÜß._-]/g, '_');
        cb(null, `${timestamp}_${safeName}`);
      }
    })
  });


  // ════════════════════════════════════════════
  // GET /api/dokumentenarchiv/folders
  // Alle Archiv-Ordner auflisten
  // ════════════════════════════════════════════
  router.get('/api/dokumentenarchiv/folders', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const customFolders = loadCustomFolders();
      const allFolders = [];
      
      // Standard-Ordner
      for (const folder of SOURCE_FOLDERS) {
        const folderPath = path.join(archiveDir, folder);
        const config = FOLDER_CONFIG[folder] || { label: folder, icon: 'folder', color: 'slate' };
        
        let fileCount, totalSize = 0, projectCount;
        
        if (folder === 'projekte') {
          // Anzahl der Projekt-Unterordner zählen
          if (fs.existsSync(folderPath)) {
            const items = fs.readdirSync(folderPath);
            const projectFolders = items.filter(item => {
              try { return fs.statSync(path.join(folderPath, item)).isDirectory(); } catch(e) { return false; }
            });
            projectCount = projectFolders.length;
            fileCount = projectFolders.length;
          } else {
            projectCount = 0;
            fileCount = 0;
          }
        } else if (folder === 'emails') {
          // Anzahl der Absender-Ordner zählen
          if (fs.existsSync(folderPath)) {
            const items = fs.readdirSync(folderPath);
            fileCount = items.filter(item => {
              try { return fs.statSync(path.join(folderPath, item)).isDirectory(); } catch(e) { return false; }
            }).length;
          } else {
            fileCount = 0;
          }
        } else if (folder === 'lohnzettel') {
          // Anzahl der Jahre zählen
          if (fs.existsSync(folderPath)) {
            const items = fs.readdirSync(folderPath);
            fileCount = items.filter(item => {
              try { return fs.statSync(path.join(folderPath, item)).isDirectory(); } catch(e) { return false; }
            }).length;
          } else {
            fileCount = 0;
          }
        } else {
          const stats = countFilesRecursive(folderPath);
          fileCount = stats.count;
          totalSize = stats.size;
        }
        
        allFolders.push({
          name: folder,
          label: config.label,
          icon: config.icon,
          color: config.color,
          isSystem: true,
          isCustom: false,
          fileCount: fileCount,
          totalSize: totalSize,
          ...(projectCount !== undefined && { projectCount })
        });
      }
      
      // Custom-Ordner
      for (const folder of customFolders) {
        const folderPath = path.join(archiveDir, folder.name);
        const stats = countFilesRecursive(folderPath);
        allFolders.push({
          ...folder,
          isSystem: false,
          isCustom: true,
          fileCount: stats.count,
          totalSize: stats.size
        });
      }
      
      res.json({ folders: allFolders });
    } catch (error) {
      console.error('Folders Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/dokumentenarchiv/folders
  // Neuen Ordner erstellen
  // ════════════════════════════════════════════
  router.post('/api/dokumentenarchiv/folders', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { name, label, color, icon } = req.body;
      
      if (!name) {
        return res.status(400).json({ error: 'Ordnername erforderlich' });
      }
      
      const safeName = name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
      const archiveDir = getArchiveDir(prefix);
      const folderPath = path.join(archiveDir, safeName);
      
      if (!fs.existsSync(folderPath)) {
        fs.mkdirSync(folderPath, { recursive: true });
      }
      
      const customFolders = loadCustomFolders();
      if (!customFolders.find(f => f.name === safeName)) {
        customFolders.push({
          name: safeName,
          label: label || name,
          color: color || 'blue',
          icon: icon || 'folder'
        });
        saveCustomFolders(customFolders);
      }
      
      res.json({ success: true, folder: safeName });
    } catch (error) {
      console.error('Create Folder Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/dokumentenarchiv/folders/:name/subfolder
  // Unterordner innerhalb eines Archiv-Ordners erstellen
  // ════════════════════════════════════════════
  router.post('/api/dokumentenarchiv/folders/:name/subfolder', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { name } = req.params;
      const { subfolderName, label } = req.body;
      
      if (!subfolderName) return res.status(400).json({ error: 'Unterordnername erforderlich' });
      
      const safeSub = subfolderName.toLowerCase().replace(/[^a-z0-9äöüß-]/g, '-');
      const archiveDir = getArchiveDir(prefix);
      const subPath = path.join(archiveDir, name, safeSub);
      
      if (!fs.existsSync(subPath)) {
        fs.mkdirSync(subPath, { recursive: true });
      }
      
      console.log(`📁 Unterordner erstellt: ${name}/${safeSub}`);
      res.json({ success: true, path: `${name}/${safeSub}` });
    } catch (error) {
      console.error('Create Subfolder Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/dokumentenarchiv/projekte/:folderName/folder
  // Ordner innerhalb eines Projekt-Ordners erstellen (BEIDE Locations)
  // ════════════════════════════════════════════
  router.post('/api/dokumentenarchiv/projekte/:folderName/folder', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { folderName } = req.params;
      const { name, parentFolder } = req.body;
      
      if (!name) return res.status(400).json({ error: 'Ordnername erforderlich' });
      
      const safeName = name.toLowerCase().replace(/[^a-z0-9äöüß -]/g, '-').replace(/\s+/g, '-');
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const archiveDir = getArchiveDir(prefix);
      
      // Relativer Pfad innerhalb des Projektordners
      const relPath = parentFolder 
        ? `dokumente/${parentFolder}/${safeName}`
        : `dokumente/${safeName}`;
      
      // 1. Archiv-Pfad: dokumentenarchiv/projekte/{Name}/dokumente/{ordner}
      const archivePath = path.join(archiveDir, 'projekte', folderName, relPath);
      
      // 2. Quell-Pfad: projekte/{Name}/dokumente/{ordner}
      const UPLOADS_DIR = path.join(__dirname, '../../uploads');
      const sourcePath = path.join(UPLOADS_DIR, safePrefix, 'projekte', folderName, relPath);
      
      let created = 0;
      [archivePath, sourcePath].forEach(p => {
        if (!fs.existsSync(p)) {
          fs.mkdirSync(p, { recursive: true });
          created++;
        }
      });
      
      console.log(`📁 Projekt-Ordner erstellt in ${created} Locations: ${relPath}`);
      
      // WebSocket Broadcast: Alle Clients über neuen Ordner informieren
      if (io) {
        io.emit('project_folder_created', { 
          folderName, 
          path: relPath, 
          name: req.body.name,
          parentFolder: req.body.parentFolder || null,
          prefix 
        });
      }
      
      res.json({ success: true, path: relPath, created });
    } catch (error) {
      console.error('Create Project Folder Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // DELETE /api/dokumentenarchiv/folders/:name
  // Ordner löschen (nur Custom-Ordner)
  // ════════════════════════════════════════════
  router.delete('/api/dokumentenarchiv/folders/:name', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { name } = req.params;
      
      if (SOURCE_FOLDERS.includes(name)) {
        return res.status(400).json({ error: 'System-Ordner können nicht gelöscht werden' });
      }
      
      const archiveDir = getArchiveDir(prefix);
      const folderPath = path.join(archiveDir, name);
      
      if (fs.existsSync(folderPath)) {
        fs.rmSync(folderPath, { recursive: true, force: true });
      }
      
      const customFolders = loadCustomFolders().filter(f => f.name !== name);
      saveCustomFolders(customFolders);
      
      res.json({ success: true });
    } catch (error) {
      console.error('Delete Folder Error:', error);
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /api/dokumentenarchiv/projekte
  // Alle Projekt-Ordner auflisten
  // ════════════════════════════════════════════
  router.get('/api/dokumentenarchiv/projekte', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const projektePath = path.join(archiveDir, 'projekte');
      
      if (!fs.existsSync(projektePath)) {
        fs.mkdirSync(projektePath, { recursive: true });
        return res.json({ projects: [], folders: [] });
      }
      
      // Projekte aus DB laden für Namen/Kostenstellen
      const projectsDb = getTenantDb('projects', prefix);
      const allProjects = projectsDb.getAll() || [];
      
      const folders = fs.readdirSync(projektePath)
        .filter(f => fs.statSync(path.join(projektePath, f)).isDirectory())
        .map(folderName => {
          const folderPath = path.join(projektePath, folderName);
          const stats = countFilesRecursive(folderPath);
          
          // Projekt in DB suchen (nach Name oder Nummer)
          const project = allProjects.find(p => 
            p.name === folderName || 
            p.costCenterCode === folderName ||
            (p.costCenterCode || '').replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_').substring(0, 50) === folderName ||
            (p.name || '').replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_').substring(0, 50) === folderName
          );
          
          // Unterordner-Stats zählen
          const subfolderStats = {};
          const subfolders = ['eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'subangebote', 'bautagebuch', 'manuell'];
          subfolders.forEach(sub => {
            const subPath = path.join(folderPath, sub);
            if (fs.existsSync(subPath)) {
              const subStats = countFilesRecursive(subPath);
              subfolderStats[sub] = subStats.count || 0;
            } else {
              subfolderStats[sub] = 0;
            }
          });
          
          // Dokumente-Ordner zählen (inkl. custom)
          const dokumentePath = path.join(folderPath, 'dokumente');
          let dokumenteCount = 0;
          const dokumenteSubfolders = {};
          if (fs.existsSync(dokumentePath)) {
            const docItems = fs.readdirSync(dokumentePath);
            docItems.forEach(item => {
              const itemPath = path.join(dokumentePath, item);
              if (fs.statSync(itemPath).isDirectory()) {
                const stats = countFilesRecursive(itemPath);
                dokumenteSubfolders[item] = stats.count || 0;
                dokumenteCount += stats.count || 0;
              }
            });
          }
          subfolderStats['dokumente'] = dokumenteCount;
          
          return { 
            folderName,
            name: project?.name || folderName,
            costCenter: project?.costCenterCode || project?.number || '-',
            fileCount: stats.count || 0,
            totalSize: stats.size || 0,
            subfolderStats,
            dokumenteSubfolders
          };
        });
      
      // Beide Formate zurückgeben für Kompatibilität
      res.json({ projects: folders, folders });
    } catch (error) {
      console.error('Projekte Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/dokumentenarchiv/projekte/:folderName
  // Dateien in einem Projekt-Ordner
  // ════════════════════════════════════════════
  router.get('/api/dokumentenarchiv/projekte/:folderName', authenticateToken, async (req, res) => {
    try {
      const { folderName } = req.params;
      const { subfolder } = req.query; const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const archiveDir = getArchiveDir(prefix);
      const projectPath = path.join(archiveDir, 'projekte', folderName);
      
      if (!fs.existsSync(projectPath)) {
        return res.status(404).json({ error: 'Projektordner nicht gefunden' });
      }
      
      // Wenn Unterordner angegeben, nur diesen laden
      const targetPath = subfolder ? path.join(projectPath, subfolder) : projectPath;
      
      if (!fs.existsSync(targetPath)) {
        return res.json({ files: [], subfolders: [] });
      }
      
      const items = fs.readdirSync(targetPath);
      const files = [];
      const subfolders = [];
      
      for (const item of items) {
        const itemPath = path.join(targetPath, item);
        const stat = fs.statSync(itemPath);
        
        if (stat.isFile()) {
          const ext = path.extname(item).toLowerCase();
          files.push({
            name: item,
            path: `/uploads/${safePrefix}/dokumentenarchiv/projekte/${folderName}${subfolder ? '/' + subfolder : ''}/${item}`,
            size: stat.size,
            extension: ext,
            mimeType: ext === '.pdf' ? 'application/pdf' : 
                      ['.jpg', '.jpeg'].includes(ext) ? 'image/jpeg' :
                      ext === '.png' ? 'image/png' : 
                      ext === '.txt' ? 'text/plain' : 'application/octet-stream',
            modifiedAt: stat.mtime.toISOString(),
            isImage: ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext),
            isPdf: ext === '.pdf'
          });
        } else if (stat.isDirectory()) {
          const subFiles = fs.readdirSync(itemPath).filter(f => fs.statSync(path.join(itemPath, f)).isFile());
          subfolders.push({
            name: item,
            fileCount: subFiles.length
          });
        }
      }
      
      // Nach Datum sortieren
      files.sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
      
      res.json({ files, subfolders });
    } catch (error) {
      console.error('Projekt Files Error:', error);
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // EMAIL ARCHIV ENDPUNKTE (verschachtelte Struktur)
  // ════════════════════════════════════════════

  // GET /api/dokumentenarchiv/emails - Alle E-Mail-Konten
  router.get('/api/dokumentenarchiv/emails', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const emailsBasePath = path.join(archiveDir, 'emails');
      
      if (!fs.existsSync(emailsBasePath)) {
        fs.mkdirSync(emailsBasePath, { recursive: true });
        return res.json({ accounts: [] });
      }
      
      const accountFolders = fs.readdirSync(emailsBasePath)
        .filter(f => fs.statSync(path.join(emailsBasePath, f)).isDirectory())
        .sort();
      
      const accounts = accountFolders.map(accountFolder => {
        const accountPath = path.join(emailsBasePath, accountFolder);
        const folderDirs = fs.readdirSync(accountPath)
          .filter(f => fs.statSync(path.join(accountPath, f)).isDirectory());
        
        let totalEmails = 0;
        let totalSize = 0;
        
        for (const folderName of folderDirs) {
          const folderPath = path.join(accountPath, folderName);
          const senderDirs = fs.readdirSync(folderPath)
            .filter(f => fs.statSync(path.join(folderPath, f)).isDirectory());
          
          for (const senderDir of senderDirs) {
            const senderPath = path.join(folderPath, senderDir);
            const emailDirs = fs.readdirSync(senderPath)
              .filter(f => fs.statSync(path.join(senderPath, f)).isDirectory());
            
            totalEmails += emailDirs.length;
            
            for (const emailDir of emailDirs) {
              const emailPath = path.join(senderPath, emailDir);
              const files = fs.readdirSync(emailPath);
              for (const file of files) {
                const stat = fs.statSync(path.join(emailPath, file));
                if (stat.isFile()) totalSize += stat.size;
              }
            }
          }
        }
        
        const emailAddress = accountFolder
          .replace(/_at_/g, '@')
          .replace(/_/g, '.');
        
        return {
          folderName: accountFolder,
          emailAddress,
          folderCount: folderDirs.length,
          emailCount: totalEmails,
          totalSize
        };
      });
      
      res.json({ accounts });
    } catch (error) {
      console.error('E-Mail-Archiv Fehler:', error);
      res.status(500).json({ error: 'Fehler beim Laden der E-Mail-Konten' });
    }
  });

  // GET /api/dokumentenarchiv/emails/:account - Ordner eines Kontos
  router.get('/api/dokumentenarchiv/emails/:account', authenticateToken, async (req, res) => {
    try {
      const { account } = req.params;
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const accountPath = path.join(archiveDir, 'emails', account);
      
      if (!fs.existsSync(accountPath)) {
        return res.status(404).json({ error: 'Konto nicht gefunden' });
      }
      
      const folderDirs = fs.readdirSync(accountPath)
        .filter(f => fs.statSync(path.join(accountPath, f)).isDirectory())
        .sort();
      
      const folders = folderDirs.map(folderName => {
        const folderPath = path.join(accountPath, folderName);
        const senderDirs = fs.readdirSync(folderPath)
          .filter(f => fs.statSync(path.join(folderPath, f)).isDirectory());
        
        let totalEmails = 0;
        let totalAttachments = 0;
        let totalSize = 0;
        
        for (const senderDir of senderDirs) {
          const senderPath = path.join(folderPath, senderDir);
          const emailDirs = fs.readdirSync(senderPath)
            .filter(f => fs.statSync(path.join(senderPath, f)).isDirectory());
          
          totalEmails += emailDirs.length;
          
          for (const emailDir of emailDirs) {
            const emailPath = path.join(senderPath, emailDir);
            const files = fs.readdirSync(emailPath);
            totalAttachments += files.filter(f => f !== 'nachricht.html' && f !== 'nachricht.eml' && f !== 'meta.json').length;
            for (const file of files) {
              const stat = fs.statSync(path.join(emailPath, file));
              if (stat.isFile()) totalSize += stat.size;
            }
          }
        }
        
        return {
          folderName,
          displayName: folderName.replace(/_/g, ' '),
          senderCount: senderDirs.length,
          emailCount: totalEmails,
          attachmentCount: totalAttachments,
          totalSize
        };
      });
      
      const accountEmail = account.replace(/_at_/g, '@').replace(/_/g, '.');
      
      res.json({ folders, account: { folderName: account, emailAddress: accountEmail } });
    } catch (error) {
      console.error('Ordner-Liste Fehler:', error);
      res.status(500).json({ error: 'Fehler beim Laden der Ordner' });
    }
  });

  // GET /api/dokumentenarchiv/emails/:account/:folder - Absender in einem Ordner
  router.get('/api/dokumentenarchiv/emails/:account/:folder', authenticateToken, async (req, res) => {
    try {
      const { account, folder } = req.params;
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const folderPath = path.join(archiveDir, 'emails', account, folder);
      
      if (!fs.existsSync(folderPath)) {
        return res.status(404).json({ error: 'Ordner nicht gefunden' });
      }
      
      const senderDirs = fs.readdirSync(folderPath)
        .filter(f => fs.statSync(path.join(folderPath, f)).isDirectory())
        .sort();
      
      const senders = senderDirs.map(senderName => {
        const senderPath = path.join(folderPath, senderName);
        const emailDirs = fs.readdirSync(senderPath)
          .filter(f => fs.statSync(path.join(senderPath, f)).isDirectory());
        
        let totalAttachments = 0;
        let totalSize = 0;
        
        for (const emailDir of emailDirs) {
          const emailPath = path.join(senderPath, emailDir);
          const files = fs.readdirSync(emailPath);
          totalAttachments += files.filter(f => f !== 'nachricht.html' && f !== 'nachricht.eml' && f !== 'meta.json').length;
          for (const file of files) {
            const stat = fs.statSync(path.join(emailPath, file));
            if (stat.isFile()) totalSize += stat.size;
          }
        }
        
        const emailAddress = senderName
          .replace(/_at_/g, '@')
          .replace(/_/g, '.');
        
        return {
          folderName: senderName,
          emailAddress,
          emailCount: emailDirs.length,
          attachmentCount: totalAttachments,
          totalSize
        };
      });
      
      res.json({ 
        senders, 
        folder: { folderName: folder, displayName: folder.replace(/_/g, ' ') },
        account: { folderName: account, emailAddress: account.replace(/_at_/g, '@').replace(/_/g, '.') }
      });
    } catch (error) {
      console.error('Absender-Liste Fehler:', error);
      res.status(500).json({ error: 'Fehler beim Laden der Absender' });
    }
  });

  // GET /api/dokumentenarchiv/emails/:account/:folder/:sender - E-Mails eines Absenders
  router.get('/api/dokumentenarchiv/emails/:account/:folder/:sender', authenticateToken, async (req, res) => {
    try {
      const { account, folder, sender } = req.params;
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const senderPath = path.join(archiveDir, 'emails', account, folder, sender);
      
      if (!fs.existsSync(senderPath)) {
        return res.status(404).json({ error: 'Absender nicht gefunden' });
      }
      
      const emailFolders = fs.readdirSync(senderPath)
        .filter(f => fs.statSync(path.join(senderPath, f)).isDirectory())
        .sort((a, b) => b.localeCompare(a)); // Neueste zuerst
      
      const emails = emailFolders.map(emailFolderName => {
        const emailPath = path.join(senderPath, emailFolderName);
        const files = fs.readdirSync(emailPath);
        
        // Metadaten aus meta.json oder Ordnername
        const metaPath = path.join(emailPath, 'meta.json');
        let subject = 'Kein Betreff';
        let date = new Date();
        
        if (fs.existsSync(metaPath)) {
          try {
            const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
            subject = meta.subject || subject;
            if (meta.date) date = new Date(meta.date);
          } catch (e) { /* ignore */ }
        } else {
          // Fallback: aus Ordnername parsen (2026-02-17_0930_Betreff_id)
          const parts = emailFolderName.split('_');
          const dateStr = parts[0] || '';
          subject = parts.slice(2, -1).join(' ') || parts.slice(1, -1).join(' ') || 'Kein Betreff';
          try {
            date = new Date(dateStr);
            if (isNaN(date.getTime())) date = new Date();
          } catch (e) { /* ignore */ }
        }
        
        const attachments = files.filter(f => f !== 'nachricht.html' && f !== 'nachricht.eml' && f !== 'meta.json');
        const hasMessage = files.includes('nachricht.html');
        
        let totalSize = 0;
        for (const file of files) {
          const stat = fs.statSync(path.join(emailPath, file));
          if (stat.isFile()) totalSize += stat.size;
        }
        
        return {
          folderName: emailFolderName,
          subject: subject.replace(/_/g, ' '),
          date: date.toISOString(),
          attachmentCount: attachments.length,
          hasMessage,
          totalSize
        };
      });
      
      const emailAddress = sender.replace(/_at_/g, '@').replace(/_/g, '.');
      
      res.json({ 
        emails, 
        sender: { folderName: sender, emailAddress },
        folder: { folderName: folder, displayName: folder.replace(/_/g, ' ') },
        account: { folderName: account, emailAddress: account.replace(/_at_/g, '@').replace(/_/g, '.') }
      });
    } catch (error) {
      console.error('E-Mail-Liste Fehler:', error);
      res.status(500).json({ error: 'Fehler beim Laden der E-Mails' });
    }
  });

  // GET /api/dokumentenarchiv/emails/:account/:folder/:sender/:emailFolder - Einzelne E-Mail
  router.get('/api/dokumentenarchiv/emails/:account/:folder/:sender/:emailFolder', authenticateToken, async (req, res) => {
    try {
      const { account, folder, sender, emailFolder } = req.params;
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const emailPath = path.join(archiveDir, 'emails', account, folder, sender, emailFolder);
      
      if (!fs.existsSync(emailPath)) {
        return res.status(404).json({ error: 'E-Mail nicht gefunden' });
      }
      
      const files = fs.readdirSync(emailPath);
      const messageFile = files.find(f => f === 'nachricht.html');
      const attachments = files.filter(f => f !== 'nachricht.html' && f !== 'nachricht.eml' && f !== 'meta.json');
      
      let htmlContent = '';
      if (messageFile) {
        htmlContent = fs.readFileSync(path.join(emailPath, messageFile), 'utf8');
      }
      
      // Metadaten aus meta.json oder Ordnername
      let subject = 'Kein Betreff';
      let date = new Date();
      let senderEmail = sender.replace(/_at_/g, '@').replace(/_/g, '.');
      
      const metaPath = path.join(emailPath, 'meta.json');
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
          subject = meta.subject || subject;
          if (meta.date) date = new Date(meta.date);
          if (meta.senderEmail) senderEmail = meta.senderEmail;
        } catch (e) { /* ignore */ }
      } else {
        const parts = emailFolder.split('_');
        const dateStr = parts[0] || '';
        subject = parts.slice(2, -1).join(' ') || parts.slice(1, -1).join(' ') || 'Kein Betreff';
        try {
          date = new Date(dateStr);
          if (isNaN(date.getTime())) date = new Date();
        } catch (e) { /* ignore */ }
      }
      
      res.json({
        folderName: emailFolder,
        subject: subject.replace(/_/g, ' '),
        date: date.toISOString(),
        senderEmail,
        htmlContent,
        attachments: attachments.map(f => ({
          name: f,
          path: `/uploads/${safePrefix}/dokumentenarchiv/emails/${account}/${folder}/${sender}/${emailFolder}/${f}`,
          size: fs.statSync(path.join(emailPath, f)).size
        })),
        folder: { folderName: folder, displayName: folder.replace(/_/g, ' ') },
        account: { folderName: account, emailAddress: account.replace(/_at_/g, '@').replace(/_/g, '.') }
      });
    } catch (error) {
      console.error('E-Mail-Detail Fehler:', error);
      res.status(500).json({ error: 'Fehler beim Laden der E-Mail' });
    }
  });


  // ════════════════════════════════════════════
  // LOHNZETTEL ARCHIV ENDPUNKTE
  // ════════════════════════════════════════════

  // GET /api/dokumentenarchiv/lohnzettel - Alle Jahre
  router.get('/api/dokumentenarchiv/lohnzettel', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const lohnzettelPath = path.join(archiveDir, 'lohnzettel');
      
      if (!fs.existsSync(lohnzettelPath)) {
        fs.mkdirSync(lohnzettelPath, { recursive: true });
        return res.json({ years: [] });
      }
      
      const years = fs.readdirSync(lohnzettelPath)
        .filter(f => fs.statSync(path.join(lohnzettelPath, f)).isDirectory())
        .filter(f => /^\d{4}$/.test(f))
        .sort((a, b) => b.localeCompare(a))
        .map(year => {
          const stats = countFilesRecursive(path.join(lohnzettelPath, year));
          return { year, ...stats };
        });
      
      res.json({ years });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/dokumentenarchiv/lohnzettel/:year - Mitarbeiter eines Jahres
  router.get('/api/dokumentenarchiv/lohnzettel/:year', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { year } = req.params;
      const archiveDir = getArchiveDir(prefix);
      const yearPath = path.join(archiveDir, 'lohnzettel', year);
      
      if (!fs.existsSync(yearPath)) {
        return res.json({ employees: [] });
      }
      
      const employees = fs.readdirSync(yearPath)
        .filter(f => fs.statSync(path.join(yearPath, f)).isDirectory())
        .map(name => {
          const stats = countFilesRecursive(path.join(yearPath, name));
          return { name, ...stats };
        });
      
      res.json({ employees });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/dokumentenarchiv/lohnzettel/:year/:employee - Lohnzettel eines Mitarbeiters
  router.get('/api/dokumentenarchiv/lohnzettel/:year/:employee', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const { year, employee } = req.params;
      const archiveDir = getArchiveDir(prefix);
      const employeePath = path.join(archiveDir, 'lohnzettel', year, employee);
      
      if (!fs.existsSync(employeePath)) {
        return res.json({ files: [] });
      }
      
      const files = fs.readdirSync(employeePath)
        .filter(f => fs.statSync(path.join(employeePath, f)).isFile())
        .map(name => {
          const stat = fs.statSync(path.join(employeePath, name));
          return {
            name,
            size: stat.size,
            modified: stat.mtime,
            path: `/uploads/${safePrefix}/dokumentenarchiv/lohnzettel/${year}/${employee}/${name}`
          };
        })
        .sort((a, b) => b.name.localeCompare(a.name));
      
      res.json({ files });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // DATEIEN ENDPUNKTE
  // ════════════════════════════════════════════

  // GET /api/dokumentenarchiv/files/:folder - Dateien in einem Ordner
  router.get('/api/dokumentenarchiv/files/:folder', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const { folder } = req.params;
      const archiveDir = getArchiveDir(prefix);
      const folderPath = path.join(archiveDir, folder);
      
      if (!fs.existsSync(folderPath)) {
        return res.json({ files: [] });
      }
      
      const getAllFiles = (dir, basePath = '') => {
        const results = [];
        const items = fs.readdirSync(dir);
        
        for (const item of items) {
          const itemPath = path.join(dir, item);
          const relativePath = basePath ? `${basePath}/${item}` : item;
          
          try {
            const stat = fs.statSync(itemPath);
            if (stat.isFile()) {
              const fileFullPath = `/uploads/${safePrefix}/dokumentenarchiv/${folder}/${relativePath}`;
              const ext = path.extname(item).toLowerCase();
              const mimeTypes = {
                '.pdf': 'application/pdf',
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.gif': 'image/gif',
                '.webp': 'image/webp',
                '.txt': 'text/plain',
                '.csv': 'text/csv',
                '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              };
              results.push({
                name: item,
                path: fileFullPath,
                fullPath: fileFullPath,
                size: stat.size,
                modified: stat.mtime,
                modifiedAt: stat.mtime,
                extension: ext.slice(1),
                mimeType: mimeTypes[ext] || 'application/octet-stream',
                isImage: ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext),
                isPdf: ext === '.pdf'
              });
            } else if (stat.isDirectory()) {
              results.push(...getAllFiles(itemPath, relativePath));
            }
          } catch (e) {}
        }
        return results;
      };
      
      const files = getAllFiles(folderPath);
      files.sort((a, b) => new Date(b.modified) - new Date(a.modified));
      
      res.json({ files });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/dokumentenarchiv/sync - Archiv synchronisieren
  router.post('/api/dokumentenarchiv/sync', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const archiveDir = getArchiveDir(prefix);
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      const syncStats = { folders: 0, files: 0, errors: 0, copied: 0, skipped: 0 };
      
      // Basis-Ordner erstellen
      for (const folder of SOURCE_FOLDERS) {
        const folderPath = path.join(archiveDir, folder);
        if (!fs.existsSync(folderPath)) {
          fs.mkdirSync(folderPath, { recursive: true });
          syncStats.folders++;
        }
      }
      
      // Dateien aus Uploads kopieren
      const uploadsPath = path.join(UPLOADS_DIR, safePrefix);
      if (fs.existsSync(uploadsPath)) {
        for (const folder of SOURCE_FOLDERS) {
          const srcPath = path.join(uploadsPath, folder);
          const destPath = path.join(archiveDir, folder);
          
          if (fs.existsSync(srcPath)) {
            const files = fs.readdirSync(srcPath);
            for (const file of files) {
              const srcFile = path.join(srcPath, file);
              const destFile = path.join(destPath, file);
              
              try {
                if (fs.statSync(srcFile).isFile()) {
                  if (!fs.existsSync(destFile)) {
                    fs.copyFileSync(srcFile, destFile);
                    syncStats.files++;
                    syncStats.copied++;
                  } else {
                    syncStats.skipped++;
                  }
                }
              } catch (e) {
                syncStats.errors++;
              }
            }
          }
        }
      }
      
      console.log(`📁 Archiv synchronisiert: ${syncStats.files} Dateien`);
      res.json({ success: true, stats: syncStats });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/dokumentenarchiv/upload/:folder - Datei hochladen
  router.post('/api/dokumentenarchiv/upload/:folder', authenticateToken, archiveFolderUpload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      }
      
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const { folder } = req.params;
      
      res.json({
        success: true,
        file: {
          name: req.file.filename,
          originalName: req.file.originalname,
          size: req.file.size,
          path: `/uploads/${safePrefix}/dokumentenarchiv/${folder}/${req.file.filename}`
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // DELETE /api/dokumentenarchiv/files/:folder/:filename - Datei löschen
  router.delete('/api/dokumentenarchiv/files/:folder/:filename', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const { folder, filename } = req.params;
      const archiveDir = getArchiveDir(prefix);
      const filePath = path.join(archiveDir, folder, filename);
      
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Datei nicht gefunden' });
      }
      
      fs.unlinkSync(filePath);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // DELETE /api/dokumentenarchiv/file-by-path - Datei über vollen Pfad löschen (für verschachtelte Ordner)
  router.delete('/api/dokumentenarchiv/file-by-path', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const { filePath: relPath } = req.query;
      if (!relPath) return res.status(400).json({ error: 'filePath fehlt' });
      
      const archiveDir = getArchiveDir(prefix);
      const fullPath = path.join(archiveDir, relPath);
      
      // Sicherheitscheck: Pfad muss innerhalb von archiveDir bleiben
      if (!fullPath.startsWith(archiveDir)) {
        return res.status(403).json({ error: 'Zugriff verweigert' });
      }
      
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'Datei nicht gefunden' });
      }
      
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        // Ordner rekursiv löschen
        fs.rmSync(fullPath, { recursive: true, force: true });
        console.log(`🗑️ Ordner gelöscht: ${relPath}`);
      } else {
        fs.unlinkSync(fullPath);
        console.log(`🗑️ Datei gelöscht: ${relPath}`);
      }
      
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ Dokumentenarchiv Routes (17 Endpunkte)');
  return router;
};
