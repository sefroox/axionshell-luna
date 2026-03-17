// ============================================
// ARCHIVE SYNC SERVICE
// Intelligente Datei-Suche und Auto-Sync
// ============================================
// Funktionen:
// - findSourceFile: Sucht Dateien in verschiedenen Pfaden
// - syncArchiveFolder: Synchronisiert einen Ordner ins Archiv
// - syncSingleProjectArchive: Synchronisiert Projekt-Akten
// - initAutoSync: Startet Auto-Sync Timer
// ============================================

const fs = require('fs');
const path = require('path');

module.exports = function(deps) {
  const {
    getTenantArchiveDir,
    getTenantDb,
    globalDb,
    UPLOADS_DIR,
    DATA_DIR
  } = deps;

  // Standard-Ordner
  const SOURCE_FOLDERS = [
    'eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 
    'emails', 'projekte', 'kontakte', 'darlehen', 
    'subunternehmer', 'lohnzettel', 'sonstiges'
  ];

  // ════════════════════════════════════════════
  // INTELLIGENTE DATEI-SUCHE
  // ════════════════════════════════════════════
  const findSourceFile = (fileUrl, prefix = 'nexgen_') => {
    if (!fileUrl) return null;
    
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
    const archiveDir = getTenantArchiveDir(prefix);
    
    let relativePath = fileUrl;
    
    // URL normalisieren
    if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
      const urlMatch = relativePath.match(/\/uploads\/(.+)$/);
      if (urlMatch) {
        relativePath = urlMatch[1];
      } else {
        return null;
      }
    } else if (relativePath.startsWith('/uploads/dokumentenarchiv/')) {
      relativePath = relativePath.replace('/uploads/dokumentenarchiv/', '');
    } else if (relativePath.startsWith('/uploads/')) {
      relativePath = relativePath.replace('/uploads/', '');
    }
    
    const fileName = path.basename(relativePath);
    const docTypes = SOURCE_FOLDERS;
    
    // Mögliche Pfade
    const possiblePaths = [
      path.join(UPLOADS_DIR, relativePath),
      path.join(UPLOADS_DIR, safePrefix, relativePath),
      path.join(archiveDir, relativePath),
      ...docTypes.map(t => path.join(UPLOADS_DIR, safePrefix, t, fileName)),
      ...docTypes.map(t => path.join(archiveDir, t, fileName))
    ];
    
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        return p;
      }
    }
    
    return null;
  };


  // ════════════════════════════════════════════
  // ORDNER SYNCHRONISATION
  // ════════════════════════════════════════════
  const syncArchiveFolder = async (sourceFolder, prefix = 'nexgen_') => {
    const stats = { copied: 0, skipped: 0, errors: 0 };
    
    try {
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const archiveDir = getTenantArchiveDir(prefix);
      const sourcePath = path.join(UPLOADS_DIR, safePrefix, sourceFolder);
      const destPath = path.join(archiveDir, sourceFolder);
      
      if (!fs.existsSync(sourcePath)) {
        return stats;
      }
      
      if (!fs.existsSync(destPath)) {
        fs.mkdirSync(destPath, { recursive: true });
      }
      
      const files = fs.readdirSync(sourcePath);
      
      for (const file of files) {
        const srcFile = path.join(sourcePath, file);
        const destFile = path.join(destPath, file);
        
        try {
          const srcStat = fs.statSync(srcFile);
          
          if (srcStat.isFile()) {
            if (!fs.existsSync(destFile)) {
              fs.copyFileSync(srcFile, destFile);
              stats.copied++;
            } else {
              const destStat = fs.statSync(destFile);
              if (srcStat.mtime > destStat.mtime) {
                fs.copyFileSync(srcFile, destFile);
                stats.copied++;
              } else {
                stats.skipped++;
              }
            }
          }
        } catch (e) {
          stats.errors++;
        }
      }
    } catch (error) {
      console.error(`Sync Error für ${sourceFolder}:`, error.message);
      stats.errors++;
    }
    
    return stats;
  };


  // ════════════════════════════════════════════
  // PROJEKT-AKTEN SYNCHRONISATION
  // ════════════════════════════════════════════
  const copyToProjectArchive = (sourceFile, projectFolder, subFolder, fileName, prefix) => {
    if (!sourceFile || !fs.existsSync(sourceFile)) return false;
    
    const archiveDir = getTenantArchiveDir(prefix);
    const destDir = path.join(archiveDir, 'projekte', projectFolder, subFolder);
    
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    
    const destFile = path.join(destDir, fileName);
    
    if (!fs.existsSync(destFile)) {
      try {
        fs.copyFileSync(sourceFile, destFile);
        return true;
      } catch (e) {
        return false;
      }
    }
    return false;
  };

  const syncSingleProjectArchive = async (projectIds, prefix = 'nexgen_') => {
    const stats = { copied: 0, skipped: 0, errors: 0, foldersCreated: 0 };
    
    if (!projectIds || projectIds.length === 0) return stats;
    
    // Unterordner-Struktur (wie im Frontend)
    const PROJECT_SUBFOLDERS = [
      'eingangsrechnungen', 'ausgangsrechnungen', 'subangebote', 'angebote', 'bautagebuch',
      'dokumente/plaene', 'dokumente/baugenehmigungen', 'dokumente/kauf', 'dokumente/verkauf', 'dokumente/sonstiges'
    ];
    
    try {
      const projectsDb = getTenantDb('projects', prefix);
      const invInDb = getTenantDb('invoicesIncoming', prefix);
      const invOutDb = getTenantDb('invoicesOutgoing', prefix);
      const offersDb = getTenantDb('offers', prefix);
      const subOffersDb = getTenantDb('subcontractorOffers', prefix);
      const archiveDir = getTenantArchiveDir(prefix);
      
      // Auch Quell-Ordner (für Uploads)
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const sourceBaseDir = path.join(UPLOADS_DIR, safePrefix, 'projekte');
      
      const allProjects = projectsDb.getAll();
      const projects = allProjects.filter(p => projectIds.includes(p.id));
      
      for (const project of projects) {
        try {
          const projectFolderName = (project.costCenterCode || project.name || project.id)
            .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_')
            .substring(0, 50);
          
          // ✅ Projekt-Ordnerstruktur in BEIDEN Locations erstellen
          const archiveProjectDir = path.join(archiveDir, 'projekte', projectFolderName);
          const sourceProjectDir = path.join(sourceBaseDir, projectFolderName);
          
          [archiveProjectDir, sourceProjectDir].forEach(baseDir => {
            PROJECT_SUBFOLDERS.forEach(subfolder => {
              const fullPath = path.join(baseDir, subfolder);
              if (!fs.existsSync(fullPath)) {
                fs.mkdirSync(fullPath, { recursive: true });
                stats.foldersCreated++;
              }
            });
          });
          
          // Eingangsrechnungen
          const projectERs = invInDb.getAll().filter(inv => 
            inv.projectId === project.id || 
            (inv.allocations && inv.allocations.some(a => a.entityId === project.id))
          );
          
          for (const inv of projectERs) {
            if (inv.fileUrl) {
              const sourceFile = findSourceFile(inv.fileUrl, prefix);
              const fileName = path.basename(inv.fileUrl);
              if (copyToProjectArchive(sourceFile, projectFolderName, 'eingangsrechnungen', fileName, prefix)) {
                stats.copied++;
              } else {
                stats.skipped++;
              }
            }
          }
          
          // Ausgangsrechnungen
          const projectARs = invOutDb.getAll().filter(inv => 
            inv.projectId === project.id || 
            (inv.allocations && inv.allocations.some(a => a.entityId === project.id))
          );
          
          for (const inv of projectARs) {
            if (inv.fileUrl) {
              const sourceFile = findSourceFile(inv.fileUrl, prefix);
              const fileName = path.basename(inv.fileUrl);
              if (copyToProjectArchive(sourceFile, projectFolderName, 'ausgangsrechnungen', fileName, prefix)) {
                stats.copied++;
              } else {
                stats.skipped++;
              }
            }
          }
          
          // Angebote
          const projectOffers = offersDb.getAll().filter(o => o.projectId === project.id);
          
          for (const offer of projectOffers) {
            if (offer.fileUrl) {
              const sourceFile = findSourceFile(offer.fileUrl, prefix);
              const fileName = path.basename(offer.fileUrl);
              if (copyToProjectArchive(sourceFile, projectFolderName, 'angebote', fileName, prefix)) {
                stats.copied++;
              } else {
                stats.skipped++;
              }
            }
          }
          
          // ✅ Subangebote (NEU!)
          const projectSubOffers = subOffersDb.getAll().filter(o => o.projectId === project.id);
          
          for (const subOffer of projectSubOffers) {
            if (subOffer.fileUrl) {
              const sourceFile = findSourceFile(subOffer.fileUrl, prefix);
              const fileName = path.basename(subOffer.fileUrl);
              if (copyToProjectArchive(sourceFile, projectFolderName, 'subangebote', fileName, prefix)) {
                stats.copied++;
              } else {
                stats.skipped++;
              }
            }
          }
          
        } catch (projectError) {
          console.error(`Fehler bei Projekt ${project.name}:`, projectError.message);
          stats.errors++;
        }
      }
      
      if (stats.copied > 0 || stats.foldersCreated > 0) {
        console.log(`📁 Projekt-Sync: ${stats.copied} Dateien kopiert, ${stats.foldersCreated} Ordner erstellt`);
      }
      
    } catch (error) {
      console.error('Projekt-Sync Fehler:', error);
      stats.errors++;
    }
    
    return stats;
  };


  // ════════════════════════════════════════════
  // AUTO-SYNC FÜR ALLE MANDANTEN
  // ════════════════════════════════════════════
  const syncAllTenants = async () => {
    try {
      const companies = globalDb.companies.getAll();
      
      for (const company of companies) {
        if (!company.dbPrefix) continue;
        
        // 1. Standard-Ordner synchronisieren (Quell → Archiv)
        for (const folder of SOURCE_FOLDERS) {
          try {
            await syncArchiveFolder(folder, company.dbPrefix);
          } catch (e) {
            // Silently skip errors
          }
        }
        
        // 2. ✅ NEU: Projekt-Akten synchronisieren (alle Projekte)
        try {
          const projectsDb = getTenantDb('projects', company.dbPrefix);
          const allProjects = projectsDb.getAll() || [];
          if (allProjects.length > 0) {
            const projectIds = allProjects.map(p => p.id);
            await syncSingleProjectArchive(projectIds, company.dbPrefix);
          }
        } catch (e) {
          // Silently skip errors
        }
      }
    } catch (error) {
      console.error('Auto-Sync Fehler:', error.message);
    }
  };

  // ════════════════════════════════════════════
  // AUTO-SYNC TIMER INITIALISIEREN
  // ════════════════════════════════════════════
  const initAutoSync = (intervalMinutes = 5) => {
    // Initiale Synchronisation nach 3 Sekunden
    setTimeout(() => {
      console.log('📦 Initiale Dokumentenarchiv-Synchronisation...');
      syncAllTenants();
    }, 3000);
    
    // Regelmäßiger Auto-Sync
    setInterval(() => {
      syncAllTenants();
    }, intervalMinutes * 60 * 1000);
    
    console.log(`  ✓ Archive Auto-Sync (alle ${intervalMinutes} Min)`);
  };

  // ════════════════════════════════════════════
  // EXPORT
  // ════════════════════════════════════════════
  return {
    findSourceFile,
    syncArchiveFolder,
    syncSingleProjectArchive,
    syncAllTenants,
    initAutoSync,
    SOURCE_FOLDERS
  };
};
