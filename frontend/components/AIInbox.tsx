import React, { useState, useEffect, useRef } from 'react';
import { 
  Inbox, Check, Wand2, Loader2, Mail, Trash2, Reply, FileText, AlertTriangle, 
  Paperclip, Plus, Send, RefreshCw, Server, Archive, AlertCircle, Flag, Image,
  Star, StarOff, Bold, Italic, Underline, List, Filter, MailOpen, Eye, EyeOff,
  MessageSquare, X, Forward, ChevronLeft, ChevronRight, Menu, Search,
  Info, CheckCircle, ShieldCheck, PenTool, Settings, Edit2, Copy, Calendar
} from 'lucide-react';
import { Invoice, InvoiceStatus, CompanySettings, Email, AuditLogEntry } from '../types';
import { getApiUrl, authFetch } from '../services/apiService';

interface AIInboxProps {
  onInvoiceCreated: (invoice: Invoice) => void;
  companySettings?: CompanySettings;
  onNavigate?: (page: string) => void;
  onUpdateCompanySettings?: (settings: CompanySettings) => void;
  addAuditLog?: (action: AuditLogEntry['action'], entityType: AuditLogEntry['entityType'], entityId?: string, entityName?: string, changes?: AuditLogEntry['changes']) => void;
  dbPrefix?: string;
}

interface EmailFolder {
  id: string;
  name: string;
  icon: React.ReactNode;
  count?: number;
  unread?: number;
}

interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const AIInbox: React.FC<AIInboxProps> = ({ onInvoiceCreated, companySettings, onNavigate, onUpdateCompanySettings, addAuditLog, dbPrefix = 'nexgen_' }) => {
  // Helper für E-Mail API URLs mit Prefix
  const appendPrefix = (url: string) => {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}prefix=${encodeURIComponent(dbPrefix)}`;
  };
  
  // Folder & Email State
  const [currentFolder, setCurrentFolder] = useState<string>('inbox');
  const [flagFilter, setFlagFilter] = useState<'all' | 'yellow' | 'red'>('all'); // Filter für Flaggen
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read' | 'starred'>('all'); // Filter für gelesen/ungelesen/markiert
  const [emails, setEmails] = useState<Email[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);
  const [emailStats, setEmailStats] = useState<any>({ inbox: 0, unread: 0, sent: 0, archive: 0, spam: 0, trash: 0, drafts: 0 });
  
  // Search States
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Email[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState({
    from: '',
    to: '',
    subject: '',
    dateFrom: '',
    dateTo: '',
    hasAttachments: false
  });
  
  // Filter zurücksetzen bei Ordnerwechsel
  useEffect(() => {
    setReadFilter('all');
    setFlagFilter('all');
    // Suche zurücksetzen bei Ordnerwechsel
    setSearchQuery('');
    setSearchResults(null);
  }, [currentFolder]);
  
  // Account State (für mehrere E-Mail-Konten)
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [showAccountDropdown, setShowAccountDropdown] = useState(false);
  
  // UI States
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  
  // Loading States
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // AI States
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [aiChatMessages, setAiChatMessages] = useState<AIChatMessage[]>([]);
  const [aiChatInput, setAiChatInput] = useState('');
  const [isAiTyping, setIsAiTyping] = useState(false);
  
  // Compose States
  const [showCompose, setShowCompose] = useState(false);
  const [composeMode, setComposeMode] = useState<'new' | 'reply' | 'forward'>('new');
  const [composeData, setComposeData] = useState({ to: '', subject: '', body: '', html: '' });
  const [isSending, setIsSending] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  const [sendFromAccountId, setSendFromAccountId] = useState<string>(''); // Welches Konto zum Senden
  
  // Editor State
  const editorRef = useRef<HTMLDivElement>(null);
  const savedSelectionRef = useRef<Range | null>(null);
  
  // Cursor-Position im Editor speichern
  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedSelectionRef.current = sel.getRangeAt(0).cloneRange();
    }
  };
  
  // Signatur an Cursor-Position einfügen
  const insertSignatureAtCursor = (sigId: string) => {
    if (!sigId || !editorRef.current) return;
    
    const sig = signatures.find(s => s.id === sigId);
    const sigContent = sig?.content || (sigId === 'legacy' ? legacySignature : '');
    if (!sigContent) return;
    
    // HTML für Signatur bauen
    let sigHtml = '';
    if (sig?.logoUrl) {
      sigHtml += `<img src="${sig.logoUrl}" alt="Logo" width="${sig.logoWidth || 150}" style="display:block;margin:10px 0;" />`;
    }
    sigHtml += sigContent.replace(/\n/g, '<br>');
    sigHtml = '<br><br>' + sigHtml;
    
    // Editor fokussieren
    editorRef.current.focus();
    
    // Gespeicherte Selection wiederherstellen
    const sel = window.getSelection();
    if (savedSelectionRef.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedSelectionRef.current);
    }
    
    // HTML an Cursor-Position einfügen
    document.execCommand('insertHTML', false, sigHtml);
    
    // Dropdown zurücksetzen
    setSelectedSignatureId('');
  };
  
  // Info Panel State
  const [showInfoPanel, setShowInfoPanel] = useState(true);
  
  // Signatur States
  const [selectedSignatureId, setSelectedSignatureId] = useState<string>('');
  const [showSignatureManager, setShowSignatureManager] = useState(false);
  const [editingSignature, setEditingSignature] = useState<{id: string; name: string; content: string; logoUrl?: string; logoWidth?: number} | null>(null);
  
  // E-Mail-Konten (neu: mehrere Konten)
  const emailAccounts = companySettings?.emailAccounts || [];
  const hasMultipleAccounts = emailAccounts.length > 1;
  
  // Helper: Aktive E-Mail-Konfiguration ermitteln (emailAccounts haben Priorität!)
  const getActiveEmailConfig = () => {
    // Priorität 1: Neue emailAccounts
    if (emailAccounts.length > 0) {
      // Wenn ein spezifisches Konto ausgewählt ist, dieses verwenden
      if (selectedAccountId && selectedAccountId !== 'all') {
        const account = emailAccounts.find(a => a.id === selectedAccountId);
        if (account) return account;
      }
      // Sonst Standard-Konto oder erstes Konto
      const defaultAccount = emailAccounts.find(a => a.isDefault) || emailAccounts[0];
      return defaultAccount;
    }
    // Priorität 2: Legacy emailConfig
    if (companySettings?.emailConfig?.incomingHost) {
      return companySettings.emailConfig;
    }
    return null;
  };
  
  const activeEmailConfig = getActiveEmailConfig();
  
  // Connection Info (Legacy + neue Konten)
  const connectedEmail = emailAccounts.length > 0 
    ? (selectedAccountId === 'all' 
        ? `${emailAccounts.length} Konten` 
        : emailAccounts.find(a => a.id === selectedAccountId)?.email || 'Nicht verbunden')
    : companySettings?.emailConfig?.incomingUser || 'Nicht verbunden';
  const isConnected = !!activeEmailConfig;
  const canSend = emailAccounts.some(a => a.outgoingHost) || !!companySettings?.emailConfig?.outgoingHost;
  
  // Gefilterte E-Mails basierend auf ausgewähltem Konto
  // Filter nach accountId ODER accountEmail (für Kompatibilität)
  const filteredEmailsByAccount = React.useMemo(() => {
    if (selectedAccountId === 'all') {
      return emails;
    }
    
    // Finde das ausgewählte Konto
    const selectedAccount = emailAccounts.find(a => a.id === selectedAccountId);
    if (!selectedAccount) {
      // Fallback: Legacy-Modus, zeige alle E-Mails
      return emails;
    }
    
    // Filter nach accountId oder accountEmail
    // E-Mails ohne accountId werden bei "Alle Postfächer" gezeigt, aber nicht bei einem spezifischen Konto
    return emails.filter(e => {
      // Wenn E-Mail keine accountId hat, ignorieren (wird nur bei "Alle" gezeigt)
      if (!e.accountId && !e.accountEmail) {
        return false;
      }
      
      return (
        e.accountId === selectedAccountId || 
        e.accountId === selectedAccount.id ||
        e.accountId === selectedAccount.email ||
        e.accountEmail === selectedAccount.email ||
        e.accountEmail === selectedAccount.incomingUser
      );
    });
  }, [emails, selectedAccountId, emailAccounts]);
  
  // Finale gefilterte E-Mails (Account + Flag-Filter + Suche)
  const filteredEmails = React.useMemo(() => {
    // Wenn Suchergebnisse vorliegen, diese verwenden
    if (searchResults !== null) {
      return searchResults as Email[];
    }
    
    let result = filteredEmailsByAccount;
    
    // Flag-Filter nur im Posteingang anwenden
    if (currentFolder === 'inbox' && flagFilter !== 'all') {
      result = result.filter(e => e.flag === flagFilter);
    }
    
    // Read/Unread/Starred Filter anwenden
    if (readFilter === 'unread') {
      result = result.filter(e => !e.isRead);
    } else if (readFilter === 'read') {
      result = result.filter(e => e.isRead);
    } else if (readFilter === 'starred') {
      result = result.filter(e => e.isStarred);
    }
    
    return result;
  }, [filteredEmailsByAccount, currentFolder, flagFilter, readFilter, searchResults]);
  
  // Stats pro Konto berechnen
  interface AccountStats {
    total: number;
    unread: number;
    inbox: number;
    sent: number;
    spam: number;
    trash: number;
    drafts: number;
    flagYellow: number;
    flagRed: number;
  }
  
  const accountStats = React.useMemo(() => {
    const stats: Record<string, AccountStats> = {};
    
    // Stats für jedes Konto berechnen
    for (const account of emailAccounts) {
      const accountEmails = emails.filter(e => 
        e.accountId === account.id ||
        e.accountId === account.email ||
        e.accountEmail === account.email ||
        e.accountEmail === account.incomingUser
      );
      
      const inboxEmails = accountEmails.filter(e => (e.folder || 'inbox') === 'inbox');
      
      stats[account.id] = {
        total: accountEmails.length,
        unread: inboxEmails.filter(e => !e.isRead).length,
        inbox: inboxEmails.length,
        sent: accountEmails.filter(e => e.folder === 'sent').length,
        spam: accountEmails.filter(e => e.folder === 'spam').length,
        trash: accountEmails.filter(e => e.folder === 'trash').length,
        drafts: accountEmails.filter(e => e.folder === 'drafts').length,
        flagYellow: inboxEmails.filter(e => e.flag === 'yellow').length,
        flagRed: inboxEmails.filter(e => e.flag === 'red').length
      };
    }
    
    // Gesamt-Stats (alle Konten)
    const allInboxEmails = emails.filter(e => (e.folder || 'inbox') === 'inbox');
    stats['all'] = {
      total: emails.length,
      unread: allInboxEmails.filter(e => !e.isRead).length,
      inbox: allInboxEmails.length,
      sent: emails.filter(e => e.folder === 'sent').length,
      spam: emails.filter(e => e.folder === 'spam').length,
      trash: emails.filter(e => e.folder === 'trash').length,
      drafts: emails.filter(e => e.folder === 'drafts').length,
      flagYellow: allInboxEmails.filter(e => e.flag === 'yellow').length,
      flagRed: allInboxEmails.filter(e => e.flag === 'red').length
    };
    
    return stats;
  }, [emails, emailAccounts]);
  
  // Flag-Counts für aktives Konto
  const currentStats = accountStats[selectedAccountId] || accountStats['all'] || { flagYellow: 0, flagRed: 0 };
  
  // Signaturen (mit Fallback auf alte einzelne Signatur)
  const activeAccount = emailAccounts.find(a => a.id === selectedAccountId);
  const signatures = activeAccount?.signatures || companySettings?.emailConfig?.signatures || [];
  const legacySignature = companySettings?.emailConfig?.signature || '';
  const defaultSignatureId = activeAccount?.defaultSignatureId || companySettings?.emailConfig?.defaultSignatureId || '';
  
  // Aktuelle Signatur ermitteln (Text-Version)
  const getSignatureContent = (sigId?: string): string => {
    const id = sigId || selectedSignatureId || defaultSignatureId;
    if (id && signatures.length > 0) {
      const sig = signatures.find(s => s.id === id);
      if (sig) return sig.content;
    }
    // Fallback auf Legacy-Signatur
    return legacySignature;
  };
  
  // Signatur als HTML mit Logo
  const getSignatureHtml = (sigId?: string): string => {
    const id = sigId || selectedSignatureId || defaultSignatureId;
    if (id && signatures.length > 0) {
      const sig = signatures.find(s => s.id === id);
      if (sig) {
        let html = '';
        if (sig.logoUrl) {
          html += `<img src="${sig.logoUrl}" alt="Logo" width="${sig.logoWidth || 150}" style="display:block;margin-bottom:10px;" />\n`;
        }
        html += sig.content.replace(/\n/g, '<br>');
        return html;
      }
    }
    return legacySignature.replace(/\n/g, '<br>');
  };
  
  // Signatur-Objekt holen (für Logo-Zugriff)
  const getSignatureObject = (sigId?: string) => {
    const id = sigId || selectedSignatureId || defaultSignatureId;
    if (id && signatures.length > 0) {
      return signatures.find(s => s.id === id);
    }
    return null;
  };

  // Folders
  const folders: EmailFolder[] = [
    { id: 'inbox', name: 'Posteingang', icon: <Inbox className="w-4 h-4" />, count: emailStats?.inbox || 0, unread: emailStats?.unread || 0 },
    { id: 'sent', name: 'Gesendet', icon: <Send className="w-4 h-4" />, count: emailStats?.sent || 0 },
    { id: 'drafts', name: 'Entwürfe', icon: <FileText className="w-4 h-4" />, count: emailStats?.drafts || 0 },
    { id: 'archive', name: 'Archiv', icon: <Archive className="w-4 h-4" />, count: emailStats?.archive || 0 },
    { id: 'spam', name: 'Spam', icon: <AlertTriangle className="w-4 h-4" />, count: emailStats?.spam || 0 },
    { id: 'trash', name: 'Papierkorb', icon: <Trash2 className="w-4 h-4" />, count: emailStats?.trash || 0 },
  ];

  // ============================================
  // BACKEND AI FUNCTIONS
  // ============================================
  
  // Analyze email via backend
  const analyzeEmailBackend = async (subject: string, body: string, sender: string) => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/ai/analyze-email`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, body, sender })
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Analyse fehlgeschlagen');
      }
      
      return await response.json();
    } catch (e: any) {
      console.error('Email analysis error:', e);
      return {
        category: 'general',
        summary: 'Analyse nicht verfügbar',
        suggestedReply: 'Vielen Dank für Ihre Nachricht.',
        invoiceData: null
      };
    }
  };
  
  // Generate AI response via backend
  const generateAIResponseBackend = async (emailContext: any, userMessage: string, chatHistory: AIChatMessage[]) => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/ai/email-chat`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailContext, userMessage, chatHistory })
      });
      
      if (!response.ok) {
        throw new Error('Chat-Anfrage fehlgeschlagen');
      }
      
      const data = await response.json();
      return data.response;
    } catch (e: any) {
      console.error('AI chat error:', e);
      throw e;
    }
  };

  // Load emails from database on mount and folder change
  useEffect(() => {
    loadEmails();
    loadStats();
  }, [currentFolder]);

  // Run migration once on mount
  useEffect(() => {
    migrateEmails();
  }, []);
  
  // Migrate emails without accountId to default account
  useEffect(() => {
    const migrateAccountIds = async () => {
      // Finde Standard-Konto
      const defaultAccount = emailAccounts.find(a => a.isDefault) || emailAccounts[0];
      if (!defaultAccount) return;
      
      try {
        const response = await authFetch(appendPrefix(`${getApiUrl()}/emails/migrate-accounts`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            defaultAccountId: defaultAccount.id,
            defaultAccountEmail: defaultAccount.email || defaultAccount.incomingUser
          })
        });
        
        if (response.ok) {
          const data = await response.json();
          if (data.migrated > 0) {
            console.log(`📧 ${data.migrated} E-Mails zum Standard-Konto migriert`);
            loadEmails(); // Reload nach Migration
          }
        }
      } catch (e) {
        console.error('Account migration error:', e);
      }
    };
    
    if (emailAccounts.length > 0) {
      migrateAccountIds();
    }
  }, [emailAccounts.length]);

  // Auto-sync on first mount and when email config becomes available
  useEffect(() => {
    // Skip if no email config
    if (!activeEmailConfig?.incomingHost) {
      console.log('📧 Keine E-Mail-Konfiguration - Sync übersprungen');
      return;
    }
    
    // Auto-sync immediately when config is available
    console.log('🔄 Auto-sync on mount/config change...');
    handleSyncSilent();
    
    // Set up interval for auto-refresh every 30 seconds
    const intervalId = setInterval(() => {
      if (!isSyncing && activeEmailConfig?.incomingHost) {
        console.log('🔄 Auto-sync interval (30s)...');
        handleSyncSilent();
      }
    }, 30000);
    
    // Cleanup on unmount
    return () => clearInterval(intervalId);
  }, [activeEmailConfig?.incomingHost, selectedAccountId]);

  // Silent sync (no loading spinner, no notifications) - for background updates
  const handleSyncSilent = async () => {
    if (!activeEmailConfig?.incomingHost || isSyncing) {
      console.log('📧 Silent sync übersprungen:', !activeEmailConfig?.incomingHost ? 'Keine Config' : 'Bereits am Syncen');
      return;
    }
    
    try {
      console.log('📧 Silent sync startet...');
      const response = await authFetch(appendPrefix(`${getApiUrl()}/emails/sync?limit=50`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(activeEmailConfig)
      });
      
      const data = await response.json();
      console.log('📧 Silent sync Ergebnis:', data.success, data.newCount, 'neue E-Mails');
      
      if (data.success && data.newCount > 0) {
        console.log(`📬 ${data.newCount} neue E-Mail(s) im Hintergrund geladen`);
        
        // Reload emails list (won't affect compose panel)
        await loadEmailsSilent();
        await loadStats();
        
        // Show subtle notification only if not composing
        if (!showCompose) {
          showNotification('success', `${data.newCount} neue E-Mail(s)`);
        }
        
        // Auto-analyze new emails (backend handles AI availability)
        if (data.emails && data.emails.length > 0) {
          console.log('🤖 Starte Auto-Analyse für', data.emails.length, 'E-Mails');
          autoAnalyzeEmails(data.emails);
        }
      }
    } catch (error) {
      console.error('Silent sync error:', error);
    }
  };

  // Silent email load (no loading spinner)
  const loadEmailsSilent = async () => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/emails?folder=${currentFolder}`));
      if (response.ok) {
        const data = await response.json();
        const emailList = Array.isArray(data) ? data : [];
        // Filter to ensure correct folder
        const filteredList = emailList.filter((e: any) => (e.folder || 'inbox') === currentFolder);
        setEmails(filteredList);
      }
    } catch (error) {
      console.error('Silent load error:', error);
    }
  };

  // Load emails from backend
  const loadEmails = async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const apiUrl = appendPrefix(`${getApiUrl()}/emails?folder=${currentFolder}`);
      console.log(`📧 API call: ${apiUrl}`);
      const response = await authFetch(apiUrl);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      const data = await response.json();
      const emailList = Array.isArray(data) ? data : [];
      
      console.log(`📧 Received ${emailList.length} emails for folder="${currentFolder}"`);
      
      // Double-check: filter locally to ensure correct folder
      const filteredList = emailList.filter((e: any) => {
        const emailFolder = e.folder || 'inbox';
        return emailFolder === currentFolder;
      });
      
      if (filteredList.length !== emailList.length) {
        console.warn(`⚠️ Folder mismatch! Backend returned ${emailList.length} but only ${filteredList.length} match folder "${currentFolder}"`);
      }
      
      setEmails(filteredList);
      
    } catch (error: any) {
      console.error('Email load error:', error);
      setFetchError('Fehler beim Laden der E-Mails');
      setEmails([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Migrate emails on first load (fix folder attribute)
  const migrateEmails = async () => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/emails/migrate`), { method: 'POST' });
      if (response.ok) {
        const result = await response.json();
        if (result.migrated > 0) {
          console.log(`📧 Migration: ${result.migrated} E-Mails aktualisiert`);
        }
      }
    } catch (e) {
      console.error('Migration error:', e);
    }
  };

  // Load email statistics
  const loadStats = async () => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/emails/stats`));
      if (response.ok) {
        const data = await response.json();
        console.log('📊 Stats:', data);
        // Ensure we have valid data with defaults
        setEmailStats(data || { inbox: 0, unread: 0, sent: 0, archive: 0, spam: 0, trash: 0, drafts: 0 });
      }
    } catch (error) {
      console.error('Stats load error:', error);
      // Set defaults on error
      setEmailStats({ inbox: 0, unread: 0, sent: 0, archive: 0, spam: 0, trash: 0, drafts: 0 });
    }
  };

  // Sync new emails from IMAP
  const handleSync = async () => {
    if (!activeEmailConfig?.incomingHost) {
      setFetchError('E-Mail nicht konfiguriert. Bitte in Einstellungen konfigurieren.');
      return;
    }
    
    setIsSyncing(true);
    setFetchError(null);
    
    try {
      console.log('🔄 Starting email sync...');
      const response = await authFetch(appendPrefix(`${getApiUrl()}/emails/sync?limit=50`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(activeEmailConfig)
      });
      
      const data = await response.json();
      console.log('🔄 Sync response:', data);
      
      if (data.success) {
        showNotification('success', `${data.newCount} neue E-Mail(s) synchronisiert`);
        
        // If we synced new emails and we're in inbox, add them directly to state
        if (data.newCount > 0 && currentFolder === 'inbox' && data.emails) {
          console.log('📧 Adding new emails directly to state');
          setEmails(prev => {
            const newList = [...data.emails, ...prev];
            // Remove duplicates by id
            const unique = newList.filter((email, index, self) => 
              index === self.findIndex(e => e.id === email.id)
            );
            return unique.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          });
        }
        
        // Also reload to make sure we're in sync
        await loadEmails();
        await loadStats();
        
        // Auto-analyze new emails (backend handles AI availability)
        if (data.newCount > 0 && data.emails && data.emails.length > 0) {
          console.log('🤖 Starte Auto-Analyse für', data.emails.length, 'E-Mails');
          autoAnalyzeEmails(data.emails);
        }
      } else {
        setFetchError(data.error || 'Sync fehlgeschlagen');
      }
    } catch (error: any) {
      console.error('Sync error:', error);
      setFetchError(error.message || 'Verbindungsfehler');
    } finally {
      setIsSyncing(false);
    }
  };

  // ============================================
  // EMAIL SEARCH
  // ============================================
  
  // Suche über API ausführen
  const performSearch = async (query?: string, filters?: typeof advancedFilters) => {
    const searchTerm = query !== undefined ? query : searchQuery;
    const searchFilters = filters || advancedFilters;
    
    // Wenn keine Suchbegriffe, Suche zurücksetzen
    if (!searchTerm && !searchFilters.from && !searchFilters.to && !searchFilters.subject && !searchFilters.dateFrom && !searchFilters.dateTo) {
      setSearchResults(null);
      return;
    }
    
    console.log('🔍 Starte Suche:', { searchTerm, searchFilters, currentFolder });
    setIsSearching(true);
    
    try {
      // Query-Parameter bauen
      const params = new URLSearchParams();
      if (searchTerm) params.append('q', searchTerm);
      if (searchFilters.from) params.append('from', searchFilters.from);
      if (searchFilters.to) params.append('to', searchFilters.to);
      if (searchFilters.subject) params.append('subject', searchFilters.subject);
      if (searchFilters.dateFrom) params.append('dateFrom', searchFilters.dateFrom);
      if (searchFilters.dateTo) params.append('dateTo', searchFilters.dateTo);
      // Suche in ALLEN Ordnern, nicht nur im aktuellen
      // if (currentFolder && currentFolder !== 'inbox') params.append('folder', currentFolder);
      if (selectedAccountId && selectedAccountId !== 'all') params.append('accountId', selectedAccountId);
      params.append('limit', '100');
      
      console.log('🔍 API-Aufruf:', appendPrefix(`${getApiUrl()}/emails/search?${params.toString()}`));
      
      const response = await authFetch(appendPrefix(`${getApiUrl()}/emails/search?${params.toString()}`));
      
      console.log('🔍 Response status:', response.status, response.statusText);
      
      // Prüfe ob Response ok ist
      if (!response.ok) {
        console.error('Search API error:', response.status, response.statusText);
        setSearchResults([]);
        return;
      }
      
      const text = await response.text();
      console.log('🔍 Response text (first 200 chars):', text.substring(0, 200));
      
      if (!text) {
        console.error('Search: Empty response body');
        setSearchResults([]);
        return;
      }
      
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        console.error('Search: JSON parse error:', e);
        setSearchResults([]);
        return;
      }
      
      // Null-Check für data
      if (data && data.success) {
        setSearchResults(data.results || []);
        console.log(`🔍 Suche: "${searchTerm}" → ${data.results?.length || 0} Ergebnisse`);
      } else if (data) {
        console.error('Search failed:', data.error);
        setSearchResults([]);
      } else {
        console.error('Search: Empty response data');
        setSearchResults([]);
      }
    } catch (error) {
      console.error('Search error:', error);
      // Keine Notification bei Suche - kann störend sein
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };
  
  // Debounced Search (verzögerte Suche beim Tippen)
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  const handleSearchInput = (value: string) => {
    setSearchQuery(value);
    
    // Vorherigen Timeout löschen
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    
    // Neuen Timeout setzen (300ms Verzögerung)
    if (value.length >= 2) {
      searchTimeoutRef.current = setTimeout(() => {
        performSearch(value);
      }, 300);
    } else if (value.length === 0) {
      setSearchResults(null);
    }
  };
  
  // Suche zurücksetzen
  const clearSearch = () => {
    setSearchQuery('');
    setSearchResults(null);
    setAdvancedFilters({
      from: '',
      to: '',
      subject: '',
      dateFrom: '',
      dateTo: '',
      hasAttachments: false
    });
    setShowAdvancedSearch(false);
  };

  // Auto-analyze new emails
  const autoAnalyzeEmails = async (newEmails: Email[]) => {
    console.log('🤖 Auto-Analyse startet für', newEmails.length, 'E-Mails');
    
    for (const email of newEmails) {
      try {
        console.log(`🤖 Analysiere: "${email.subject?.substring(0, 30)}..."`);
        const analysis = await analyzeEmailBackend(email.subject, email.body, email.sender);
        console.log(`🤖 Analyse-Ergebnis: Kategorie=${analysis.category}, Priorität=${analysis.priority}`);
        
        let newStatus: string = email.status || 'new';
        let newFolder: string = email.folder || 'inbox';
        
        // Spam automatisch in Spam-Ordner verschieben
        if (analysis.category === 'spam' || analysis.category === 'werbung' || analysis.category === 'scam' || analysis.category === 'newsletter') {
          newStatus = 'spam';
          newFolder = 'spam';
          console.log(`🚫 E-Mail als Spam erkannt, verschiebe nach Spam-Ordner`);
        }
        // Rechnungen werden nur erkannt, NICHT automatisch erstellt
        // Der Benutzer kann manuell "In ER übernehmen" klicken
        
        // Update email with analysis
        await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            aiAnalysis: analysis, 
            status: newStatus,
            folder: newFolder
          })
        });
        
        // Update in state
        setEmails(prev => prev.map(e => 
          e.id === email.id ? { ...e, aiAnalysis: analysis, status: newStatus as any, folder: newFolder } : e
        ));
        
        await new Promise(r => setTimeout(r, 500));
        
      } catch (e) {
        console.error('Auto-analyze error:', e);
      }
    }
    
    console.log('🤖 Auto-Analyse abgeschlossen');
    loadStats();
  };

  // Auto-create invoice draft
  const autoCreateInvoiceDraft = async (email: Email, analysis: any): Promise<boolean> => {
    try {
      const data = analysis.invoiceData;
      if (!data?.amount) return false;
      
      const attachmentWithUrl = email.attachments?.find(att => 
        att.url && (att.contentType?.includes('pdf') || att.contentType?.includes('image'))
      );
      
      const invoiceData: Invoice = {
        id: `ai-inv-${Date.now()}`,
        type: 'incoming',
        number: `ER-MAIL-${Date.now().toString().slice(-6)}`,
        supplier: data.supplier || email.sender,
        customer: '',
        amount: data.amount,
        netAmount: data.netAmount || data.amount / 1.2,
        vatAmount: data.vatAmount || data.amount - (data.amount / 1.2),
        vatRate: 20,
        date: data.date || new Date().toISOString().split('T')[0],
        dueDate: data.dueDate || new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0],
        status: 'Entwurf' as InvoiceStatus,
        description: data.description || `Aus E-Mail: ${email.subject}`,
        createdBy: 'KI-Posteingang',
        fileUrl: attachmentWithUrl?.url
      };
      
      onInvoiceCreated(invoiceData);
      return true;
    } catch (e) {
      console.error('Auto-Invoice error:', e);
      return false;
    }
  };

  // Mark email as read
  const markAsRead = async (email: Email) => {
    if (email.isRead) return;
    
    try {
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead: true })
      });
      
      setEmails(prev => prev.map(e => e.id === email.id ? { ...e, isRead: true } : e));
      setEmailStats(prev => ({ ...prev, unread: Math.max(0, (prev.unread || 1) - 1) }));
    } catch (e) {
      console.error('Mark read error:', e);
    }
  };

  // Select email
  const handleSelectEmail = async (email: Email) => {
    // Wenn E-Mail aus Suchergebnissen kommt, hat sie evtl. keinen vollständigen Body
    // In dem Fall: vollständige E-Mail aus der emails-Liste holen
    let fullEmail = email;
    
    if (!email.body && email.id) {
      // Versuche aus lokaler Liste zu holen
      const localEmail = emails.find(e => e.id === email.id);
      if (localEmail && localEmail.body) {
        fullEmail = localEmail;
      } else {
        // Lade vom Server
        try {
          const response = await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`));
          if (response.ok) {
            const data = await response.json();
            if (data && data.body) {
              fullEmail = data;
            }
          }
        } catch (err) {
          console.error('Fehler beim Laden der vollständigen E-Mail:', err);
        }
      }
    }
    
    setSelectedEmail(fullEmail);
    markAsRead(fullEmail);
    setAiChatOpen(false);
    setAiChatMessages([]);
    
    // Auto-analyze if not already analyzed (backend handles AI availability)
    if (!fullEmail.aiAnalysis) {
      handleAnalyzeEmail(fullEmail);
    }
  };

  // Analyze single email
  const handleAnalyzeEmail = async (email: Email) => {
    setIsAnalyzing(true);
    try {
      const analysis = await analyzeEmailBackend(email.subject, email.body, email.sender);
      
      const updatedEmail = { ...email, aiAnalysis: analysis };
      
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aiAnalysis: analysis })
      });
      
      setEmails(prev => prev.map(e => e.id === email.id ? updatedEmail : e));
      setSelectedEmail(updatedEmail);
      
    } catch (e) {
      console.error('Analysis error:', e);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Move email to folder
  const moveToFolder = async (emailId: string, folder: string) => {
    try {
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${emailId}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder })
      });
      
      setEmails(prev => prev.filter(e => e.id !== emailId));
      setSelectedEmail(null);
      loadStats();
      showNotification('success', `E-Mail verschoben`);
    } catch (e) {
      console.error('Move error:', e);
    }
  };

  // Delete email
  const handleDelete = async (email: Email) => {
    try {
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), { method: 'DELETE' });
      setEmails(prev => prev.filter(e => e.id !== email.id));
      setSelectedEmail(null);
      loadStats();
      showNotification('success', 'E-Mail gelöscht');
    } catch (e) {
      console.error('Delete error:', e);
    }
  };

  // Mark email as done (erledigt)
  const markAsDone = async (email: Email) => {
    try {
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' })
      });
      const updated = { ...email, status: 'done' as any };
      setEmails(prev => prev.map(e => e.id === email.id ? updated : e));
      setSelectedEmail(updated);
      showNotification('success', 'Als erledigt markiert');
    } catch (e) {
      console.error('Mark done error:', e);
    }
  };

  // Create invoice draft from email with full AI analysis
  const createInvoiceFromEmail = async (email: Email) => {
    // Check for attachment
    const attachmentWithUrl = email.attachments?.find(att => 
      att.url && (att.contentType?.includes('pdf') || att.contentType?.includes('image'))
    );
    
    if (!attachmentWithUrl?.url) {
      showNotification('error', 'Kein Rechnungsanhang gefunden');
      return;
    }

    setIsAnalyzing(true);
    showNotification('success', 'Analysiere Rechnung mit KI...');
    
    try {
      // Call backend to analyze the invoice attachment by URL
      const analyzeResponse = await authFetch(appendPrefix(`${getApiUrl()}/analyze/invoice-from-url`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: attachmentWithUrl.url })
      });
      
      if (!analyzeResponse.ok) {
        throw new Error('KI-Analyse fehlgeschlagen');
      }
      
      const result = await analyzeResponse.json();
      const analysis = result.analysis || {};
      console.log('📄 KI-Analyse Ergebnis:', analysis);
      
      // Create full invoice with all analyzed fields
      const invoiceData: Invoice = {
        id: `ai-inv-${Date.now()}`,
        type: 'incoming',
        number: analysis.invoiceNumber || `ER-MAIL-${Date.now().toString().slice(-6)}`,
        supplier: analysis.supplier || email.sender?.split('<')[0]?.trim() || 'Unbekannt',
        supplierAddress: analysis.supplierAddress || '',
        supplierUID: analysis.supplierUID || '',
        customer: companySettings?.name || 'Meine Firma',
        amount: parseFloat(analysis.grossAmount) || parseFloat(analysis.netAmount) || 0,
        netAmount: parseFloat(analysis.netAmount) || 0,
        taxAmount: parseFloat(analysis.taxAmount) || 0,
        taxRate: parseFloat(analysis.taxRate) || 20,
        date: analysis.invoiceDate || new Date().toISOString().split('T')[0],
        dueDate: analysis.dueDate || '',
        description: analysis.description || analysis.items?.map((i: any) => i.description).join(', ') || email.subject,
        category: analysis.category || 'Sonstiges',
        iban: analysis.iban || '',
        bic: analysis.bic || '',
        paymentReference: analysis.paymentReference || '',
        status: InvoiceStatus.DRAFT,
        fileUrl: attachmentWithUrl.url,
        createdBy: 'KI-Posteingang',
        allocations: [],
        sourceEmailId: email.id,
        items: analysis.items || []
      };
      
      // Create invoice via callback
      onInvoiceCreated(invoiceData);
      
      // Update email status
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'invoice_created' })
      });
      
      const updated = { ...email, status: 'invoice_created' as any };
      setEmails(prev => prev.map(e => e.id === email.id ? updated : e));
      setSelectedEmail(updated);
      
      const amountStr = invoiceData.amount ? ` - €${invoiceData.amount.toFixed(2)}` : '';
      showNotification('success', `✅ Eingangsrechnung erstellt! Wechsle zu Eingangsrechnungen...`);
      
      // Navigate to invoices page after short delay
      setTimeout(() => {
        if (onNavigate) {
          onNavigate('invoices');
        }
      }, 1500);
    } catch (e) {
      console.error('Create invoice error:', e);
      showNotification('error', 'Fehler beim Erstellen der Rechnung');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Save email as draft
  const saveAsDraft = async () => {
    if (!composeData.subject) {
      showNotification('error', 'Bitte Betreff eingeben');
      return;
    }
    
    try {
      const htmlContent = editorRef.current?.innerHTML || composeData.body.replace(/\n/g, '<br>');
      
      const draftData = {
        id: `draft_${Date.now()}`,
        folder: 'drafts',
        status: 'draft',
        subject: composeData.subject,
        sender: activeEmailConfig?.outgoingUser || activeEmailConfig?.email || '',
        senderEmail: activeEmailConfig?.outgoingUser || activeEmailConfig?.email || '',
        to: composeData.to,
        body: composeData.body,
        html: htmlContent,
        date: new Date().toISOString(),
        isRead: true,
        isDraft: true
      };
      
      await authFetch(appendPrefix(`${getApiUrl()}/emails`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftData)
      });
      
      setShowCompose(false);
      loadStats();
      showNotification('success', 'Entwurf gespeichert');
    } catch (e) {
      console.error('Save draft error:', e);
      showNotification('error', 'Fehler beim Speichern');
    }
  };

  // Toggle star
  const toggleStar = async (email: Email, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isStarred: !email.isStarred })
      });
      
      setEmails(prev => prev.map(em => em.id === email.id ? { ...em, isStarred: !em.isStarred } : em));
      if (selectedEmail?.id === email.id) {
        setSelectedEmail(prev => prev ? { ...prev, isStarred: !prev.isStarred } : null);
      }
    } catch (e) {
      console.error('Star error:', e);
    }
  };

  // Flag setzen (none -> yellow -> red -> none)
  const toggleFlag = async (email: Email, newFlag?: 'none' | 'yellow' | 'red', e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    
    // Wenn kein newFlag übergeben, rotieren
    let flag: 'none' | 'yellow' | 'red' = newFlag || 'none';
    if (!newFlag) {
      if (!email.flag || email.flag === 'none') flag = 'yellow';
      else if (email.flag === 'yellow') flag = 'red';
      else flag = 'none';
    }
    
    try {
      await authFetch(appendPrefix(`${getApiUrl()}/emails/${email.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flag })
      });
      
      setEmails(prev => prev.map(em => em.id === email.id ? { ...em, flag } : em));
      if (selectedEmail?.id === email.id) {
        setSelectedEmail(prev => prev ? { ...prev, flag } : null);
      }
      
      // Feedback
      if (flag === 'yellow') showNotification('success', 'Als "Zu bearbeiten" markiert');
      else if (flag === 'red') showNotification('success', 'Als "Dringend" markiert');
      else showNotification('success', 'Markierung entfernt');
    } catch (err) {
      console.error('Flag error:', err);
      showNotification('error', 'Fehler beim Setzen der Flagge');
    }
  };

  // AI Chat
  const handleAiChat = async () => {
    if (!aiChatInput.trim() || !selectedEmail) return;
    
    const userMessage = aiChatInput;
    setAiChatMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setAiChatInput('');
    setIsAiTyping(true);
    
    try {
      const emailContext = {
        sender: selectedEmail.sender,
        subject: selectedEmail.subject,
        body: selectedEmail.body?.substring(0, 2000),
        analysis: selectedEmail.aiAnalysis?.summary || ''
      };
      
      const response = await generateAIResponseBackend(emailContext, userMessage, aiChatMessages);
      
      setAiChatMessages(prev => [...prev, { role: 'assistant', content: response }]);
    } catch (e) {
      setAiChatMessages(prev => [...prev, { role: 'assistant', content: 'Entschuldigung, es gab einen Fehler.' }]);
    } finally {
      setIsAiTyping(false);
    }
  };

  // Compose functions
  const openCompose = (mode: 'new' | 'reply' | 'forward' = 'new', email?: Email, customBody?: string) => {
    setComposeMode(mode);
    // Keine automatische Signatur mehr - User wählt sie selbst über Dropdown
    
    if (mode === 'new') {
      setComposeData({ to: '', subject: '', body: customBody || '', html: '' });
    } else if (mode === 'reply' && email) {
      const replySubject = email.subject.startsWith('Re:') ? email.subject : `Re: ${email.subject}`;
      const originalMessage = `\n\n--- Ursprüngliche Nachricht ---\nVon: ${email.sender}\nDatum: ${new Date(email.date).toLocaleString('de-AT')}\nBetreff: ${email.subject}\n\n${email.body}`;
      
      // Wenn customBody übergeben wurde (z.B. KI-Vorschlag), diesen verwenden
      const replyBody = customBody 
        ? `${customBody}${originalMessage}`
        : `${originalMessage}`;
      
      setComposeData({ 
        to: email.senderEmail || email.sender, 
        subject: replySubject, 
        body: replyBody,
        html: ''
      });
    } else if (mode === 'forward' && email) {
      const fwdSubject = email.subject.startsWith('Fwd:') ? email.subject : `Fwd: ${email.subject}`;
      const fwdBody = `${customBody || ''}\n\n--- Weitergeleitete Nachricht ---\nVon: ${email.sender}\nDatum: ${new Date(email.date).toLocaleString('de-AT')}\nBetreff: ${email.subject}\n\n${email.body}`;
      setComposeData({ 
        to: '', 
        subject: fwdSubject, 
        body: fwdBody,
        html: ''
      });
    }
    
    // Standard-Sendekonto setzen (Hauptkonto oder erstes Konto)
    const defaultAccount = emailAccounts.find(a => a.isDefault) || emailAccounts[0];
    setSendFromAccountId(defaultAccount?.id || '');
    
    setShowCompose(true);
  };
  
  // Editor-Inhalt setzen wenn Compose geöffnet wird
  useEffect(() => {
    if (showCompose && editorRef.current) {
      // Kurze Verzögerung damit der Editor gemountet ist
      setTimeout(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = composeData.body.replace(/\n/g, '<br>');
          
          // Cursor an den Anfang setzen (vor die ursprüngliche Nachricht)
          const range = document.createRange();
          const sel = window.getSelection();
          range.setStart(editorRef.current, 0);
          range.collapse(true);
          sel?.removeAllRanges();
          sel?.addRange(range);
          editorRef.current.focus();
          
          // Initiale Selection speichern
          saveSelection();
        }
      }, 50);
    }
  }, [showCompose]);

  // Send email
  const handleSendEmail = async () => {
    if (!composeData.to || !composeData.subject) {
      showNotification('error', 'Bitte Empfänger und Betreff eingeben');
      return;
    }
    
    // Sende-Konto ermitteln
    let sendConfig = activeEmailConfig;
    if (sendFromAccountId && emailAccounts.length > 0) {
      const selectedAccount = emailAccounts.find(a => a.id === sendFromAccountId);
      if (selectedAccount) {
        sendConfig = selectedAccount;
      }
    }
    
    if (!sendConfig?.outgoingHost) {
      showNotification('error', 'Kein Sendekonto konfiguriert');
      return;
    }
    
    setIsSending(true);
    
    try {
      const htmlContent = editorRef.current?.innerHTML || composeData.body.replace(/\n/g, '<br>');
      
      const response = await authFetch(appendPrefix(`${getApiUrl()}/email/send`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: sendConfig,
          to: composeData.to,
          subject: composeData.subject,
          text: composeData.body,
          html: htmlContent,
          prefix: dbPrefix
        })
      });
      
      const data = await response.json();
      
      if (data.success) {
        // Email is automatically saved to 'sent' folder by backend
        
        // Audit-Log für E-Mail-Versand
        if (addAuditLog) {
          const actionType = composeMode === 'reply' ? 'update' : 'create';
          const actionDesc = composeMode === 'reply' 
            ? `E-Mail beantwortet an ${composeData.to}`
            : composeMode === 'forward'
            ? `E-Mail weitergeleitet an ${composeData.to}`
            : `E-Mail gesendet an ${composeData.to}`;
          addAuditLog(actionType, 'email', data.emailId || `email_${Date.now()}`, actionDesc, {
            subject: composeData.subject,
            to: composeData.to,
            mode: composeMode,
            from: sendConfig?.email || sendConfig?.outgoingUser
          });
        }
        
        if (composeMode === 'reply' && selectedEmail) {
          await authFetch(appendPrefix(`${getApiUrl()}/emails/${selectedEmail.id}`), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'processed' })
          });
          setEmails(prev => prev.map(e => e.id === selectedEmail.id ? { ...e, status: 'processed' } : e));
        }
        
        setShowCompose(false);
        loadStats();
        showNotification('success', 'E-Mail gesendet!');
      } else {
        showNotification('error', data.error || 'Senden fehlgeschlagen');
      }
    } catch (error: any) {
      showNotification('error', error.message || 'Verbindungsfehler');
    } finally {
      setIsSending(false);
    }
  };

  // Editor formatting
  const formatText = (command: string, value?: string) => {
    document.execCommand(command, false, value);
    editorRef.current?.focus();
  };

  // Use AI suggestion
  const useAiSuggestion = (text: string) => {
    // Übergebe den KI-Vorschlag als customBody an openCompose
    openCompose('reply', selectedEmail!, text);
  };

  // Notification helper
  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 3000);
  };

  // Get status styles
  const getStatusStyle = (email: Email) => {
    // Rot = Spam
    if (email.status === 'spam' || email.aiAnalysis?.category === 'spam' || email.folder === 'spam') {
      return 'bg-red-50 border-l-4 border-l-red-500';
    }
    // Grün = Erledigt
    if (email.status === 'done' || email.status === 'processed' || email.status === 'invoice_created') {
      return 'bg-green-50 border-l-4 border-l-green-500';
    }
    // Lila = Entwurf
    if (email.folder === 'drafts' || email.status === 'draft') {
      return 'bg-purple-50 border-l-4 border-l-purple-500';
    }
    // Gelb = Geöffnet aber nicht erledigt
    if (email.isRead) {
      return 'bg-yellow-50 border-l-4 border-l-yellow-400';
    }
    // Blau = Neu/Ungelesen
    if (!email.isRead) {
      return 'bg-blue-50 border-l-4 border-l-blue-500';
    }
    return 'bg-white border-l-4 border-l-transparent';
  };

  const getStatusBadge = (email: Email) => {
    if (email.status === 'spam' || email.aiAnalysis?.category === 'spam') {
      return { text: '🚫 Spam', class: 'bg-red-100 text-red-700' };
    }
    if (email.status === 'done' || email.status === 'processed') {
      return { text: '✅ Erledigt', class: 'bg-green-100 text-green-700' };
    }
    if (email.status === 'invoice_created') {
      return { text: '✅ ER Erstellt', class: 'bg-green-100 text-green-700' };
    }
    if (email.folder === 'drafts' || email.status === 'draft') {
      return { text: '📝 Entwurf', class: 'bg-purple-100 text-purple-700' };
    }
    if (email.aiAnalysis?.category === 'invoice') {
      return { text: '📄 Rechnung', class: 'bg-orange-100 text-orange-700' };
    }
    if (email.isRead) {
      return { text: '👁️ Gelesen', class: 'bg-yellow-100 text-yellow-700' };
    }
    if (!email.isRead) {
      return { text: '🔵 Neu', class: 'bg-blue-100 text-blue-700' };
    }
    return null;
  };

  return (
    <div className="h-[calc(100vh-180px)] md:h-[calc(100vh-120px)] flex flex-col md:flex-row animate-fade-in bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      
      {/* Mobile Header with folder selector */}
      <div className="md:hidden flex items-center justify-between p-3 border-b border-slate-200 bg-slate-50">
        <select 
          value={currentFolder}
          onChange={(e) => setCurrentFolder(e.target.value)}
          className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium flex-1 mr-2"
        >
          {folders.map(f => (
            <option key={f.id} value={f.id}>{f.name} {emailStats[f.id] ? `(${emailStats[f.id]})` : ''}</option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSync}
            disabled={isSyncing}
            className="p-2 bg-brand-600 text-white rounded-lg disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => openCompose('new')}
            disabled={!canSend}
            className="p-2 bg-brand-600 text-white rounded-lg disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>
      
      {/* Mobile Search Bar */}
      <div className="md:hidden p-2 border-b border-slate-200 bg-white">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => handleSearchInput(e.target.value)}
            placeholder="Suchen..."
            className="w-full pl-9 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
          />
          {(searchQuery || isSearching) && (
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {isSearching && <Loader2 className="w-4 h-4 text-brand-600 animate-spin" />}
              {searchQuery && (
                <button onClick={clearSearch} className="p-1 text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>
        {searchResults !== null && (
          <div className="mt-1 flex justify-between items-center text-xs text-slate-500">
            <span>{searchResults.length} Ergebnis{searchResults.length !== 1 ? 'se' : ''}</span>
            <button onClick={clearSearch} className="text-brand-600">Beenden</button>
          </div>
        )}
      </div>
      
      {/* Mobile Filter Bar */}
      <div className="md:hidden flex items-center gap-1 p-2 border-b border-slate-200 bg-white overflow-x-auto">
        <button
          onClick={() => setReadFilter('all')}
          className={`px-2.5 py-1.5 text-xs rounded-full whitespace-nowrap ${
            readFilter === 'all' 
              ? 'bg-brand-100 text-brand-700 font-medium' 
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          Alle
        </button>
        <button
          onClick={() => setReadFilter('unread')}
          className={`px-2.5 py-1.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1 ${
            readFilter === 'unread' 
              ? 'bg-blue-100 text-blue-700 font-medium' 
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          <Mail className="w-3 h-3" /> Ungelesen
        </button>
        <button
          onClick={() => setReadFilter('read')}
          className={`px-2.5 py-1.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1 ${
            readFilter === 'read' 
              ? 'bg-slate-200 text-slate-700 font-medium' 
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          <MailOpen className="w-3 h-3" /> Gelesen
        </button>
        <button
          onClick={() => setReadFilter('starred')}
          className={`px-2.5 py-1.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1 ${
            readFilter === 'starred' 
              ? 'bg-yellow-100 text-yellow-700 font-medium' 
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          <Star className="w-3 h-3" /> Markiert
        </button>
      </div>

      {/* SIDEBAR - Folders (Collapsible) - Hidden on Mobile */}
      <div className={`hidden md:flex ${sidebarCollapsed ? 'w-14' : 'w-56'} bg-slate-50 border-r border-slate-200 flex-col transition-all duration-300`}>
        
        {/* Collapse Toggle */}
        <div className="p-2 flex justify-end border-b border-slate-200">
          <button 
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-2 hover:bg-slate-200 rounded-lg transition-colors"
            title={sidebarCollapsed ? 'Sidebar öffnen' : 'Sidebar schließen'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
        
        {/* Konto-Auswahl Dropdown */}
        {!sidebarCollapsed && (emailAccounts.length > 0 || isConnected) && (
          <div className="p-2 border-b border-slate-200">
            <div className="relative">
              <button
                onClick={() => setShowAccountDropdown(!showAccountDropdown)}
                className="w-full flex items-center justify-between px-3 py-2.5 bg-white border border-slate-200 rounded-lg hover:border-brand-300 transition-colors text-left"
              >
                <div className="flex items-center min-w-0 flex-1">
                  <Mail className="w-4 h-4 text-brand-600 mr-2 flex-shrink-0" />
                  <span className="text-sm font-medium text-slate-700 truncate">
                    {selectedAccountId === 'all' 
                      ? 'Alle Postfächer' 
                      : emailAccounts.find(a => a.id === selectedAccountId)?.name || connectedEmail}
                  </span>
                  {/* Ungelesene Badge */}
                  {accountStats[selectedAccountId]?.unread > 0 && (
                    <span className="ml-2 px-1.5 py-0.5 text-xs font-bold bg-red-500 text-white rounded-full">
                      {accountStats[selectedAccountId].unread}
                    </span>
                  )}
                </div>
                <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${showAccountDropdown ? 'rotate-90' : ''}`} />
              </button>
              
              {showAccountDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-50 overflow-hidden max-h-96 overflow-y-auto">
                  {/* Alle Postfächer */}
                  {emailAccounts.length > 1 && (
                    <button
                      onClick={() => { setSelectedAccountId('all'); setShowAccountDropdown(false); }}
                      className={`w-full flex items-center px-3 py-3 text-sm hover:bg-slate-50 ${selectedAccountId === 'all' ? 'bg-brand-50 text-brand-700' : 'text-slate-700'}`}
                    >
                      <div className={`p-2 rounded-lg mr-3 ${selectedAccountId === 'all' ? 'bg-brand-100' : 'bg-slate-100'}`}>
                        <Inbox className={`w-4 h-4 ${selectedAccountId === 'all' ? 'text-brand-600' : 'text-slate-500'}`} />
                      </div>
                      <div className="flex-1 text-left">
                        <div className="font-semibold">Alle Postfächer</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          📥 {accountStats['all']?.inbox || 0} Posteingang • ✉️ {accountStats['all']?.sent || 0} Gesendet
                        </div>
                      </div>
                      <div className="flex flex-col items-end ml-2">
                        <span className="text-xs font-medium text-slate-600">{accountStats['all']?.total || 0} E-Mails</span>
                        {(accountStats['all']?.unread || 0) > 0 ? (
                          <span className="text-xs text-red-500 font-semibold mt-0.5">
                            {accountStats['all'].unread} ungelesen
                          </span>
                        ) : (
                          <span className="text-xs text-green-500 mt-0.5">✓ alle gelesen</span>
                        )}
                      </div>
                    </button>
                  )}
                  
                  {emailAccounts.length > 1 && <div className="border-t border-slate-100" />}
                  
                  {/* Einzelne Konten mit detaillierten Stats */}
                  {emailAccounts.map(account => {
                    const stats = accountStats[account.id] || { total: 0, unread: 0, inbox: 0, sent: 0, spam: 0, trash: 0, drafts: 0 };
                    return (
                      <button
                        key={account.id}
                        onClick={() => { setSelectedAccountId(account.id); setShowAccountDropdown(false); }}
                        className={`w-full flex items-start px-3 py-3 text-sm hover:bg-slate-50 ${selectedAccountId === account.id ? 'bg-brand-50' : ''}`}
                      >
                        <div className={`p-2 rounded-lg mr-3 ${selectedAccountId === account.id ? 'bg-brand-100' : 'bg-slate-100'}`}>
                          <Mail className={`w-4 h-4 ${selectedAccountId === account.id ? 'text-brand-600' : 'text-slate-500'}`} />
                        </div>
                        <div className="flex-1 text-left min-w-0">
                          <div className="flex items-center">
                            <span className={`font-semibold truncate ${selectedAccountId === account.id ? 'text-brand-700' : 'text-slate-700'}`}>
                              {account.name}
                            </span>
                            {account.isDefault && <Star className="w-3 h-3 text-yellow-500 ml-1.5 flex-shrink-0" />}
                          </div>
                          <div className="text-xs text-slate-400 truncate">{account.email}</div>
                          {/* Stats Grid */}
                          <div className="flex items-center gap-3 mt-1.5 text-xs">
                            <span className="flex items-center text-slate-500">
                              <Inbox className="w-3 h-3 mr-1" />{stats.inbox}
                            </span>
                            <span className="flex items-center text-slate-500">
                              <Send className="w-3 h-3 mr-1" />{stats.sent}
                            </span>
                            {stats.spam > 0 && (
                              <span className="flex items-center text-orange-500">
                                <AlertCircle className="w-3 h-3 mr-1" />{stats.spam}
                              </span>
                            )}
                            {stats.trash > 0 && (
                              <span className="flex items-center text-slate-400">
                                <Trash2 className="w-3 h-3 mr-1" />{stats.trash}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col items-end ml-2">
                          <span className="text-xs font-medium text-slate-600">{stats.total} E-Mails</span>
                          {stats.unread > 0 ? (
                            <span className="text-xs text-red-500 font-semibold mt-0.5">
                              {stats.unread} ungelesen
                            </span>
                          ) : (
                            <span className="text-xs text-green-500 mt-0.5">✓ alle gelesen</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                  
                  {/* Legacy-Konto */}
                  {emailAccounts.length === 0 && companySettings?.emailConfig?.incomingHost && (
                    <div className="px-3 py-3 text-sm text-slate-600">
                      <div className="flex items-center">
                        <Mail className="w-4 h-4 mr-2" />
                        <div>
                          <div className="font-medium">{companySettings.emailConfig.incomingUser}</div>
                          <div className="text-xs text-slate-400">{emails.length} E-Mails</div>
                        </div>
                      </div>
                    </div>
                  )}
                  
                  <div className="border-t border-slate-100" />
                  
                  {/* Konto hinzufügen */}
                  <button
                    onClick={() => { setShowAccountDropdown(false); if (onNavigate) onNavigate('system'); }}
                    className="w-full flex items-center px-3 py-2.5 text-sm text-brand-600 hover:bg-brand-50"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Konto hinzufügen
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        
        {/* New Email Button */}
        <div className="p-2">
          <button 
            onClick={() => openCompose('new')}
            disabled={!canSend}
            className={`w-full bg-brand-600 text-white rounded-lg font-medium hover:bg-brand-700 flex items-center justify-center transition-colors disabled:opacity-50 ${sidebarCollapsed ? 'p-2' : 'px-4 py-2.5'}`}
            title="Neue E-Mail"
          >
            <Plus className="w-4 h-4" />
            {!sidebarCollapsed && <span className="ml-2">Neue E-Mail</span>}
          </button>
        </div>
        
        {/* Folder Navigation */}
        <nav className="flex-1 px-2 overflow-y-auto">
          {folders.map(folder => (
            <React.Fragment key={folder.id}>
              <button
                onClick={() => { 
                  setCurrentFolder(folder.id); 
                  setFlagFilter('all'); // Reset flag filter
                  setSelectedEmail(null); 
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg mb-1 text-sm transition-colors ${
                  currentFolder === folder.id && flagFilter === 'all'
                    ? 'bg-brand-100 text-brand-700 font-medium' 
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
                title={folder.name}
              >
                <span className="flex items-center">
                  {folder.icon}
                  {!sidebarCollapsed && <span className="ml-3">{folder.name}</span>}
                </span>
                {!sidebarCollapsed && folder.unread ? (
                  <span className="bg-brand-600 text-white text-xs px-2 py-0.5 rounded-full">{folder.unread}</span>
                ) : !sidebarCollapsed && folder.count ? (
                  <span className="text-slate-400 text-xs">{folder.count}</span>
                ) : null}
              </button>
              
              {/* Subordner für Posteingang: Zu bearbeiten & Dringend */}
              {folder.id === 'inbox' && !sidebarCollapsed && (
                <div className="ml-4 mb-2 space-y-0.5">
                  {/* Zu bearbeiten (Gelbe Flagge) */}
                  <button
                    onClick={() => { 
                      setCurrentFolder('inbox'); 
                      setFlagFilter('yellow'); 
                      setSelectedEmail(null); 
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs transition-colors ${
                      currentFolder === 'inbox' && flagFilter === 'yellow'
                        ? 'bg-yellow-100 text-yellow-800 font-medium' 
                        : 'text-slate-500 hover:bg-yellow-50'
                    }`}
                    title="Zu bearbeiten"
                  >
                    <span className="flex items-center">
                      <Flag className="w-3.5 h-3.5 text-yellow-500" />
                      <span className="ml-2">Zu bearbeiten</span>
                    </span>
                    {currentStats.flagYellow > 0 && (
                      <span className="bg-yellow-500 text-white text-xs px-1.5 py-0.5 rounded-full text-[10px]">
                        {currentStats.flagYellow}
                      </span>
                    )}
                  </button>
                  
                  {/* Dringend (Rote Flagge) */}
                  <button
                    onClick={() => { 
                      setCurrentFolder('inbox'); 
                      setFlagFilter('red'); 
                      setSelectedEmail(null); 
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs transition-colors ${
                      currentFolder === 'inbox' && flagFilter === 'red'
                        ? 'bg-red-100 text-red-800 font-medium' 
                        : 'text-slate-500 hover:bg-red-50'
                    }`}
                    title="Dringend"
                  >
                    <span className="flex items-center">
                      <Flag className="w-3.5 h-3.5 text-red-500" />
                      <span className="ml-2">Dringend</span>
                    </span>
                    {currentStats.flagRed > 0 && (
                      <span className="bg-red-500 text-white text-xs px-1.5 py-0.5 rounded-full text-[10px]">
                        {currentStats.flagRed}
                      </span>
                    )}
                  </button>
                </div>
              )}
            </React.Fragment>
          ))}
        </nav>
        
        {/* Connection Status */}
        {!sidebarCollapsed && (
          <div className="p-3 border-t border-slate-200 space-y-2">
            <div className={`text-xs px-2 py-1 rounded flex items-center ${isConnected ? 'text-green-600' : 'text-yellow-600'}`}>
              <Server className="w-3 h-3 mr-2 flex-shrink-0" />
              <span className="truncate">{connectedEmail}</span>
            </div>
            {/* Debug Button - Show email distribution */}
            <button
              onClick={async () => {
                try {
                  const debugResponse = await authFetch(appendPrefix(`${getApiUrl()}/emails/debug`));
                  if (debugResponse.ok) {
                    const data = await debugResponse.json();
                    const info = [
                      `📊 E-Mail Debug Info:`,
                      ``,
                      `Gesamt: ${data.totalEmails} E-Mails`,
                      `Ohne Ordner: ${data.emailsWithoutFolder}`,
                      ``,
                      `📁 Verteilung:`,
                      ...data.folderCounts.map((f: any) => `  ${f.folder}: ${f.count}`)
                    ].join('\n');
                    alert(info);
                    console.log('Debug data:', data);
                  }
                } catch (e) {
                  console.error('Debug error:', e);
                }
              }}
              className="w-full text-xs px-2 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded flex items-center justify-center"
              title="E-Mail Debug Info"
            >
              <Info className="w-3 h-3 mr-1" /> Debug Info
            </button>
            {/* Hard Reset Button */}
            <button
              onClick={async () => {
                if (!window.confirm('⚠️ ACHTUNG: Alle lokalen E-Mails werden gelöscht und vom Server neu geladen. Fortfahren?')) return;
                setIsLoading(true);
                const logs: string[] = [];
                
                try {
                  // 1. List folders for debug
                  logs.push('🔍 Prüfe IMAP-Ordner...');
                  const foldersResponse = await authFetch(appendPrefix(`${getApiUrl()}/emails/list-folders`), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(activeEmailConfig)
                  });
                  if (foldersResponse.ok) {
                    const foldersData = await foldersResponse.json();
                    logs.push(`📁 Gefundene IMAP-Ordner: ${foldersData.folders.join(', ')}`);
                  } else {
                    logs.push('❌ Konnte Ordner nicht abrufen');
                  }
                  
                  // 2. Clear all local emails
                  logs.push('🗑️ Lösche alle lokalen E-Mails...');
                  const clearResponse = await authFetch(appendPrefix(`${getApiUrl()}/emails/clear-all`), { method: 'DELETE' });
                  if (clearResponse.ok) {
                    const clearData = await clearResponse.json();
                    logs.push(`✅ ${clearData.deleted} E-Mails gelöscht`);
                  }
                  
                  // 3. Re-sync from server
                  logs.push('🔄 Synchronisiere neu vom Server...');
                  const syncResponse = await authFetch(appendPrefix(`${getApiUrl()}/emails/sync?limit=100`), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(activeEmailConfig)
                  });
                  if (syncResponse.ok) {
                    const syncData = await syncResponse.json();
                    logs.push(`✅ Sync: ${syncData.newCount || 0} neue, ${syncData.updatedCount || 0} aktualisiert`);
                    
                    // Show synced folders
                    if (syncData.syncedFolders && syncData.syncedFolders.length > 0) {
                      logs.push('');
                      logs.push('📁 Synchronisierte Ordner:');
                      syncData.syncedFolders.forEach((f: any) => {
                        logs.push(`  ${f.imapFolder} → ${f.localFolder} (${f.total} E-Mails)`);
                      });
                    }
                  }
                  
                  // 4. Get debug info
                  const debugResponse = await authFetch(appendPrefix(`${getApiUrl()}/emails/debug`));
                  if (debugResponse.ok) {
                    try {
                      const debugData = await debugResponse.json();
                      if (debugData && debugData.folderCounts) {
                        logs.push('');
                        logs.push('📊 E-Mail Verteilung nach Sync:');
                        debugData.folderCounts.forEach((f: any) => {
                          logs.push(`  ${f.folder}: ${f.count}`);
                        });
                      }
                    } catch (parseErr) {
                      logs.push('⚠️ Debug-Info konnte nicht geladen werden');
                    }
                  }
                  
                  // 5. Reload emails
                  await loadEmails();
                  await loadStats();
                  
                  // Show result
                  alert(logs.join('\n'));
                  showNotification('success', '✅ E-Mails wurden neu synchronisiert');
                } catch (e) {
                  console.error('Hard reset error:', e);
                  logs.push(`❌ Fehler: ${e}`);
                  alert(logs.join('\n'));
                  showNotification('error', 'Fehler beim Reset');
                } finally {
                  setIsLoading(false);
                }
              }}
              className="w-full text-xs px-2 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 rounded flex items-center justify-center"
              title="Alle E-Mails löschen und neu laden"
            >
              <RefreshCw className="w-3 h-3 mr-1" /> Hard Reset
            </button>
          </div>
        )}
      </div>

      {/* EMAIL LIST */}
      <div className={`${selectedEmail ? 'hidden md:flex' : 'flex'} w-full md:w-80 border-r border-slate-200 flex-col bg-white flex-1 md:flex-none`}>
        {/* List Header */}
        <div className="p-3 border-b border-slate-200 hidden md:flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-slate-800">
              {flagFilter === 'yellow' ? (
                <span className="flex items-center">
                  <Flag className="w-4 h-4 text-yellow-500 mr-1" /> Zu bearbeiten
                </span>
              ) : flagFilter === 'red' ? (
                <span className="flex items-center">
                  <Flag className="w-4 h-4 text-red-500 mr-1" /> Dringend
                </span>
              ) : (
                folders.find(f => f.id === currentFolder)?.name
              )}
            </h2>
            {currentFolder === 'inbox' && flagFilter !== 'all' && (
              <button 
                onClick={() => setFlagFilter('all')}
                className="text-xs text-slate-500 hover:text-slate-700 px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 rounded"
              >
                Alle zeigen
              </button>
            )}
            {currentFolder === 'inbox' && !showInfoPanel && flagFilter === 'all' && (
              <button 
                onClick={() => setShowInfoPanel(true)}
                className="p-1 hover:bg-slate-200 rounded text-slate-400 hover:text-blue-600"
                title="Info zur Farbkodierung anzeigen"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button 
            onClick={handleSync}
            disabled={isSyncing || !isConnected}
            className="p-2 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-50"
            title="Neue E-Mails abrufen"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-brand-600' : 'text-slate-500'}`} />
          </button>
        </div>
        
        {/* Search Bar */}
        <div className="p-2 border-b border-slate-200 bg-white hidden md:block">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => handleSearchInput(e.target.value)}
              placeholder="E-Mails durchsuchen..."
              className="w-full pl-9 pr-20 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {isSearching && <Loader2 className="w-4 h-4 text-brand-600 animate-spin" />}
              {searchQuery && (
                <button 
                  onClick={clearSearch}
                  className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600"
                  title="Suche löschen"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button 
                onClick={() => setShowAdvancedSearch(!showAdvancedSearch)}
                className={`p-1 rounded text-xs ${showAdvancedSearch ? 'bg-brand-100 text-brand-700' : 'hover:bg-slate-100 text-slate-500'}`}
                title="Erweiterte Suche"
              >
                <Filter className="w-4 h-4" />
              </button>
            </div>
          </div>
          
          {/* Erweiterte Suche */}
          {showAdvancedSearch && (
            <div className="mt-2 p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Von</label>
                  <input
                    type="text"
                    value={advancedFilters.from}
                    onChange={e => setAdvancedFilters(prev => ({ ...prev, from: e.target.value }))}
                    placeholder="Absender..."
                    className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded focus:ring-1 focus:ring-brand-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">An</label>
                  <input
                    type="text"
                    value={advancedFilters.to}
                    onChange={e => setAdvancedFilters(prev => ({ ...prev, to: e.target.value }))}
                    placeholder="Empfänger..."
                    className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded focus:ring-1 focus:ring-brand-500 outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Betreff enthält</label>
                <input
                  type="text"
                  value={advancedFilters.subject}
                  onChange={e => setAdvancedFilters(prev => ({ ...prev, subject: e.target.value }))}
                  placeholder="Betreff..."
                  className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded focus:ring-1 focus:ring-brand-500 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Von Datum</label>
                  <input
                    type="date"
                    value={advancedFilters.dateFrom}
                    onChange={e => setAdvancedFilters(prev => ({ ...prev, dateFrom: e.target.value }))}
                    className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded focus:ring-1 focus:ring-brand-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Bis Datum</label>
                  <input
                    type="date"
                    value={advancedFilters.dateTo}
                    onChange={e => setAdvancedFilters(prev => ({ ...prev, dateTo: e.target.value }))}
                    className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded focus:ring-1 focus:ring-brand-500 outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-between items-center pt-1">
                <button
                  onClick={clearSearch}
                  className="text-xs text-slate-500 hover:text-slate-700"
                >
                  Zurücksetzen
                </button>
                <button
                  onClick={() => performSearch()}
                  className="px-3 py-1.5 bg-brand-600 text-white text-xs rounded-lg hover:bg-brand-700 flex items-center gap-1"
                >
                  <Search className="w-3 h-3" /> Suchen
                </button>
              </div>
            </div>
          )}
          
          {/* Suchergebnis-Info */}
          {searchResults !== null && (
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                <Search className="w-3 h-3 inline mr-1" />
                {searchResults.length} Ergebnis{searchResults.length !== 1 ? 'se' : ''} 
                {searchQuery && <span className="text-slate-400"> für "{searchQuery}"</span>}
              </span>
              <button
                onClick={clearSearch}
                className="text-brand-600 hover:text-brand-700"
              >
                Suche beenden
              </button>
            </div>
          )}
        </div>
        
        {/* Filter Bar */}
        <div className="p-2 border-b border-slate-200 bg-white hidden md:flex items-center gap-1 flex-wrap">
          <span className="text-xs text-slate-400 mr-1">
            <Filter className="w-3 h-3 inline" />
          </span>
          <button
            onClick={() => setReadFilter('all')}
            className={`px-2 py-1 text-xs rounded-full transition-colors ${
              readFilter === 'all' 
                ? 'bg-brand-100 text-brand-700 font-medium' 
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Alle
          </button>
          <button
            onClick={() => setReadFilter('unread')}
            className={`px-2 py-1 text-xs rounded-full transition-colors flex items-center gap-1 ${
              readFilter === 'unread' 
                ? 'bg-blue-100 text-blue-700 font-medium' 
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Mail className="w-3 h-3" /> Ungelesen
          </button>
          <button
            onClick={() => setReadFilter('read')}
            className={`px-2 py-1 text-xs rounded-full transition-colors flex items-center gap-1 ${
              readFilter === 'read' 
                ? 'bg-slate-200 text-slate-700 font-medium' 
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <MailOpen className="w-3 h-3" /> Gelesen
          </button>
          <button
            onClick={() => setReadFilter('starred')}
            className={`px-2 py-1 text-xs rounded-full transition-colors flex items-center gap-1 ${
              readFilter === 'starred' 
                ? 'bg-yellow-100 text-yellow-700 font-medium' 
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Star className="w-3 h-3" /> Markiert
          </button>
          {readFilter !== 'all' && (
            <span className="text-xs text-slate-400 ml-1">
              ({filteredEmails.filter(e => e.folder === currentFolder).length})
            </span>
          )}
        </div>
        
        {/* Error Banner */}
        {fetchError && (
          <div className="p-2 bg-red-50 border-b border-red-200 text-red-700 text-xs flex items-center">
            <AlertTriangle className="w-3 h-3 mr-2 flex-shrink-0" /> {fetchError}
          </div>
        )}
        
        {/* Info Panel - Color Legend (nur bei Posteingang) */}
        {currentFolder === 'inbox' && showInfoPanel && (
          <div className="p-3 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-blue-200 text-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-slate-700 flex items-center">
                <Info className="w-3.5 h-3.5 mr-1.5 text-blue-600" /> KI-Farbkodierung
              </span>
              <button 
                onClick={() => setShowInfoPanel(false)}
                className="text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex items-center">
                <span className="w-2 h-2 rounded-full bg-blue-500 mr-1.5"></span>
                <span className="text-slate-600">Neu/Ungelesen</span>
              </div>
              <div className="flex items-center">
                <span className="w-2 h-2 rounded-full bg-yellow-400 mr-1.5"></span>
                <span className="text-slate-600">Gelesen</span>
              </div>
              <div className="flex items-center">
                <span className="w-2 h-2 rounded-full bg-green-500 mr-1.5"></span>
                <span className="text-slate-600">Erledigt</span>
              </div>
              <div className="flex items-center">
                <span className="w-2 h-2 rounded-full bg-red-500 mr-1.5"></span>
                <span className="text-slate-600">Spam</span>
              </div>
              <div className="flex items-center">
                <span className="w-2 h-2 rounded-full bg-purple-500 mr-1.5"></span>
                <span className="text-slate-600">Entwurf</span>
              </div>
              <div className="flex items-center">
                <span className="w-2 h-2 rounded-full bg-orange-500 mr-1.5"></span>
                <span className="text-slate-600">Rechnung erkannt</span>
              </div>
            </div>
          </div>
        )}
        
        {/* Spam Folder Info */}
        {currentFolder === 'spam' && filteredEmails.length > 0 && (
          <div className="p-2 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs flex items-center">
            <AlertTriangle className="w-3 h-3 mr-2 flex-shrink-0" />
            E-Mails hier wurden von der KI als Spam erkannt. Klicke auf eine E-Mail und wähle "Kein Spam", um sie in den Posteingang zu verschieben.
          </div>
        )}
        
        {/* Sent Folder Info */}
        {currentFolder === 'sent' && filteredEmails.length === 0 && (
          <div className="p-3 bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
            <Send className="w-4 h-4 inline mr-2 text-slate-400" />
            Hier werden alle versendeten E-Mails angezeigt (aus KI-Postfach und Ausgangsrechnungen).
          </div>
        )}
        
        {/* Email List */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-8 text-center">
              <Loader2 className="w-8 h-8 mx-auto mb-4 text-brand-600 animate-spin" />
              <p className="text-slate-500 text-sm">Lädt...</p>
            </div>
          ) : filteredEmails.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              {searchResults !== null ? (
                <>
                  <Search className="w-12 h-12 mx-auto mb-4 text-slate-200" />
                  <p>Keine Ergebnisse gefunden</p>
                  <p className="text-xs mt-2">
                    {searchQuery ? `Keine E-Mails für "${searchQuery}"` : 'Versuche andere Suchbegriffe'}
                  </p>
                  <button onClick={clearSearch} className="mt-4 text-brand-600 text-sm hover:underline">
                    Suche beenden
                  </button>
                </>
              ) : readFilter === 'unread' ? (
                <>
                  <Mail className="w-12 h-12 mx-auto mb-4 text-blue-200" />
                  <p>Keine ungelesenen E-Mails</p>
                  <p className="text-xs mt-2">Alle E-Mails wurden gelesen</p>
                  <button onClick={() => setReadFilter('all')} className="mt-4 text-brand-600 text-sm hover:underline">
                    Alle anzeigen
                  </button>
                </>
              ) : readFilter === 'read' ? (
                <>
                  <MailOpen className="w-12 h-12 mx-auto mb-4 text-slate-200" />
                  <p>Keine gelesenen E-Mails</p>
                  <button onClick={() => setReadFilter('all')} className="mt-4 text-brand-600 text-sm hover:underline">
                    Alle anzeigen
                  </button>
                </>
              ) : readFilter === 'starred' ? (
                <>
                  <Star className="w-12 h-12 mx-auto mb-4 text-yellow-200" />
                  <p>Keine markierten E-Mails</p>
                  <p className="text-xs mt-2">Klicke auf den Stern um E-Mails zu markieren</p>
                  <button onClick={() => setReadFilter('all')} className="mt-4 text-brand-600 text-sm hover:underline">
                    Alle anzeigen
                  </button>
                </>
              ) : flagFilter === 'yellow' ? (
                <>
                  <Flag className="w-12 h-12 mx-auto mb-4 text-yellow-300" />
                  <p>Keine E-Mails zu bearbeiten</p>
                  <p className="text-xs mt-2">Markiere E-Mails mit der gelben Flagge</p>
                </>
              ) : flagFilter === 'red' ? (
                <>
                  <Flag className="w-12 h-12 mx-auto mb-4 text-red-300" />
                  <p>Keine dringenden E-Mails</p>
                  <p className="text-xs mt-2">Markiere E-Mails mit der roten Flagge</p>
                </>
              ) : (
                <>
                  <Mail className="w-12 h-12 mx-auto mb-4 opacity-30" />
                  <p>Keine E-Mails</p>
                  {currentFolder === 'inbox' && isConnected && (
                    <button onClick={handleSync} className="mt-4 text-brand-600 text-sm hover:underline">
                      Jetzt synchronisieren
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            filteredEmails.map(email => (
              <div
                key={email.id}
                onClick={() => handleSelectEmail(email)}
                className={`p-3 border-b border-slate-100 cursor-pointer transition-colors ${getStatusStyle(email)} ${
                  selectedEmail?.id === email.id ? '!bg-brand-50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between mb-1">
                  <span className={`text-sm truncate flex-1 ${!email.isRead ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                    {currentFolder === 'sent' ? (
                      <><span className="text-slate-400 text-xs mr-1">An:</span>{email.to || email.recipient || 'Unbekannt'}</>
                    ) : (
                      email.sender
                    )}
                  </span>
                  <div className="flex items-center gap-0.5 ml-2">
                    {/* Flaggen-Button */}
                    <button 
                      onClick={(e) => toggleFlag(email, undefined, e)} 
                      className="p-1 hover:bg-slate-200 rounded"
                      title={email.flag === 'yellow' ? 'Zu bearbeiten → Dringend' : email.flag === 'red' ? 'Dringend → Keine' : 'Keine → Zu bearbeiten'}
                    >
                      <Flag className={`w-4 h-4 ${
                        email.flag === 'red' ? 'text-red-500 fill-red-500' : 
                        email.flag === 'yellow' ? 'text-yellow-500 fill-yellow-500' : 
                        'text-slate-300 hover:text-yellow-500'
                      }`} />
                    </button>
                    {/* Stern-Button */}
                    <button onClick={(e) => toggleStar(email, e)} className="p-1 hover:bg-slate-200 rounded">
                      {email.isStarred ? (
                        <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                      ) : (
                        <StarOff className="w-4 h-4 text-slate-300 hover:text-yellow-500" />
                      )}
                    </button>
                  </div>
                </div>
                <p className={`text-sm truncate mb-1 ${!email.isRead ? 'text-slate-800' : 'text-slate-600'}`}>
                  {email.subject}
                </p>
                <p className="text-xs text-slate-500 truncate">{email.body?.substring(0, 80)}...</p>
                <div className="flex items-center justify-between mt-2">
                  <div className="flex gap-1 items-center">
                    {getStatusBadge(email) && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded ${getStatusBadge(email)!.class}`}>
                        {getStatusBadge(email)!.text}
                      </span>
                    )}
                    {email.hasAttachments && <Paperclip className="w-3 h-3 text-slate-400" />}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {new Date(email.date).toLocaleDateString('de-AT')}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* EMAIL DETAIL / COMPOSE */}
      <div className={`${!selectedEmail && !showCompose ? 'hidden md:flex' : 'flex'} flex-1 flex-col bg-slate-50 ${selectedEmail || showCompose ? 'fixed md:relative inset-0 z-40 md:z-auto' : ''}`}>
        {/* Mobile Back Button */}
        {(selectedEmail || showCompose) && (
          <div className="md:hidden bg-white border-b border-slate-200 p-2 flex items-center">
            <button 
              onClick={() => { setSelectedEmail(null); setShowCompose(false); }}
              className="p-2 hover:bg-slate-100 rounded-lg flex items-center text-slate-600"
            >
              <ChevronLeft className="w-5 h-5 mr-1" /> Zurück
            </button>
          </div>
        )}
        
        {showCompose ? (
          /* COMPOSE VIEW */
          <div className="flex-1 flex flex-col">
            <div className="bg-white p-4 border-b flex items-center justify-between">
              <h2 className="font-semibold text-slate-800">
                {composeMode === 'new' ? 'Neue E-Mail' : composeMode === 'reply' ? 'Antworten' : 'Weiterleiten'}
              </h2>
              <button onClick={() => setShowCompose(false)} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4">
              <div className="bg-white rounded-lg border border-slate-200 shadow-sm">
                {/* Von: Kontoauswahl (nur wenn mehrere Konten) */}
                {emailAccounts.length > 1 && (
                  <div className="flex items-center border-b border-slate-200 px-4 py-2 bg-slate-50">
                    <span className="text-sm text-slate-500 w-16">Von:</span>
                    <select
                      value={sendFromAccountId}
                      onChange={e => setSendFromAccountId(e.target.value)}
                      className="flex-1 outline-none text-sm bg-transparent border border-slate-200 rounded px-2 py-1"
                    >
                      {emailAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.email} {acc.isDefault ? '(Hauptkonto)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                
                {/* Konto-Info wenn nur ein Konto */}
                {emailAccounts.length === 1 && (
                  <div className="flex items-center border-b border-slate-200 px-4 py-2 bg-slate-50">
                    <span className="text-sm text-slate-500 w-16">Von:</span>
                    <span className="text-sm text-slate-700">{emailAccounts[0].email}</span>
                  </div>
                )}
                
                <div className="flex items-center border-b border-slate-200 px-4 py-2">
                  <span className="text-sm text-slate-500 w-16">An:</span>
                  <input
                    type="email"
                    value={composeData.to}
                    onChange={e => setComposeData(prev => ({ ...prev, to: e.target.value }))}
                    className="flex-1 outline-none text-sm"
                    placeholder="empfaenger@beispiel.at"
                  />
                </div>
                
                <div className="flex items-center border-b border-slate-200 px-4 py-2">
                  <span className="text-sm text-slate-500 w-16">Betreff:</span>
                  <input
                    type="text"
                    value={composeData.subject}
                    onChange={e => setComposeData(prev => ({ ...prev, subject: e.target.value }))}
                    className="flex-1 outline-none text-sm"
                    placeholder="Betreff"
                  />
                </div>
                
                {/* Formatting Toolbar */}
                <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-200 bg-slate-50">
                  <button onClick={() => formatText('bold')} className="p-1.5 hover:bg-slate-200 rounded" title="Fett">
                    <Bold className="w-4 h-4" />
                  </button>
                  <button onClick={() => formatText('italic')} className="p-1.5 hover:bg-slate-200 rounded" title="Kursiv">
                    <Italic className="w-4 h-4" />
                  </button>
                  <button onClick={() => formatText('underline')} className="p-1.5 hover:bg-slate-200 rounded" title="Unterstrichen">
                    <Underline className="w-4 h-4" />
                  </button>
                  <div className="w-px h-5 bg-slate-300 mx-1" />
                  <button onClick={() => formatText('insertUnorderedList')} className="p-1.5 hover:bg-slate-200 rounded" title="Liste">
                    <List className="w-4 h-4" />
                  </button>
                  <div className="w-px h-5 bg-slate-300 mx-1" />
                  <select 
                    onChange={e => formatText('fontSize', e.target.value)}
                    className="text-xs border border-slate-200 rounded px-2 py-1"
                  >
                    <option value="3">Normal</option>
                    <option value="1">Klein</option>
                    <option value="5">Groß</option>
                    <option value="7">Sehr groß</option>
                  </select>
                  
                  {/* Signatur-Auswahl */}
                  <div className="w-px h-5 bg-slate-300 mx-2" />
                  <div className="flex items-center gap-1">
                    <PenTool className="w-4 h-4 text-slate-400" />
                    <select
                      value={selectedSignatureId}
                      onChange={e => {
                        const sigId = e.target.value;
                        if (sigId) {
                          insertSignatureAtCursor(sigId);
                        }
                      }}
                      className="text-xs border border-slate-200 rounded px-2 py-1 max-w-[150px]"
                      title="Signatur einfügen"
                    >
                      <option value="">Signatur einfügen...</option>
                      {signatures.map(sig => (
                        <option key={sig.id} value={sig.id}>
                          {sig.logoUrl ? '🖼️ ' : ''}{sig.name} {sig.isDefault ? '(Standard)' : ''}
                        </option>
                      ))}
                      {signatures.length === 0 && legacySignature && (
                        <option value="legacy">Standard-Signatur</option>
                      )}
                    </select>
                    <button
                      onClick={() => setShowSignatureManager(true)}
                      className="p-1.5 hover:bg-slate-200 rounded text-slate-500"
                      title="Signaturen verwalten"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  className="min-h-[300px] p-4 outline-none text-sm whitespace-pre-wrap"
                  onBlur={e => {
                    saveSelection();
                    setComposeData(prev => ({ ...prev, body: (e.target as HTMLDivElement).innerText, html: (e.target as HTMLDivElement).innerHTML }));
                  }}
                  onMouseUp={saveSelection}
                  onKeyUp={saveSelection}
                />
              </div>
            </div>
            
            <div className="bg-white p-4 border-t flex justify-between items-center">
              <button
                onClick={() => setShowCompose(false)}
                className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
              >
                Abbrechen
              </button>
              <div className="flex items-center gap-2">
                <button
                  onClick={saveAsDraft}
                  disabled={isSending}
                  className="px-4 py-2 border border-purple-300 text-purple-700 rounded-lg text-sm font-medium hover:bg-purple-50 flex items-center disabled:opacity-50"
                >
                  <FileText className="w-4 h-4 mr-2" />
                  Entwurf speichern
                </button>
                <button
                  onClick={handleSendEmail}
                  disabled={isSending || !composeData.to}
                  className="px-6 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700 flex items-center disabled:opacity-50"
                >
                  {isSending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                  Senden
                </button>
              </div>
            </div>
          </div>
        ) : selectedEmail ? (
          /* EMAIL DETAIL VIEW */
          <>
            <div className="bg-white p-3 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button onClick={() => openCompose('reply', selectedEmail)} className="px-3 py-1.5 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700 flex items-center">
                  <Reply className="w-4 h-4 mr-1" /> Antworten
                </button>
                <button onClick={() => openCompose('forward', selectedEmail)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm hover:bg-slate-50 flex items-center">
                  <Forward className="w-4 h-4 mr-1" /> Weiterleiten
                </button>
                
                {/* Erledigt Button - nur wenn noch nicht erledigt */}
                {selectedEmail.status !== 'done' && selectedEmail.status !== 'invoice_created' && (
                  <button 
                    onClick={() => markAsDone(selectedEmail)} 
                    className="px-3 py-1.5 border border-green-300 text-green-700 rounded-lg text-sm font-medium hover:bg-green-50 flex items-center"
                  >
                    <CheckCircle className="w-4 h-4 mr-1" /> Erledigt
                  </button>
                )}
                
                {/* In ER übernehmen Button - bei Anhängen oder erkannter Rechnung */}
                {(selectedEmail.attachments?.some(att => 
                  att.url && (att.contentType?.includes('pdf') || att.contentType?.includes('image'))
                ) || selectedEmail.aiAnalysis?.category === 'invoice') && selectedEmail.status !== 'invoice_created' && (
                  <button 
                    onClick={() => createInvoiceFromEmail(selectedEmail)}
                    disabled={isAnalyzing}
                    className="px-3 py-1.5 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 flex items-center disabled:opacity-50"
                  >
                    {isAnalyzing ? (
                      <><Loader2 className="w-4 h-4 mr-1 animate-spin" /> Analysiere...</>
                    ) : (
                      <><FileText className="w-4 h-4 mr-1" /> In ER übernehmen</>
                    )}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1">
                {/* Flaggen-Buttons */}
                <div className="flex items-center border-r border-slate-200 pr-2 mr-1">
                  <button 
                    onClick={() => toggleFlag(selectedEmail, 'yellow')} 
                    className={`p-2 rounded-lg ${selectedEmail.flag === 'yellow' ? 'bg-yellow-100' : 'hover:bg-yellow-50'}`}
                    title="Zu bearbeiten"
                  >
                    <Flag className={`w-4 h-4 ${selectedEmail.flag === 'yellow' ? 'text-yellow-500 fill-yellow-500' : 'text-yellow-400'}`} />
                  </button>
                  <button 
                    onClick={() => toggleFlag(selectedEmail, 'red')} 
                    className={`p-2 rounded-lg ${selectedEmail.flag === 'red' ? 'bg-red-100' : 'hover:bg-red-50'}`}
                    title="Dringend"
                  >
                    <Flag className={`w-4 h-4 ${selectedEmail.flag === 'red' ? 'text-red-500 fill-red-500' : 'text-red-400'}`} />
                  </button>
                  {selectedEmail.flag && selectedEmail.flag !== 'none' && (
                    <button 
                      onClick={() => toggleFlag(selectedEmail, 'none')} 
                      className="p-2 hover:bg-slate-100 rounded-lg"
                      title="Markierung entfernen"
                    >
                      <X className="w-4 h-4 text-slate-400" />
                    </button>
                  )}
                </div>
                <button onClick={() => moveToFolder(selectedEmail.id, 'archive')} className="p-2 hover:bg-slate-100 rounded-lg" title="Archivieren">
                  <Archive className="w-4 h-4 text-slate-500" />
                </button>
                {/* Show "Not Spam" button when email is in spam folder or marked as spam */}
                {(selectedEmail.folder === 'spam' || selectedEmail.status === 'spam') ? (
                  <button 
                    onClick={() => {
                      moveToFolder(selectedEmail.id, 'inbox');
                      // Also clear spam status
                      authFetch(appendPrefix(`${getApiUrl()}/emails/${selectedEmail.id}`), {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: 'processed', aiAnalysis: { ...selectedEmail.aiAnalysis, category: 'general' } })
                      });
                      setSelectedEmail({ ...selectedEmail, folder: 'inbox', status: 'processed' as any });
                    }} 
                    className="p-2 hover:bg-green-50 rounded-lg flex items-center gap-1 text-green-600" 
                    title="Kein Spam - In Posteingang verschieben"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span className="text-xs font-medium">Kein Spam</span>
                  </button>
                ) : (
                  <button onClick={() => moveToFolder(selectedEmail.id, 'spam')} className="p-2 hover:bg-slate-100 rounded-lg" title="Als Spam">
                    <AlertTriangle className="w-4 h-4 text-slate-500" />
                  </button>
                )}
                <button onClick={() => handleDelete(selectedEmail)} className="p-2 hover:bg-red-50 rounded-lg" title="Löschen">
                  <Trash2 className="w-4 h-4 text-red-500" />
                </button>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6">
              <h1 className="text-xl font-bold text-slate-900 mb-4">{selectedEmail.subject}</h1>
              
              <div className="flex items-start justify-between mb-6">
                <div className="flex items-center">
                  <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-bold mr-3">
                    {selectedEmail.sender.substring(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-medium text-slate-900">{selectedEmail.sender}</div>
                    <div className="text-sm text-slate-500">&lt;{selectedEmail.senderEmail}&gt;</div>
                  </div>
                </div>
                <div className="text-sm text-slate-500">
                  {new Date(selectedEmail.date).toLocaleString('de-AT')}
                </div>
              </div>
              
              {/* Attachments */}
              {selectedEmail.attachments && selectedEmail.attachments.length > 0 && (
                <div className="mb-6 p-3 bg-slate-100 rounded-lg">
                  <div className="text-xs font-medium text-slate-500 mb-2 flex items-center">
                    <Paperclip className="w-3 h-3 mr-1" /> {selectedEmail.attachments.length} Anhang/Anhänge
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedEmail.attachments.map((att, idx) => (
                      att.url ? (
                        <a key={idx} href={att.url} target="_blank" rel="noopener noreferrer"
                          className="flex items-center bg-white border border-slate-200 px-3 py-2 rounded-lg text-sm hover:bg-blue-50 hover:border-blue-300">
                          <FileText className="w-4 h-4 mr-2 text-blue-500" />
                          {att.filename || `Anhang ${idx + 1}`}
                        </a>
                      ) : (
                        <div key={idx} className="flex items-center bg-white border border-slate-200 px-3 py-2 rounded-lg text-sm text-slate-500">
                          <FileText className="w-4 h-4 mr-2" />
                          {att.filename || `Anhang ${idx + 1}`}
                        </div>
                      )
                    ))}
                  </div>
                </div>
              )}
              
              {/* Email Body */}
              <div className="bg-white p-6 rounded-lg border border-slate-200 text-slate-700 text-sm whitespace-pre-wrap leading-relaxed">
                {selectedEmail.body}
              </div>
              
              {/* AI Box */}
              <div className="mt-6 bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl border border-indigo-100 p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-indigo-900 flex items-center">
                    <Wand2 className="w-4 h-4 mr-2" /> KI-Assistent
                  </h3>
                  <button onClick={() => setAiChatOpen(!aiChatOpen)} className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center">
                    <MessageSquare className="w-3 h-3 mr-1" />
                    {aiChatOpen ? 'Chat schließen' : 'Alternative Antwort?'}
                  </button>
                </div>
                
                {isAnalyzing ? (
                  <div className="flex items-center text-indigo-700">
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Analysiere...
                  </div>
                ) : selectedEmail.aiAnalysis ? (
                  <div className="space-y-3">
                    <div className="text-sm text-indigo-800">
                      <strong>Zusammenfassung:</strong> {selectedEmail.aiAnalysis.summary}
                    </div>
                    
                    {selectedEmail.aiAnalysis.suggestedReply && (
                      <div className="bg-white/50 rounded-lg p-3">
                        <div className="text-xs font-medium text-indigo-600 mb-2">Antwortvorschlag:</div>
                        <div className="text-sm text-slate-700 whitespace-pre-wrap mb-3">
                          {selectedEmail.aiAnalysis.suggestedReply}
                        </div>
                        <button onClick={() => useAiSuggestion(selectedEmail.aiAnalysis!.suggestedReply!)}
                          className="text-xs bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-700">
                          Vorschlag übernehmen
                        </button>
                      </div>
                    )}
                    
                    {selectedEmail.aiAnalysis.invoiceData && (
                      <div className="bg-green-50 rounded-lg p-3 border border-green-200">
                        <div className="text-xs font-medium text-green-700 mb-1">📄 Rechnungsdaten erkannt:</div>
                        <div className="text-sm text-green-800">
                          {selectedEmail.aiAnalysis.invoiceData.supplier && <div>Lieferant: {selectedEmail.aiAnalysis.invoiceData.supplier}</div>}
                          {selectedEmail.aiAnalysis.invoiceData.amount && <div>Betrag: €{selectedEmail.aiAnalysis.invoiceData.amount.toFixed(2)}</div>}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <button onClick={() => handleAnalyzeEmail(selectedEmail)} className="text-sm text-indigo-600 hover:underline">
                    Jetzt analysieren
                  </button>
                )}
                
                {/* AI Chat */}
                {aiChatOpen && (
                  <div className="mt-4 border-t border-indigo-200 pt-4">
                    <div className="bg-white rounded-lg border border-slate-200 h-48 overflow-y-auto p-3 mb-3">
                      {aiChatMessages.length === 0 ? (
                        <div className="text-center text-slate-400 text-sm py-8">
                          Frag nach alternativen Antworten...<br/>
                          <span className="text-xs">z.B. "Formuliere freundlicher"</span>
                        </div>
                      ) : (
                        aiChatMessages.map((msg, idx) => (
                          <div key={idx} className={`mb-2 ${msg.role === 'user' ? 'text-right' : ''}`}>
                            <span className={`inline-block px-3 py-2 rounded-lg text-sm max-w-[80%] ${
                              msg.role === 'user' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'
                            }`}>
                              {msg.content}
                            </span>
                          </div>
                        ))
                      )}
                      {isAiTyping && (
                        <div className="text-slate-400 text-sm flex items-center">
                          <Loader2 className="w-3 h-3 mr-2 animate-spin" /> KI schreibt...
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={aiChatInput}
                        onChange={e => setAiChatInput(e.target.value)}
                        onKeyPress={e => e.key === 'Enter' && handleAiChat()}
                        placeholder="z.B. 'Formuliere freundlicher'"
                        className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-300"
                      />
                      <button onClick={handleAiChat} disabled={!aiChatInput.trim() || isAiTyping}
                        className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm disabled:opacity-50">
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          /* NO EMAIL SELECTED */
          <div className="flex-1 flex items-center justify-center text-slate-400">
            <div className="text-center">
              <Mail className="w-16 h-16 mx-auto mb-4 opacity-20" />
              <p>Wähle eine E-Mail aus</p>
            </div>
          </div>
        )}
      </div>
      
      {/* SIGNATUR-MANAGER MODAL */}
      {showSignatureManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl w-full max-w-2xl shadow-2xl max-h-[85vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 border-b bg-slate-50">
              <h3 className="font-bold text-lg text-slate-800 flex items-center">
                <PenTool className="w-5 h-5 mr-2 text-brand-600" />
                Signaturen verwalten
              </h3>
              <button onClick={() => { setShowSignatureManager(false); setEditingSignature(null); }} className="p-2 hover:bg-slate-200 rounded-lg">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4">
              {/* Bestehende Signaturen */}
              <div className="space-y-3 mb-6">
                {signatures.length === 0 && !legacySignature ? (
                  <div className="text-center py-8 text-slate-400">
                    <PenTool className="w-12 h-12 mx-auto mb-2 opacity-30" />
                    <p>Noch keine Signaturen erstellt</p>
                  </div>
                ) : (
                  <>
                    {signatures.map(sig => (
                      <div 
                        key={sig.id} 
                        className={`p-4 border rounded-lg ${sig.isDefault ? 'border-brand-300 bg-brand-50' : 'border-slate-200 bg-white'}`}
                      >
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-800">{sig.name}</span>
                            {sig.isDefault && (
                              <span className="text-xs bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full">Standard</span>
                            )}
                          </div>
                          <div className="flex gap-1">
                            {!sig.isDefault && (
                              <button
                                onClick={() => {
                                  if (!onUpdateCompanySettings || !companySettings) return;
                                  const updatedSigs = signatures.map(s => ({ ...s, isDefault: s.id === sig.id }));
                                  onUpdateCompanySettings({
                                    ...companySettings,
                                    emailConfig: { ...companySettings.emailConfig!, signatures: updatedSigs, defaultSignatureId: sig.id }
                                  });
                                }}
                                className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded"
                                title="Als Standard setzen"
                              >
                                <Star className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => setEditingSignature({ id: sig.id, name: sig.name, content: sig.content, logoUrl: sig.logoUrl, logoWidth: sig.logoWidth })}
                              className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"
                              title="Bearbeiten"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                if (!onUpdateCompanySettings || !companySettings) return;
                                if (!confirm(`Signatur "${sig.name}" wirklich löschen?`)) return;
                                const updatedSigs = signatures.filter(s => s.id !== sig.id);
                                onUpdateCompanySettings({
                                  ...companySettings,
                                  emailConfig: { ...companySettings.emailConfig!, signatures: updatedSigs }
                                });
                              }}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                              title="Löschen"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="bg-slate-50 p-2 rounded border border-slate-100 max-h-32 overflow-y-auto">
                          {sig.logoUrl && (
                            <img 
                              src={sig.logoUrl} 
                              alt="Logo" 
                              style={{ width: sig.logoWidth || 150 }}
                              className="mb-2"
                            />
                          )}
                          <pre className="text-sm text-slate-600 whitespace-pre-wrap">
                            {sig.content}
                          </pre>
                        </div>
                      </div>
                    ))}
                    
                    {/* Legacy Signatur (aus alten Settings) */}
                    {legacySignature && signatures.length === 0 && (
                      <div className="p-4 border border-slate-200 rounded-lg bg-white">
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-800">Bisherige Signatur</span>
                            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">Legacy</span>
                          </div>
                          <button
                            onClick={() => {
                              // Konvertiere Legacy-Signatur zu neuer Signatur
                              if (!onUpdateCompanySettings || !companySettings) return;
                              const newSig = { id: `sig-${Date.now()}`, name: 'Standard', content: legacySignature, isDefault: true };
                              onUpdateCompanySettings({
                                ...companySettings,
                                emailConfig: { ...companySettings.emailConfig!, signatures: [newSig], defaultSignatureId: newSig.id }
                              });
                            }}
                            className="text-xs text-brand-600 hover:underline"
                          >
                            In neue Signatur umwandeln
                          </button>
                        </div>
                        <pre className="text-sm text-slate-600 whitespace-pre-wrap bg-slate-50 p-2 rounded border border-slate-100 max-h-24 overflow-y-auto">
                          {legacySignature}
                        </pre>
                      </div>
                    )}
                  </>
                )}
              </div>
              
              {/* Neue Signatur erstellen / Bearbeiten */}
              <div className="border-t pt-4">
                <h4 className="font-medium text-slate-700 mb-3">
                  {editingSignature ? 'Signatur bearbeiten' : 'Neue Signatur erstellen'}
                </h4>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Name</label>
                    <input
                      type="text"
                      value={editingSignature?.name || ''}
                      onChange={e => setEditingSignature(prev => prev ? { ...prev, name: e.target.value } : { id: '', name: e.target.value, content: '' })}
                      placeholder="z.B. Geschäftlich, Privat, Kurz..."
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                    />
                  </div>
                  
                  {/* Logo Upload */}
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Logo (optional)</label>
                    <div className="flex items-start gap-3">
                      {editingSignature?.logoUrl ? (
                        <div className="relative">
                          <img 
                            src={editingSignature.logoUrl} 
                            alt="Signatur-Logo" 
                            style={{ width: editingSignature.logoWidth || 150 }}
                            className="border border-slate-200 rounded bg-white p-1"
                          />
                          <button
                            onClick={() => setEditingSignature(prev => prev ? { ...prev, logoUrl: undefined, logoWidth: undefined } : null)}
                            className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full hover:bg-red-600"
                            title="Logo entfernen"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center w-32 h-20 border-2 border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-brand-400 hover:bg-brand-50 transition-colors">
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              
                              // Max 500KB
                              if (file.size > 500 * 1024) {
                                alert('Logo darf maximal 500KB groß sein');
                                return;
                              }
                              
                              const reader = new FileReader();
                              reader.onload = (event) => {
                                const dataUrl = event.target?.result as string;
                                setEditingSignature(prev => prev 
                                  ? { ...prev, logoUrl: dataUrl, logoWidth: 150 } 
                                  : { id: '', name: '', content: '', logoUrl: dataUrl, logoWidth: 150 }
                                );
                              };
                              reader.readAsDataURL(file);
                            }}
                          />
                          <div className="text-center">
                            <Image className="w-6 h-6 mx-auto text-slate-400 mb-1" />
                            <span className="text-xs text-slate-500">Logo hochladen</span>
                          </div>
                        </label>
                      )}
                      
                      {editingSignature?.logoUrl && (
                        <div className="flex-1">
                          <label className="block text-xs text-slate-500 mb-1">Logo-Breite (px)</label>
                          <input
                            type="range"
                            min="50"
                            max="300"
                            value={editingSignature.logoWidth || 150}
                            onChange={e => setEditingSignature(prev => prev ? { ...prev, logoWidth: parseInt(e.target.value) } : null)}
                            className="w-full"
                          />
                          <div className="flex justify-between text-xs text-slate-400">
                            <span>50px</span>
                            <span className="font-medium text-slate-600">{editingSignature.logoWidth || 150}px</span>
                            <span>300px</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Signatur-Text</label>
                    <textarea
                      value={editingSignature?.content || ''}
                      onChange={e => setEditingSignature(prev => prev ? { ...prev, content: e.target.value } : { id: '', name: '', content: e.target.value })}
                      placeholder={`Mit freundlichen Grüßen\n\nMax Mustermann\nMusterfirma GmbH\nTel: +43 1 234567\nwww.musterfirma.at`}
                      rows={6}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 outline-none font-mono"
                    />
                  </div>
                  
                  {/* Vorschau */}
                  {(editingSignature?.content || editingSignature?.logoUrl) && (
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Vorschau</label>
                      <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                        {editingSignature?.logoUrl && (
                          <img 
                            src={editingSignature.logoUrl} 
                            alt="Logo" 
                            style={{ width: editingSignature.logoWidth || 150 }}
                            className="mb-2"
                          />
                        )}
                        <pre className="text-sm text-slate-700 whitespace-pre-wrap font-sans">
                          {editingSignature?.content}
                        </pre>
                      </div>
                    </div>
                  )}
                  
                  <div className="flex justify-end gap-2">
                    {editingSignature?.id && (
                      <button
                        onClick={() => setEditingSignature({ id: '', name: '', content: '' })}
                        className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
                      >
                        Abbrechen
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (!editingSignature?.name || !editingSignature?.content) {
                          alert('Bitte Name und Signatur-Text eingeben');
                          return;
                        }
                        if (!onUpdateCompanySettings || !companySettings) {
                          alert('Einstellungen können nicht gespeichert werden');
                          return;
                        }
                        
                        let updatedSigs: typeof signatures;
                        if (editingSignature.id) {
                          // Bestehende Signatur aktualisieren
                          updatedSigs = signatures.map(s => 
                            s.id === editingSignature.id 
                              ? { ...s, name: editingSignature.name, content: editingSignature.content, logoUrl: editingSignature.logoUrl, logoWidth: editingSignature.logoWidth }
                              : s
                          );
                        } else {
                          // Neue Signatur erstellen
                          const newSig = {
                            id: `sig-${Date.now()}`,
                            name: editingSignature.name,
                            content: editingSignature.content,
                            logoUrl: editingSignature.logoUrl,
                            logoWidth: editingSignature.logoWidth,
                            isDefault: signatures.length === 0
                          };
                          updatedSigs = [...signatures, newSig];
                        }
                        
                        onUpdateCompanySettings({
                          ...companySettings,
                          emailConfig: { ...companySettings.emailConfig!, signatures: updatedSigs }
                        });
                        
                        setEditingSignature(null);
                      }}
                      className="px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700"
                    >
                      {editingSignature?.id ? 'Speichern' : 'Signatur erstellen'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* NOTIFICATION */}
      {notification && (
        <div className={`fixed bottom-4 right-4 px-4 py-3 rounded-lg shadow-lg flex items-center z-50 ${
          notification.type === 'success' ? 'bg-green-500 text-white' : 'bg-red-500 text-white'
        }`}>
          {notification.type === 'success' ? <Check className="w-4 h-4 mr-2" /> : <AlertTriangle className="w-4 h-4 mr-2" />}
          {notification.message}
        </div>
      )}
    </div>
  );
};

export default AIInbox;
