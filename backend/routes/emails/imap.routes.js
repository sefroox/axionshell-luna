// ============================================
// EMAIL IMAP ROUTES
// Extrahiert aus server.js
// ============================================
// Enthält:
// - POST /api/email/test (IMAP Verbindungstest)
// - POST /api/email/send (E-Mail senden via SMTP)
// - POST /api/emails/list-folders (IMAP Ordner auflisten)
// ============================================

const express = require('express');
const Imap = require('imap');
const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    io,
    UPLOADS_DIR,
    getEmailDb
  } = deps;

  // IMAP Folder Mapping
  const getImapFolderVariants = (localFolder) => {
    const variants = {
      'inbox': ['INBOX'],
      'sent': ['Sent', 'INBOX.Sent', 'Sent Messages', 'Sent Items', 'Gesendet'],
      'drafts': ['Drafts', 'INBOX.Drafts', 'Draft', 'Entwürfe'],
      'trash': ['Trash', 'INBOX.Trash', 'Deleted', 'Deleted Items', 'Papierkorb'],
      'spam': ['Junk', 'INBOX.Junk', 'Spam', 'INBOX.Spam', 'Junk E-Mail'],
      'archive': ['Archive', 'INBOX.Archive', 'Archiv']
    };
    return variants[localFolder] || [localFolder];
  };


  // ════════════════════════════════════════════
  // POST /api/email/test
  // IMAP Verbindungstest
  // ════════════════════════════════════════════
  router.post('/api/email/test', authenticateToken, async (req, res) => {
    const config = req.body;
    console.log('📧 E-Mail Verbindungstest:', config.incomingHost, config.incomingUser);
    
    if (!config.incomingHost || !config.incomingUser || !config.incomingPass) {
      return res.status(400).json({ success: false, error: 'IMAP-Konfiguration unvollständig' });
    }
    
    try {
      const imap = new Imap({
        user: config.incomingUser,
        password: config.incomingPass,
        host: config.incomingHost,
        port: parseInt(config.incomingPort) || 993,
        tls: config.incomingSecure !== false,
        tlsOptions: { rejectUnauthorized: false },
        connTimeout: 10000,
        authTimeout: 10000
      });
      
      await new Promise((resolve, reject) => {
        imap.once('ready', () => {
          imap.openBox('INBOX', true, (err, box) => {
            if (err) {
              imap.end();
              reject(err);
            } else {
              console.log('✅ IMAP Verbindung erfolgreich, Nachrichten:', box.messages.total);
              res.json({ success: true, messageCount: box.messages.total });
              imap.end();
              resolve();
            }
          });
        });
        
        imap.once('error', (err) => {
          console.error('❌ IMAP Fehler:', err.message);
          reject(err);
        });
        
        imap.once('end', () => {
          console.log('📧 IMAP Verbindung beendet');
        });
        
        imap.connect();
      });
    } catch (error) {
      console.error('❌ E-Mail Test Fehler:', error.message);
      res.status(500).json({ success: false, error: error.message || 'Verbindung fehlgeschlagen' });
    }
  });


  // ════════════════════════════════════════════
  // POST /api/email/send
  // E-Mail senden via SMTP
  // ════════════════════════════════════════════
  router.post('/api/email/send', authenticateToken, async (req, res) => {
    const { config, to, subject, text, html, attachments } = req.body; const prefix = req.prefix;
    console.log('📧 E-Mail senden an:', to, `(${prefix})`);
    console.log('📧 SMTP Config:', { host: config?.outgoingHost, port: config?.outgoingPort, user: config?.outgoingUser, from: config?.senderName });
    
    if (!config?.outgoingHost || !config?.outgoingUser || !config?.outgoingPass) {
      return res.status(400).json({ success: false, error: 'SMTP-Konfiguration unvollständig' });
    }
    
    try {
      const transporter = nodemailer.createTransport({
        host: config.outgoingHost,
        port: parseInt(config.outgoingPort) || 587,
        secure: config.outgoingPort === '465',
        auth: {
          user: config.outgoingUser,
          pass: config.outgoingPass
        },
        tls: { rejectUnauthorized: false }
      });
      
      // E-Mail-Adresse als Absender verwenden (nicht den SMTP-Benutzernamen)
      const fromAddress = config.emailAddress || config.email || config.outgoingUser;
      const fromName = config.senderName || config.accountName || fromAddress;
      
      // Process attachments
      const mailAttachments = [];
      if (attachments && Array.isArray(attachments)) {
        for (const att of attachments) {
          if (att.path && UPLOADS_DIR) {
            const filePath = path.join(UPLOADS_DIR, att.path.replace(/^\/uploads\//, ''));
            if (fs.existsSync(filePath)) {
              mailAttachments.push({
                filename: att.filename || path.basename(filePath),
                path: filePath
              });
            }
          } else if (att.content) {
            mailAttachments.push({
              filename: att.filename,
              content: Buffer.from(att.content, 'base64')
            });
          }
        }
      }
      
      const mailOptions = {
        from: `"${fromName}" <${fromAddress}>`,
        to,
        subject,
        text,
        html,
        attachments: mailAttachments
      };
      
      const info = await transporter.sendMail(mailOptions);
      console.log('✅ E-Mail gesendet:', info.messageId);
      
      // In DB speichern wenn getEmailDb verfügbar
      if (getEmailDb) {
        try {
          const emailDb = getEmailDb(prefix);
          emailDb.create({
            messageId: info.messageId,
            from: fromAddress,
            to,
            subject,
            text,
            html,
            folder: 'sent',
            date: new Date().toISOString(),
            read: true
          });
        } catch (e) {
          console.error('Email DB save error:', e.message);
        }
      }
      
      res.json({ success: true, messageId: info.messageId });
      
    } catch (error) {
      console.error('❌ E-Mail Senden Fehler:', error.message);
      res.status(500).json({ success: false, error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // POST /api/emails/list-folders
  // IMAP Ordner auflisten
  // ════════════════════════════════════════════
  router.post('/api/emails/list-folders', authenticateToken, async (req, res) => {
    const prefix = req.prefix;
    const settingsDb = getTenantDb('settings', prefix);
    const settings = settingsDb.get() || {};
    const config = settings.emailConfig;
    
    if (!config?.incomingHost || !config?.incomingUser || !config?.incomingPass) {
      return res.status(400).json({ success: false, error: 'IMAP-Konfiguration unvollständig' });
    }
    
    try {
      const imap = new Imap({
        user: config.incomingUser,
        password: config.incomingPass,
        host: config.incomingHost,
        port: parseInt(config.incomingPort) || 993,
        tls: config.incomingSecure !== false,
        tlsOptions: { rejectUnauthorized: false },
        connTimeout: 10000
      });
      
      const folders = await new Promise((resolve, reject) => {
        imap.once('ready', () => {
          imap.getBoxes((err, boxes) => {
            imap.end();
            if (err) reject(err);
            else {
              // Flatten folder structure
              const flattenBoxes = (boxes, prefix = '') => {
                let result = [];
                for (const [name, box] of Object.entries(boxes)) {
                  const fullName = prefix ? `${prefix}${box.delimiter || '/'}${name}` : name;
                  result.push(fullName);
                  if (box.children) {
                    result = result.concat(flattenBoxes(box.children, fullName));
                  }
                }
                return result;
              };
              resolve(flattenBoxes(boxes));
            }
          });
        });
        
        imap.once('error', (err) => {
          reject(err);
        });
        
        imap.connect();
      });
      
      console.log('📁 Verfügbare IMAP-Ordner:', folders);
      res.json({ success: true, folders });
      
    } catch (error) {
      console.error('❌ Ordner-Liste Fehler:', error.message);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  console.log('  ✓ Email IMAP Routes (3 Endpunkte)');
  return router;
};
