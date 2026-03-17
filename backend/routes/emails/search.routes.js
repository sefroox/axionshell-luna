// ============================================
// EMAILS SEARCH ROUTES
// Extrahiert aus server.js Zeile 2470-2660
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { authenticateToken, getEmailDb } = deps;

  // GET /api/emails/search - Erweiterte Suche
  router.get('/api/emails/search', authenticateToken, (req, res) => {
    try {
      const { 
        q, from, to, subject, body, 
        folder, isRead, isStarred, flag,
        dateFrom, dateTo, accountId,
        limit = 50, offset = 0,
        sortBy = 'date', sortOrder = 'desc'
      } = req.query;
      const prefix = req.prefix;
      
      const emailDb = getEmailDb(prefix);
      let emails = emailDb.getAll();
      
      // Account Filter
      if (accountId && accountId !== 'all') {
        emails = emails.filter(e => 
          e.accountId === accountId || 
          e.accountEmail === accountId
        );
      }
      
      // Folder Filter
      if (folder) {
        emails = emails.filter(e => (e.folder || 'inbox') === folder);
      }
      
      // Volltext-Suche (q)
      if (q) {
        const searchTerms = q.toLowerCase().split(/\s+/);
        emails = emails.filter(e => {
          const searchableText = [
            e.subject || '',
            e.body || '',
            e.sender || '',
            e.senderEmail || '',
            e.to || '',
            e.recipient || ''
          ].join(' ').toLowerCase();
          
          return searchTerms.every(term => searchableText.includes(term));
        });
      }
      
      // Absender Filter
      if (from) {
        const fromLower = from.toLowerCase();
        emails = emails.filter(e => 
          (e.sender || '').toLowerCase().includes(fromLower) ||
          (e.senderEmail || '').toLowerCase().includes(fromLower)
        );
      }
      
      // Empfänger Filter
      if (to) {
        const toLower = to.toLowerCase();
        emails = emails.filter(e => 
          (e.to || '').toLowerCase().includes(toLower) ||
          (e.recipient || '').toLowerCase().includes(toLower)
        );
      }
      
      // Betreff Filter
      if (subject) {
        const subjectLower = subject.toLowerCase();
        emails = emails.filter(e => 
          (e.subject || '').toLowerCase().includes(subjectLower)
        );
      }
      
      // Body Filter
      if (body) {
        const bodyLower = body.toLowerCase();
        emails = emails.filter(e => 
          (e.body || '').toLowerCase().includes(bodyLower)
        );
      }
      
      // Read Status Filter
      if (isRead !== undefined) {
        const readBool = isRead === 'true' || isRead === true;
        emails = emails.filter(e => e.isRead === readBool);
      }
      
      // Starred Filter
      if (isStarred !== undefined) {
        const starredBool = isStarred === 'true' || isStarred === true;
        emails = emails.filter(e => e.isStarred === starredBool);
      }
      
      // Flag Filter
      if (flag) {
        if (flag === 'none') {
          emails = emails.filter(e => !e.flag || e.flag === 'none');
        } else {
          emails = emails.filter(e => e.flag === flag);
        }
      }
      
      // Date Range Filter
      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        emails = emails.filter(e => new Date(e.date) >= fromDate);
      }
      if (dateTo) {
        const toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
        emails = emails.filter(e => new Date(e.date) <= toDate);
      }
      
      // Sortierung
      emails.sort((a, b) => {
        let aVal, bVal;
        switch (sortBy) {
          case 'date':
            aVal = new Date(a.date).getTime();
            bVal = new Date(b.date).getTime();
            break;
          case 'subject':
            aVal = (a.subject || '').toLowerCase();
            bVal = (b.subject || '').toLowerCase();
            break;
          case 'sender':
            aVal = (a.sender || a.senderEmail || '').toLowerCase();
            bVal = (b.sender || b.senderEmail || '').toLowerCase();
            break;
          default:
            aVal = new Date(a.date).getTime();
            bVal = new Date(b.date).getTime();
        }
        
        if (sortOrder === 'asc') {
          return aVal > bVal ? 1 : -1;
        } else {
          return aVal < bVal ? 1 : -1;
        }
      });
      
      const totalFiltered = emails.length;
      
      // Pagination
      const limitNum = Math.min(parseInt(limit) || 50, 200);
      const offsetNum = parseInt(offset) || 0;
      const paginatedEmails = emails.slice(offsetNum, offsetNum + limitNum);
      
      res.json({
        success: true,
        query: { q, from, to, subject, body, folder, isRead, isStarred, flag, dateFrom, dateTo, accountId },
        pagination: {
          total: totalFiltered,
          limit: limitNum,
          offset: offsetNum,
          hasMore: offsetNum + limitNum < totalFiltered
        },
        results: paginatedEmails.map(e => ({
          id: e.id,
          subject: e.subject,
          sender: e.sender,
          senderEmail: e.senderEmail,
          to: e.to || e.recipient,
          date: e.date,
          folder: e.folder || 'inbox',
          isRead: e.isRead || false,
          isStarred: e.isStarred || false,
          flag: e.flag || 'none',
          preview: (e.body || '').substring(0, 150).replace(/\n/g, ' '),
          hasAttachments: (e.attachments?.length || 0) > 0,
          accountId: e.accountId,
          aiCategory: e.aiCategory,
          aiPriority: e.aiPriority,
          aiSummary: e.aiSummary
        }))
      });
      
    } catch (error) {
      console.error('Email Search Error:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  return router;
};
