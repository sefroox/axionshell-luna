// ============================================
// EMAIL SYNC ROUTES
// Komplexe IMAP Sync und Archivierung
// ============================================
// Enthält:
// - POST /api/email/fetch (E-Mails abrufen)
// - POST /api/email/sync-archive (Archiv synchronisieren)
// - GET /api/email/archive (Archiv abrufen)
// - POST /api/emails/sync (IMAP Multi-Folder Sync)
// ============================================

const express = require('express');
const Imap = require('imap');
const { simpleParser } = require('mailparser');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    getEmailDb,
    getTenantArchiveDir,
    getTenantDocumentDir,
    io,
    UPLOADS_DIR
  } = deps;

  // ════════════════════════════════════════════
  // HELPER FUNKTIONEN
  // ════════════════════════════════════════════
  
  // IMAP Verbindung erstellen
  const createImapConnection = (config) => {
    return new Imap({
      user: config.incomingUser,
      password: config.incomingPass,
      host: config.incomingHost,
      port: parseInt(config.incomingPort) || 993,
      tls: config.incomingSecure !== false,
      tlsOptions: { rejectUnauthorized: false },
      connTimeout: 15000,
      authTimeout: 15000
    });
  };

  // Absender-E-Mail zu sicherem Ordnernamen
  const emailToFolderName = (email) => {
    if (!email) return 'unbekannt';
    const match = email.match(/<([^>]+)>/) || [null, email];
    const addr = match[1] || email;
    return addr.toLowerCase()
      .replace(/@/g, '_at_')
      .replace(/\./g, '_')
      .replace(/[^a-z0-9_-]/g, '');
  };

  // Eindeutige E-Mail-ID
  const generateEmailUniqueId = (email) => {
    if (email.messageId) {
      return email.messageId.replace(/[<>@./]/g, '_').substring(0, 30);
    }
    const str = `${email.date}|${email.senderEmail}|${email.subject}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash = hash & hash;
    }
    return `id_${Math.abs(hash).toString(36)}`;
  };

  // IMAP Folder Mapping
  const getImapFolderVariants = (localFolder) => {
    const variants = {
      'inbox': ['INBOX'],
      'sent': ['Sent', 'INBOX.Sent', 'Sent Messages', 'Sent Items', 'Gesendet'],
      'drafts': ['Drafts', 'INBOX.Drafts', 'Entwürfe'],
      'trash': ['Trash', 'INBOX.Trash', 'Papierkorb'],
      'spam': ['Junk', 'INBOX.Junk', 'Spam'],
      'archive': ['Archive', 'INBOX.Archive', 'Archiv']
    };
    return variants[localFolder] || [localFolder];
  };

  const getLocalFolderName = (imapFolder) => {
    const folder = imapFolder.toUpperCase();
    if (folder === 'INBOX') return 'inbox';
    if (folder.includes('SENT')) return 'sent';
    if (folder.includes('DRAFT') || folder.includes('ENTWURF')) return 'drafts';
    if (folder.includes('TRASH') || folder.includes('PAPIERKORB')) return 'trash';
    if (folder.includes('SPAM') || folder.includes('JUNK')) return 'spam';
    if (folder.includes('ARCHIV')) return 'archive';
    return imapFolder.toLowerCase();
  };


  // ════════════════════════════════════════════
  // POST /api/email/fetch
  // E-Mails aus IMAP abrufen
  // ════════════════════════════════════════════
  router.post('/api/email/fetch', authenticateToken, async (req, res) => {
    const config = req.body;
    const limit = parseInt(req.query.limit) || 20;
    console.log('📧 E-Mails abrufen:', config.incomingHost, 'Limit:', limit);
    
    if (!config.incomingHost || !config.incomingUser || !config.incomingPass) {
      return res.status(400).json({ success: false, error: 'IMAP-Konfiguration unvollständig' });
    }
    
    try {
      const imap = createImapConnection(config);
      const emails = [];
      const parsePromises = [];
      
      await new Promise((resolve, reject) => {
        imap.once('ready', () => {
          imap.openBox('INBOX', true, (err, box) => {
            if (err) {
              imap.end();
              return reject(err);
            }
            
            const total = box.messages.total;
            console.log(`📬 Postfach hat ${total} E-Mails`);
            
            if (total === 0) {
              imap.end();
              return resolve();
            }
            
            const start = Math.max(1, total - limit + 1);
            const fetchRange = `${start}:${total}`;
            
            const fetch = imap.seq.fetch(fetchRange, {
              bodies: '',
              struct: true
            });
            
            fetch.on('message', (msg, seqno) => {
              const parsePromise = new Promise((resolveMsg) => {
                msg.on('body', (stream) => {
                  simpleParser(stream, (err, parsed) => {
                    if (!err && parsed) {
                      emails.push({
                        id: `email_${Date.now()}_${seqno}`,
                        seqno,
                        messageId: parsed.messageId,
                        subject: parsed.subject || '(Kein Betreff)',
                        from: parsed.from?.text || '',
                        sender: parsed.from?.value?.[0]?.name || parsed.from?.text || '',
                        senderName: parsed.from?.value?.[0]?.name || '',
                        senderEmail: parsed.from?.value?.[0]?.address || '',
                        to: parsed.to?.text || '',
                        date: parsed.date?.toISOString() || new Date().toISOString(),
                        body: parsed.text || '',
                        text: parsed.text || '',
                        html: parsed.html || '',
                        hasAttachments: (parsed.attachments?.length || 0) > 0,
                        attachmentCount: parsed.attachments?.length || 0,
                        folder: 'inbox'
                      });
                    }
                    resolveMsg();
                  });
                });
              });
              parsePromises.push(parsePromise);
            });
            
            fetch.once('error', (err) => {
              console.error('Fetch error:', err);
            });
            
            fetch.once('end', async () => {
              await Promise.all(parsePromises);
              imap.end();
              resolve();
            });
          });
        });
        
        imap.once('error', (err) => {
          console.error('❌ IMAP Fehler:', err.message);
          reject(err);
        });
        
        imap.connect();
      });
      
      emails.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      console.log(`✅ ${emails.length} E-Mails abgerufen`);
      res.json({ success: true, emails });
      
    } catch (error) {
      console.error('❌ E-Mail Fetch Fehler:', error.message);
      res.status(500).json({ success: false, error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // POST /api/email/sync-archive
  // E-Mail-Archiv synchronisieren (vollständig aus Originalversion)
  // ════════════════════════════════════════════
  
  // Übersetzt IMAP-Ordnernamen ins Deutsche
  const translateFolderName = (folderName) => {
    const translations = {
      'INBOX': 'Posteingang', 'inbox': 'Posteingang', 'Inbox': 'Posteingang', 'Posteingang': 'Posteingang',
      'Sent': 'Gesendet', 'sent': 'Gesendet', 'SENT': 'Gesendet', 'Gesendet': 'Gesendet',
      'INBOX.Sent': 'Gesendet', 'Sent Messages': 'Gesendet', 'Sent Items': 'Gesendet',
      'Drafts': 'Entwürfe', 'drafts': 'Entwürfe', 'DRAFTS': 'Entwürfe', 'Entwürfe': 'Entwürfe',
      'Trash': 'Papierkorb', 'trash': 'Papierkorb', 'TRASH': 'Papierkorb', 'Papierkorb': 'Papierkorb',
      'Deleted': 'Papierkorb', 'Deleted Items': 'Papierkorb', 'Deleted Messages': 'Papierkorb',
      'Spam': 'Spam', 'spam': 'Spam', 'SPAM': 'Spam', 'Junk': 'Spam', 'junk': 'Spam',
      'archive': 'Archiv', 'Archive': 'Archiv', 'ARCHIVE': 'Archiv', 'Archiv': 'Archiv'
    };
    return translations[folderName] || folderName;
  };

  router.post('/api/email/sync-archive', authenticateToken, async (req, res) => {
    const prefix = req.prefix;
    const forceClean = req.query.clean === 'true';
    console.log(`📧 Sync E-Mail-Archiv für ${prefix}...`);
    
    try {
      const emailDb = getEmailDb(prefix);
      const allEmails = emailDb.getAll();
      const archiveDir = getTenantArchiveDir(prefix);
      const emailsArchiveDir = path.join(archiveDir, 'emails');
      
      const syncStats = { 
        total: allEmails.length, 
        archived: 0, 
        moved: 0, 
        deleted: 0, 
        skipped: 0, 
        attachments: 0, 
        errors: 0,
        cleaned: false 
      };
      
      // Bei forceClean: Archiv komplett löschen und neu aufbauen
      if (forceClean && fs.existsSync(emailsArchiveDir)) {
        console.log(`🗑️ Force Clean: Lösche E-Mail-Archiv...`);
        fs.rmSync(emailsArchiveDir, { recursive: true, force: true });
        syncStats.cleaned = true;
      }
      
      if (!fs.existsSync(emailsArchiveDir)) {
        fs.mkdirSync(emailsArchiveDir, { recursive: true });
      }
      
      if (!allEmails || allEmails.length === 0) {
        // Keine E-Mails im KI-Posteingang - lösche alles aus Archiv
        if (fs.existsSync(emailsArchiveDir)) {
          const accountDirs = fs.readdirSync(emailsArchiveDir).filter(f => 
            fs.statSync(path.join(emailsArchiveDir, f)).isDirectory()
          );
          for (const dir of accountDirs) {
            fs.rmSync(path.join(emailsArchiveDir, dir), { recursive: true, force: true });
          }
        }
        return res.json({
          success: true,
          stats: syncStats,
          message: 'Keine E-Mails im KI-Posteingang - Archiv geleert'
        });
      }
      
      // SCHRITT 1: Scanne bestehendes Archiv und erstelle Index
      const archiveIndex = new Map();
      
      if (fs.existsSync(emailsArchiveDir)) {
        const scanDir = (dirPath, depth = 0) => {
          if (depth > 4) return;
          try {
            const items = fs.readdirSync(dirPath).filter(f => 
              fs.statSync(path.join(dirPath, f)).isDirectory()
            );
            for (const item of items) {
              const itemPath = path.join(dirPath, item);
              const metaPath = path.join(itemPath, 'meta.json');
              if (fs.existsSync(metaPath)) {
                try {
                  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
                  if (meta.id) {
                    const relativePath = path.relative(emailsArchiveDir, itemPath);
                    const parts = relativePath.split(path.sep);
                    archiveIndex.set(meta.id, {
                      fullPath: itemPath,
                      folder: parts[1] || '',
                      account: parts[0] || '',
                      sender: parts[2] || '',
                      emailDir: item
                    });
                  }
                } catch (e) { /* ignore */ }
              } else {
                scanDir(itemPath, depth + 1);
              }
            }
          } catch (e) { /* ignore */ }
        };
        scanDir(emailsArchiveDir);
      }
      
      console.log(`📂 Archiv-Index: ${archiveIndex.size} E-Mails gefunden`);
      
      // SCHRITT 2: Verarbeite alle E-Mails aus KI-Posteingang
      const processedIds = new Set();
      
      for (const email of allEmails) {
        try {
          const emailId = email.id;
          if (!emailId) continue;
          
          processedIds.add(emailId);
          
          // Berechne Ziel-Pfad
          const accountEmail = email.accountEmail || email.accountId || 'default';
          const safeAccount = accountEmail.replace(/[^a-zA-Z0-9@._-]/g, '_').replace(/@/g, '_at_');
          const rawFolder = email.folder || 'INBOX';
          const folderName = translateFolderName(rawFolder);
          const safeFolder = folderName.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_');
          const senderEmail = email.senderEmail || (email.sender ? email.sender.match(/<(.+)>/)?.[1] : null) || 'unbekannt';
          const safeSender = senderEmail.replace(/[^a-zA-Z0-9@._-]/g, '_').replace(/@/g, '_at_');
          
          // Prüfe ob E-Mail bereits im Archiv ist
          const existing = archiveIndex.get(emailId);
          
          if (existing) {
            if (existing.folder === safeFolder) {
              syncStats.skipped++;
              continue;
            } else {
              // Anderer Ordner → VERSCHIEBEN
              console.log(`🔄 Verschiebe: ${email.subject?.substring(0, 30)} | ${existing.folder} → ${safeFolder}`);
              fs.rmSync(existing.fullPath, { recursive: true, force: true });
              
              // Aufräumen leerer Ordner
              const oldSenderPath = path.dirname(existing.fullPath);
              if (fs.existsSync(oldSenderPath) && fs.readdirSync(oldSenderPath).length === 0) {
                fs.rmSync(oldSenderPath, { recursive: true, force: true });
              }
              const oldFolderPath = path.dirname(oldSenderPath);
              if (fs.existsSync(oldFolderPath) && fs.readdirSync(oldFolderPath).length === 0) {
                fs.rmSync(oldFolderPath, { recursive: true, force: true });
              }
              
              syncStats.moved++;
            }
          }
          
          // Archiviere E-Mail (neu oder verschoben)
          const emailDate = email.date ? new Date(email.date) : new Date();
          const dateStr = emailDate.toISOString().split('T')[0];
          const timeStr = emailDate.toISOString().split('T')[1]?.substring(0, 5)?.replace(':', '') || '';
          const safeSubject = (email.subject || 'Kein_Betreff').substring(0, 40).replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_');
          const safeId = emailId.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 40);
          const emailFolderName = `${dateStr}_${timeStr}_${safeSubject}_${safeId}`;
          
          const fullEmailDir = path.join(emailsArchiveDir, safeAccount, safeFolder, safeSender, emailFolderName);
          fs.mkdirSync(fullEmailDir, { recursive: true });
          
          // Speichere meta.json mit der Original-ID
          const metaData = {
            id: emailId,
            subject: email.subject,
            sender: email.sender || email.senderName || email.senderEmail,
            senderEmail: email.senderEmail,
            date: email.date,
            folder: safeFolder,
            archivedAt: new Date().toISOString()
          };
          fs.writeFileSync(path.join(fullEmailDir, 'meta.json'), JSON.stringify(metaData, null, 2));
          
          // E-Mail als formatiertes HTML speichern
          const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${email.subject || 'Kein Betreff'}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 20px; max-width: 800px; margin: 0 auto; }
    .header { background: #f1f5f9; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
    .header p { margin: 5px 0; }
    .label { font-weight: bold; color: #64748b; }
    .body { line-height: 1.6; }
    .attachments { margin-top: 20px; padding: 15px; background: #fef3c7; border-radius: 8px; }
    .folder-badge { display: inline-block; background: #3b82f6; color: white; padding: 2px 8px; border-radius: 4px; font-size: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <p><span class="label">Ordner:</span> <span class="folder-badge">${folderName}</span></p>
    <p><span class="label">Von:</span> ${(email.sender || email.senderName || email.senderEmail || 'Unbekannt').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
    <p><span class="label">An:</span> ${email.to || accountEmail}</p>
    <p><span class="label">Datum:</span> ${emailDate.toLocaleString('de-AT')}</p>
    <p><span class="label">Betreff:</span> ${email.subject || '(Kein Betreff)'}</p>
  </div>
  <div class="body">
    ${email.html || email.body?.replace(/\n/g, '<br>') || email.text?.replace(/\n/g, '<br>') || '(Kein Inhalt)'}
  </div>
  ${email.attachments && email.attachments.length > 0 ? `
  <div class="attachments">
    <p><span class="label">Anhänge (${email.attachments.length}):</span></p>
    <ul>
      ${email.attachments.map(att => '<li>' + (att.filename || att.name || 'Anhang') + '</li>').join('')}
    </ul>
  </div>
  ` : ''}
</body>
</html>`;
          
          fs.writeFileSync(path.join(fullEmailDir, 'nachricht.html'), htmlContent, 'utf8');
          
          // Anhänge kopieren
          if (email.attachments && email.attachments.length > 0) {
            for (const att of email.attachments) {
              if (att.url) {
                try {
                  const sourcePath = path.join(UPLOADS_DIR, '..', att.url.replace(/^\//, ''));
                  if (fs.existsSync(sourcePath)) {
                    const destPath = path.join(fullEmailDir, att.filename || att.name || 'anhang');
                    fs.copyFileSync(sourcePath, destPath);
                    syncStats.attachments++;
                  }
                } catch (e) { /* ignore */ }
              }
            }
          }
          
          if (!existing) {
            syncStats.archived++;
            console.log(`📁 Neu: ${email.subject?.substring(0, 30)} → ${safeFolder}`);
          }
          
        } catch (emailErr) {
          console.error('E-Mail-Archivierungs-Fehler:', emailErr.message);
          syncStats.errors++;
        }
      }
      
      // SCHRITT 3: Lösche E-Mails die nicht mehr im KI-Posteingang sind
      for (const [emailId, info] of archiveIndex) {
        if (!processedIds.has(emailId)) {
          console.log(`🗑️ Lösche (nicht mehr im KI-Posteingang): ${info.emailDir}`);
          fs.rmSync(info.fullPath, { recursive: true, force: true });
          syncStats.deleted++;
          
          // Aufräumen leerer Ordner
          const senderPath = path.dirname(info.fullPath);
          if (fs.existsSync(senderPath) && fs.readdirSync(senderPath).length === 0) {
            fs.rmSync(senderPath, { recursive: true, force: true });
          }
          const folderPath = path.dirname(senderPath);
          if (fs.existsSync(folderPath) && fs.readdirSync(folderPath).length === 0) {
            fs.rmSync(folderPath, { recursive: true, force: true });
          }
          const accountPath = path.dirname(folderPath);
          if (fs.existsSync(accountPath) && fs.readdirSync(accountPath).length === 0) {
            fs.rmSync(accountPath, { recursive: true, force: true });
          }
        }
      }
      
      console.log(`✅ Sync abgeschlossen: ${syncStats.archived} neu, ${syncStats.moved} verschoben, ${syncStats.deleted} gelöscht, ${syncStats.skipped} unverändert`);
      
      res.json({
        success: true,
        stats: syncStats
      });
      
    } catch (error) {
      console.error('❌ Archivierungs-Fehler:', error.message);
      res.status(500).json({ success: false, error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /api/email/archive
  // Archivierte E-Mails abrufen
  // ════════════════════════════════════════════
  router.get('/api/email/archive', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const archiveDir = getTenantArchiveDir(prefix);
    const emailsArchiveDir = path.join(archiveDir, 'emails');
    
    try {
      if (!fs.existsSync(emailsArchiveDir)) {
        return res.json({ accounts: [], total: 0 });
      }
      
      const accounts = [];
      const accountDirs = fs.readdirSync(emailsArchiveDir).filter(f => 
        fs.statSync(path.join(emailsArchiveDir, f)).isDirectory()
      );
      
      for (const accountDir of accountDirs) {
        const accountPath = path.join(emailsArchiveDir, accountDir);
        const senderDirs = fs.readdirSync(accountPath).filter(f =>
          fs.statSync(path.join(accountPath, f)).isDirectory()
        );
        
        let emailCount = 0;
        const senders = [];
        
        for (const senderDir of senderDirs) {
          const senderPath = path.join(accountPath, senderDir);
          const emailDirs = fs.readdirSync(senderPath).filter(f =>
            fs.statSync(path.join(senderPath, f)).isDirectory()
          );
          emailCount += emailDirs.length;
          senders.push({
            name: senderDir,
            count: emailDirs.length
          });
        }
        
        accounts.push({
          name: accountDir,
          emailCount,
          senderCount: senders.length,
          senders: senders.slice(0, 10) // Top 10
        });
      }
      
      res.json({ 
        accounts, 
        total: accounts.reduce((sum, a) => sum + a.emailCount, 0) 
      });
      
    } catch (error) {
      console.error('Archive Error:', error);
      res.status(500).json({ error: error.message });
    }
  });



  // ════════════════════════════════════════════
  // POST /api/emails/sync
  // Multi-Folder IMAP Sync (vollständig aus Originalversion)
  // ════════════════════════════════════════════
  router.post('/api/emails/sync', authenticateToken, async (req, res) => {
    const config = req.body;
    const limit = parseInt(req.query.limit) || 50;
    const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    
    const accountId = config.id || config.email || config.incomingUser;
    const accountEmail = config.email || config.incomingUser;
    
    if (!config.incomingHost || !config.incomingUser || !config.incomingPass) {
      return res.status(400).json({ success: false, error: 'IMAP-Konfiguration unvollständig' });
    }
    
    console.log(`📬 E-Mail-Sync für Konto: ${accountEmail} (ID: ${accountId}) [${prefix}]`);
    
    try {
      const imap = createImapConnection(config);
      const newEmails = [];
      const updatedEmails = [];
      const deletedIds = [];
      const syncedFolders = [];
      
      // Get all local emails FOR THIS ACCOUNT to check what's been deleted on server
      const allLocalEmails = emailDb.getAll();
      const localEmails = allLocalEmails.filter(e => e.accountId === accountId || e.accountEmail === accountEmail);
      const serverMessageIds = new Set();
      
      await new Promise((resolve, reject) => {
        imap.once('ready', async () => {
          try {
            // First, get all available folders dynamically
            const availableFolders = await new Promise((resolveFolders) => {
              imap.getBoxes((err, boxes) => {
                if (err) {
                  console.log('📁 Konnte Ordnerliste nicht abrufen, nutze Standard');
                  return resolveFolders(['INBOX']);
                }
                
                const flattenBoxes = (boxes, pfx = '') => {
                  let result = [];
                  for (const [name, box] of Object.entries(boxes)) {
                    const fullName = pfx ? `${pfx}${box.delimiter || '.'}${name}` : name;
                    result.push(fullName);
                    if (box.children) {
                      result = result.concat(flattenBoxes(box.children, fullName));
                    }
                  }
                  return result;
                };
                
                resolveFolders(flattenBoxes(boxes));
              });
            });
            
            console.log('📁 Verfügbare Ordner:', availableFolders);
            
            // Find folders to sync (match common patterns)
            const foldersToSync = [];
            
            if (availableFolders.includes('INBOX')) {
              foldersToSync.push('INBOX');
            }
            
            const sentFolder = availableFolders.find(f => 
              f.toUpperCase().includes('SENT') || 
              f.toUpperCase().includes('GESENDET') ||
              f === 'INBOX.Sent'
            );
            if (sentFolder) foldersToSync.push(sentFolder);
            
            const trashFolder = availableFolders.find(f => 
              f.toUpperCase().includes('TRASH') || 
              f.toUpperCase().includes('DELETED') ||
              f.toUpperCase().includes('PAPIERKORB') ||
              f === 'INBOX.Trash'
            );
            if (trashFolder) foldersToSync.push(trashFolder);
            
            const spamFolder = availableFolders.find(f => 
              f.toUpperCase().includes('SPAM') || 
              f.toUpperCase().includes('JUNK') ||
              f === 'INBOX.Junk' ||
              f === 'INBOX.Spam'
            );
            if (spamFolder) foldersToSync.push(spamFolder);
            
            const draftsFolder = availableFolders.find(f => 
              f.toUpperCase().includes('DRAFT') || 
              f.toUpperCase().includes('ENTWURF') ||
              f === 'INBOX.Drafts'
            );
            if (draftsFolder) foldersToSync.push(draftsFolder);
            
            console.log('📬 Synchronisiere Ordner:', foldersToSync);
            
            for (const folderName of foldersToSync) {
              try {
                const currentLocalFolder = getLocalFolderName(folderName);
                console.log(`🔄 Syncing folder: ${folderName} → ${currentLocalFolder}`);
                
                await new Promise((resolveFolder) => {
                  imap.openBox(folderName, true, (err, box) => {
                    if (err) {
                      console.log(`📁 Ordner ${folderName} nicht verfügbar: ${err.message}`);
                      return resolveFolder();
                    }
                    
                    const total = box.messages.total;
                    console.log(`📬 ${folderName} → ${currentLocalFolder}: ${total} E-Mails`);
                    
                    syncedFolders.push({ imapFolder: folderName, localFolder: currentLocalFolder, total });
                    
                    if (total === 0) {
                      return resolveFolder();
                    }
                    
                    const start = Math.max(1, total - limit + 1);
                    const fetchRange = `${start}:${total}`;
                    
                    const fetch = imap.seq.fetch(fetchRange, {
                      bodies: '',
                      struct: true
                    });
                    
                    const parsePromises = [];
                    const folderForThisBatch = currentLocalFolder;
                    
                    fetch.on('message', (msg, seqno) => {
                      let buffer = '';
                      let attrs = null;
                      
                      msg.on('body', (stream) => {
                        stream.on('data', (chunk) => {
                          buffer += chunk.toString('utf8');
                        });
                      });
                      
                      msg.on('attributes', (a) => {
                        attrs = a;
                      });
                      
                      const parsePromise = new Promise((resolveMsg) => {
                        msg.once('end', async () => {
                          try {
                            const parsed = await simpleParser(buffer);
                            const messageId = parsed.messageId || `${parsed.from?.value?.[0]?.address}_${parsed.date?.getTime()}_${seqno}`;
                            
                            serverMessageIds.add(messageId);
                            
                            // Check if already exists
                            const existing = localEmails.find(e => e.messageId === messageId);
                            
                            if (existing) {
                              // App ist Master für Folder-Zuordnung - NICHT vom IMAP überschreiben!
                              // (User kann im KI-Posteingang Emails manuell verschieben)
                              
                              // Nachholen: Anhänge speichern falls fehlend
                              if (!existing.attachments || existing.attachments.length === 0) {
                                if (parsed.attachments && parsed.attachments.length > 0) {
                                  const emailAttachDir = getTenantDocumentDir(prefix, 'emails');
                                  const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
                                  const nachgeholt = [];
                                  for (const att of parsed.attachments) {
                                    const validTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg', 'image/gif', 'application/vnd.openxmlformats-officedocument'];
                                    if (validTypes.some(t => att.contentType?.includes(t))) {
                                      try {
                                        const ext = att.filename?.split('.').pop() || 'pdf';
                                        const safeFilename = `email-att-${Date.now()}-${Math.random().toString(36).substr(2, 6)}.${ext}`;
                                        fs.writeFileSync(path.join(emailAttachDir, safeFilename), att.content);
                                        nachgeholt.push({
                                          filename: att.filename || safeFilename,
                                          contentType: att.contentType,
                                          size: att.size,
                                          url: `/uploads/${safePrefix}/emails/${safeFilename}`
                                        });
                                      } catch (e) { /* ignore */ }
                                    }
                                  }
                                  if (nachgeholt.length > 0) {
                                    const emailDb = getEmailDb(prefix);
                                    emailDb.update(existing.id, { attachments: nachgeholt, hasAttachments: true });
                                    existing.attachments = nachgeholt;
                                    console.log(`  📎 ${nachgeholt.length} Anhänge nachgeholt für: "${existing.subject?.substring(0, 30)}"`);
                                    if (!updatedEmails.includes(existing)) updatedEmails.push(existing);
                                  }
                                }
                              }
                              
                              // Nachholen: Archiv-Eintrag erstellen falls fehlend
                              try {
                                const archiveDir = getTenantArchiveDir(prefix);
                                const emailsArchiveDir = path.join(archiveDir, 'emails');
                                const accountFolder = emailToFolderName(accountEmail);
                                const folderTranslations = {
                                  'inbox': 'Posteingang', 'sent': 'Gesendet', 'drafts': 'Entwuerfe',
                                  'trash': 'Papierkorb', 'spam': 'Spam', 'archive': 'Archiv'
                                };
                                const safeFolder = folderTranslations[existing.folder] || existing.folder;
                                const senderFolder = emailToFolderName(existing.senderEmail || existing.sender);
                                const eDate = new Date(existing.date);
                                const eDateStr = eDate.toISOString().replace(/[:.]/g, '-').substring(0, 16);
                                const eUniqueId = generateEmailUniqueId(existing);
                                const eSafeSubject = (existing.subject || 'Kein_Betreff')
                                  .substring(0, 40).replace(/[^a-zA-Z0-9äöüÄÖÜß\s-]/g, '').replace(/\s+/g, '_').trim() || 'Email';
                                const eEmailFolderName = `${eDateStr}_${eSafeSubject}_${eUniqueId}`;
                                const eFullDir = path.join(emailsArchiveDir, accountFolder, safeFolder, senderFolder, eEmailFolderName);
                                
                                if (!fs.existsSync(eFullDir)) {
                                  fs.mkdirSync(eFullDir, { recursive: true });
                                  fs.writeFileSync(path.join(eFullDir, 'nachricht.eml'), buffer, 'utf8');
                                  fs.writeFileSync(path.join(eFullDir, 'meta.json'), JSON.stringify({
                                    id: existing.messageId, subject: existing.subject,
                                    sender: existing.sender, senderEmail: existing.senderEmail,
                                    date: existing.date, folder: safeFolder,
                                    archivedAt: new Date().toISOString()
                                  }, null, 2));
                                  // Anhänge direkt schreiben
                                  if (parsed.attachments && parsed.attachments.length > 0) {
                                    for (const att of parsed.attachments) {
                                      try {
                                        const safeName = (att.filename || 'anhang').replace(/[^a-zA-Z0-9äöüÄÖÜß._-]/g, '_');
                                        fs.writeFileSync(path.join(eFullDir, safeName), att.content);
                                      } catch (e) { /* ignore */ }
                                    }
                                  }
                                  console.log(`  📁 Archiv nachgeholt: ${accountFolder}/${safeFolder}/${senderFolder}/`);
                                }
                              } catch (archErr) { /* ignore */ }
                              
                              resolveMsg();
                              return;
                            }
                            
                            // Process attachments - save to tenant emails folder
                            const savedAttachments = [];
                            if (parsed.attachments && parsed.attachments.length > 0) {
                              const emailAttachDir = getTenantDocumentDir(prefix, 'emails');
                              if (!fs.existsSync(emailAttachDir)) {
                                fs.mkdirSync(emailAttachDir, { recursive: true });
                              }
                              const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
                              for (const att of parsed.attachments) {
                                const validTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg', 'image/gif', 'application/vnd.openxmlformats-officedocument'];
                                if (validTypes.some(t => att.contentType?.includes(t))) {
                                  try {
                                    const ext = att.filename?.split('.').pop() || 'pdf';
                                    const safeFilename = `email-att-${Date.now()}-${Math.random().toString(36).substr(2, 6)}.${ext}`;
                                    const filePath = path.join(emailAttachDir, safeFilename);
                                    fs.writeFileSync(filePath, att.content);
                                    savedAttachments.push({
                                      filename: att.filename || safeFilename,
                                      contentType: att.contentType,
                                      size: att.size,
                                      url: `/uploads/${safePrefix}/emails/${safeFilename}`
                                    });
                                    console.log(`  📎 Anhang gespeichert: ${att.filename || safeFilename}`);
                                  } catch (attErr) {
                                    console.error('Anhang speichern Fehler:', attErr.message);
                                  }
                                }
                              }
                            }
                            
                            const isRead = attrs?.flags?.includes('\\Seen') || false;
                            const isStarred = attrs?.flags?.includes('\\Flagged') || false;
                            
                            const emailData = {
                              id: `email_${Date.now()}_${seqno}_${Math.random().toString(36).substr(2, 4)}`,
                              messageId,
                              uid: attrs?.uid,
                              seqno,
                              folder: folderForThisBatch,
                              accountId: accountId,
                              accountEmail: accountEmail,
                              subject: parsed.subject || '(Kein Betreff)',
                              sender: parsed.from?.text || 'Unbekannt',
                              senderName: parsed.from?.value?.[0]?.name || '',
                              senderEmail: parsed.from?.value?.[0]?.address || '',
                              to: parsed.to?.text || '',
                              date: parsed.date?.toISOString() || new Date().toISOString(),
                              body: parsed.text || parsed.html?.replace(/<[^>]*>/g, '') || '',
                              text: parsed.text || '',
                              html: parsed.html || '',
                              hasAttachments: savedAttachments.length > 0,
                              attachments: savedAttachments,
                              status: 'new',
                              isRead,
                              isStarred
                            };
                            
                            console.log(`📧 NEUE E-Mail: "${emailData.subject?.substring(0,30)}" → ${folderForThisBatch}`);
                            emailDb.create(emailData);
                            newEmails.push(emailData);
                            
                            // E-Mail als .eml + Anhänge in Archiv-Ordnerstruktur speichern
                            try {
                              const archiveDir = getTenantArchiveDir(prefix);
                              const emailsArchiveDir = path.join(archiveDir, 'emails');
                              const accountFolder = emailToFolderName(accountEmail);
                              const folderTranslations = {
                                'inbox': 'Posteingang', 'sent': 'Gesendet', 'drafts': 'Entwuerfe',
                                'trash': 'Papierkorb', 'spam': 'Spam', 'archive': 'Archiv'
                              };
                              const safeFolder = folderTranslations[folderForThisBatch] || folderForThisBatch;
                              const senderFolder = emailToFolderName(emailData.senderEmail || emailData.sender);
                              
                              const date = new Date(emailData.date);
                              const dateStr = date.toISOString().replace(/[:.]/g, '-').substring(0, 16);
                              const uniqueId = generateEmailUniqueId(emailData);
                              const safeSubject = (emailData.subject || 'Kein_Betreff')
                                .substring(0, 40).replace(/[^a-zA-Z0-9äöüÄÖÜß\s-]/g, '').replace(/\s+/g, '_').trim() || 'Email';
                              const emailFolderName = `${dateStr}_${safeSubject}_${uniqueId}`;
                              
                              const fullEmailDir = path.join(emailsArchiveDir, accountFolder, safeFolder, senderFolder, emailFolderName);
                              if (!fs.existsSync(fullEmailDir)) {
                                fs.mkdirSync(fullEmailDir, { recursive: true });
                                
                                // .eml speichern (roher Email-Buffer)
                                fs.writeFileSync(path.join(fullEmailDir, 'nachricht.eml'), buffer, 'utf8');
                                
                                // meta.json
                                const metaData = {
                                  id: emailData.messageId,
                                  subject: emailData.subject,
                                  sender: emailData.sender,
                                  senderEmail: emailData.senderEmail,
                                  date: emailData.date,
                                  folder: safeFolder,
                                  archivedAt: new Date().toISOString()
                                };
                                fs.writeFileSync(path.join(fullEmailDir, 'meta.json'), JSON.stringify(metaData, null, 2));
                                
                                // nachricht.html (formatierte Ansicht)
                                const htmlContent = `<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8"><title>${(emailData.subject || 'Kein Betreff').replace(/</g, '&lt;')}</title>
<style>body{font-family:sans-serif;max-width:900px;margin:0 auto;padding:20px;background:#f8fafc}.email-container{background:#fff;border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,0.1);overflow:hidden}.header{background:linear-gradient(135deg,#3b82f6,#1d4ed8);color:#fff;padding:20px}.header h2{margin:0 0 10px}.meta{display:flex;flex-wrap:wrap;gap:8px;font-size:13px}.meta span{background:rgba(255,255,255,0.15);padding:4px 10px;border-radius:6px}.badge{display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;background:#fbbf24;color:#78350f;margin-left:8px}.content{padding:20px}.body-text{background:#f1f5f9;border-radius:8px;padding:16px;line-height:1.6;white-space:pre-wrap}.attachments{border-top:1px solid #e2e8f0;padding:12px 20px;font-size:13px;color:#475569}</style>
</head><body><div class="email-container">
<div class="header"><h2>${(emailData.subject || '(Kein Betreff)').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</h2>
<div class="meta"><span>Von: ${(emailData.sender || 'Unbekannt').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>
<span>An: ${(emailData.to || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>
<span>Datum: ${date.toLocaleDateString('de-AT')} ${date.toLocaleTimeString('de-AT')}</span>
<span class="badge">${safeFolder}</span></div></div>
<div class="content"><div class="body-text">${emailData.html || emailData.body?.replace(/\n/g, '<br>') || emailData.text?.replace(/\n/g, '<br>') || '(Kein Inhalt)'}</div></div>
${savedAttachments.length > 0 ? '<div class="attachments">📎 Anhänge: ' + savedAttachments.map(a => a.filename).join(', ') + '</div>' : ''}
</div></body></html>`;
                                fs.writeFileSync(path.join(fullEmailDir, 'nachricht.html'), htmlContent, 'utf8');
                                
                                // Anhänge direkt aus parsed.attachments in den Ordner schreiben
                                if (parsed.attachments && parsed.attachments.length > 0) {
                                  for (const att of parsed.attachments) {
                                    try {
                                      const safeName = (att.filename || 'anhang').replace(/[^a-zA-Z0-9äöüÄÖÜß._-]/g, '_');
                                      fs.writeFileSync(path.join(fullEmailDir, safeName), att.content);
                                    } catch (e) { /* ignore */ }
                                  }
                                }
                                
                                console.log(`  📁 Archiv: ${accountFolder}/${safeFolder}/${senderFolder}/${emailFolderName}/`);
                              }
                            } catch (archiveErr) {
                              console.error('Archiv-Speicherung Fehler:', archiveErr.message);
                            }
                            
                          } catch (parseErr) {
                            console.error('Parse Error:', parseErr.message);
                          }
                          resolveMsg();
                        });
                      });
                      parsePromises.push(parsePromise);
                    });
                    
                    fetch.once('error', (fetchErr) => {
                      console.error(`Fetch error ${folderName}:`, fetchErr.message);
                      resolveFolder();
                    });
                    
                    fetch.once('end', async () => {
                      await Promise.all(parsePromises);
                      resolveFolder();
                    });
                  });
                });
              } catch (folderErr) {
                console.error(`Folder ${folderName} error:`, folderErr.message);
              }
            }
            
            imap.end();
            resolve();
          } catch (syncErr) {
            imap.end();
            reject(syncErr);
          }
        });
        
        imap.once('error', reject);
        imap.connect();
      });
      
      // Check for emails deleted on server (only for inbox)
      const inboxEmails = localEmails.filter(e => e.folder === 'inbox');
      for (const localEmail of inboxEmails) {
        if (localEmail.messageId && !serverMessageIds.has(localEmail.messageId)) {
          emailDb.delete(localEmail.id);
          deletedIds.push(localEmail.id);
          console.log(`🗑️ Lokal gelöscht (nicht mehr auf Server): ${localEmail.subject?.substring(0, 30)}`);
        }
      }
      
      console.log(`✅ Sync: ${newEmails.length} neu, ${updatedEmails.length} aktualisiert, ${deletedIds.length} gelöscht`);
      console.log(`📁 Synchronisierte Ordner:`, syncedFolders);
      
      if (io) {
        io.emit('data_change', { type: 'email', action: 'sync', data: { new: newEmails, updated: updatedEmails, deleted: deletedIds } });
      }
      
      res.json({ 
        success: true, 
        newCount: newEmails.length, 
        updatedCount: updatedEmails.length, 
        deletedCount: deletedIds.length, 
        syncedFolders,
        emails: newEmails 
      });
      
    } catch (error) {
      console.error('❌ E-Mail Sync Fehler:', error.message);
      res.status(500).json({ success: false, error: error.message });
    }
  });


  console.log('  ✓ Email Sync Routes (4 Endpunkte)');
  return router;
};
