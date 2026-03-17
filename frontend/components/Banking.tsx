
import React, { useState, useEffect, useRef } from 'react';
import { BankAccount, BankTransaction, TransactionAssignment, Invoice, CompanySettings, InvoiceStatus } from '../types';
import { ArrowUpRight, ArrowDownLeft, RefreshCw, Search, CreditCard, Building, CheckCircle, Clock, ChevronRight, Send, CheckSquare, Square, Upload, ShieldCheck, Link2, Lock, Loader2, AlertCircle, FileText, Check, X, Download, Trash2, History, Plus, Edit2, Wallet, Banknote, Eye, Printer, Sparkles, AlertTriangle, RotateCcw } from 'lucide-react';
import { checkBackendStatus, getApiUrl, authFetch, getUploadUrl } from '../services/apiService';
import { socketService } from '../services/socketService';
import { MultiMatch } from '../services/geminiService';
import { isTransactionAssigned, getTransactionsForInvoice, countAssignedTransactions, countAssignedInvoices } from '../services/assignmentHelpers';

interface BankImport {
  id: string;
  fileName: string;
  savedFile: string;
  importDate: string;
  dateFrom: string;
  dateTo: string;
  transactionCount: number;
  totalIncome: number;
  totalExpense: number;
  status: 'analyzed' | 'imported' | 'cancelled';
  description?: string; // z.B. "Auszug 12-2025"
}

interface AnalyzedTransaction {
  date: string;
  amount: number;
  counterpartyName: string;
  counterpartyIban?: string;
  description: string;
}

interface BankingProps {
  accounts: BankAccount[];
  transactions: BankTransaction[];
  invoices: Invoice[];
  outgoingInvoices?: Invoice[];
  onPayInvoice: (invoiceIds: string[], accountId: string) => void;
  onImportTransactions?: (transactions: BankTransaction[]) => void;
  onUpdateTransaction?: (transaction: BankTransaction) => void;
  onUpdateInvoice?: (invoice: Invoice) => void;
  onAddAccount?: (account: BankAccount) => void;
  onUpdateAccount?: (account: BankAccount) => void;
  onDeleteAccount?: (accountId: string) => void;
  companySettings?: CompanySettings;
  prefix?: string;
  currentUser?: { id: string; name: string; role: string };
}

const Banking: React.FC<BankingProps> = ({ 
  accounts, 
  transactions, 
  invoices, 
  outgoingInvoices = [],
  onPayInvoice, 
  onImportTransactions,
  onUpdateTransaction,
  onUpdateInvoice,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  companySettings,
  prefix = 'nexgen_',
  currentUser
}) => {
  // Helper für API URLs mit Prefix
  const appendPrefix = (url: string) => {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
  };

  const [selectedAccountId, setSelectedAccountId] = useState<string>(accounts[0]?.id || 'all');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isDraggingImport, setIsDraggingImport] = useState(false);
  const [importTargetAccountId, setImportTargetAccountId] = useState<string>('');
  const [connectStep, setConnectStep] = useState<'select' | 'loading' | 'login' | 'success' | 'error'>('select');
  const [isRealBackend, setIsRealBackend] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileProgress, setReconcileProgress] = useState({ current: 0, total: 0, matched: 0 });
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  
  // Transaction Detail Modal
  const [selectedTx, setSelectedTx] = useState<BankTransaction | null>(null);
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignSearchTerm, setAssignSearchTerm] = useState('');
  
  // Transaktions-Suche
  const [txSearchTerm, setTxSearchTerm] = useState('');
  
  // Transaktions-Filter
  const [txFilterStatus, setTxFilterStatus] = useState<'all' | 'unassigned' | 'assigned'>('all');
  const [txFilterDirection, setTxFilterDirection] = useState<'all' | 'incoming' | 'outgoing'>('all');
  
  // Mehrfach-Zuweisungen State
  const [pendingAssignments, setPendingAssignments] = useState<Array<{
    invoiceId: string;
    invoiceNumber: string;
    invoiceName: string;
    invoiceTotal: number;
    amount: number;
  }>>([]);
  const [assignAmount, setAssignAmount] = useState<number>(0);
  const [selectedInvoiceForAssign, setSelectedInvoiceForAssign] = useState<Invoice | null>(null);
  
  // Account Modal
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [newAccountData, setNewAccountData] = useState({
    name: '',
    iban: '',
    balance: 0,
    type: 'Checking' as 'Checking' | 'CreditCard' | 'Savings'
  });
  
  // Import States
  const [importStep, setImportStep] = useState<'upload' | 'analyzing' | 'preview' | 'importing' | 'done' | 'error'>('upload');
  const [importError, setImportError] = useState<string>('');
  const [analyzedTransactions, setAnalyzedTransactions] = useState<AnalyzedTransaction[]>([]);
  const [importSummary, setImportSummary] = useState<any>(null);
  const [currentImportId, setCurrentImportId] = useState<string>('');
  const [importDescription, setImportDescription] = useState<string>('');
  const [duplicatesSkipped, setDuplicatesSkipped] = useState(0);
  
  // Async Import Progress
  const [asyncImportProgress, setAsyncImportProgress] = useState<{
    isActive: boolean;
    importId: string;
    fileName: string;
    currentChunk: number;
    totalChunks: number;
    processedTransactions: number;
    status: string;
    error?: string;
    isPdf?: boolean;
  } | null>(null);
  
  // Import Historie
  const [showImportHistory, setShowImportHistory] = useState(false);
  const [importHistory, setImportHistory] = useState<BankImport[]>([]);
  const [editingImportId, setEditingImportId] = useState<string | null>(null);
  const [editingDescription, setEditingDescription] = useState('');
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState('');
  
  // Admin check
  const isAdmin = currentUser?.role === 'admin';
  
  // KI-Vorschläge
  const [aiSuggestion, setAiSuggestion] = useState<MultiMatch | null>(null);
  const [loadingAiSuggestion, setLoadingAiSuggestion] = useState(false);

  // Alle Rechnungen (ER + AR) für Zuweisung
  const allInvoices = [...invoices, ...outgoingInvoices];

  useEffect(() => {
      checkBackendStatus().then(setIsRealBackend);
      const timer = setTimeout(() => {
        if (localStorage.getItem('authToken')) {
          loadImportHistory();
        }
      }, 500);
      return () => clearTimeout(timer);
  }, []);
  
  // WebSocket-Listener für Banking Reset
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return;
    
    const handleBankingReset = (data: any) => {
      console.log('🔄 Banking Reset Event empfangen:', data);
      // Seite neu laden um alle Daten frisch zu holen
      window.location.reload();
    };
    
    socket.on('banking:reset', handleBankingReset);
    
    return () => {
      socket.off('banking:reset', handleBankingReset);
    };
  }, []);
  
  // WebSocket-Listener für PDF Progress
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return;
    
    const handlePdfProgress = (data: any) => {
      console.log('📄 PDF Progress:', data);
      setAsyncImportProgress(prev => prev ? ({
        ...prev,
        currentChunk: data.progress || 0,
        totalChunks: 100,
        status: data.status,
        processedTransactions: 0
      }) : null);
    };
    
    socket.on('pdf:progress', handlePdfProgress);
    
    return () => {
      socket.off('pdf:progress', handlePdfProgress);
    };
  }, []);
  
  // WebSocket-Listener für Async-Import
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return;
    
    const safePrefix = prefix.replace(/_$/, '');
    
    // Progress-Event
    const handleProgress = (data: any) => {
      console.log('📊 Import Progress:', data);
      setAsyncImportProgress(prev => ({
        isActive: true,
        importId: data.importId,
        fileName: prev?.fileName || '',
        currentChunk: data.chunkNumber,
        totalChunks: data.totalChunks,
        processedTransactions: data.processedTransactions,
        status: data.status,
        error: data.error
      }));
    };
    
    // Complete-Event
    const handleComplete = (data: any) => {
      console.log('✅ Import Complete:', data);
      setAsyncImportProgress(null);
      
      // Transaktionen in Preview laden
      if (data.transactions && data.transactions.length > 0) {
        // Duplikate filtern
        const newTransactions = data.transactions.filter((t: AnalyzedTransaction) => !isDuplicate(t));
        const skipped = data.transactions.length - newTransactions.length;
        
        setAnalyzedTransactions(newTransactions);
        setDuplicatesSkipped(skipped);
        setImportSummary(data.summary);
        setCurrentImportId(data.importId);
        setImportStep('preview');
        
        // Import-Historie neu laden
        loadImportHistory();
      }
    };
    
    // Error-Event
    const handleError = (data: any) => {
      console.error('❌ Import Error:', data);
      setAsyncImportProgress(null);
      setImportError(data.error || 'Import fehlgeschlagen');
      setImportStep('error');
    };
    
    // Direkte Socket-Events
    socket.on('import:progress', handleProgress);
    // Nur prefix-spezifische Events nutzen (verhindert Doppel-Aufruf)
    
    // Prefix-spezifische Events (für Broadcast)
    socket.on(`import:progress:${safePrefix}`, handleProgress);
    socket.on(`import:complete:${safePrefix}`, handleComplete);
    socket.on(`import:error:${safePrefix}`, handleError);
    
    return () => {
      socket.off('import:progress', handleProgress);
      socket.off(`import:progress:${safePrefix}`, handleProgress);
      socket.off(`import:complete:${safePrefix}`, handleComplete);
      socket.off(`import:error:${safePrefix}`, handleError);
    };
  }, [prefix, transactions]);
  
  // WebSocket-Listener für Async-Reconcile
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return;
    
    const safePrefix = prefix.replace(/_$/, '');
    
    // Progress-Event
    const handleReconcileProgress = (data: any) => {
      console.log('🔄 Reconcile Progress:', data);
      setReconcileProgress({
        current: data.processed,
        total: data.total,
        matched: data.matched
      });
    };
    
    // Complete-Event
    const handleReconcileComplete = (data: any) => {
      console.log('✅ Reconcile Complete:', data);
      setReconciling(false);
      
      // Matches verarbeiten
      if (data.matches && data.matches.length > 0) {
        processReconcileMatches(data.matches);
      }
    };
    
    // Events registrieren
    socket.on('reconcile:progress', handleReconcileProgress);
    socket.on('reconcile:complete', handleReconcileComplete);
    socket.on(`reconcile:progress:${safePrefix}`, handleReconcileProgress);
    socket.on(`reconcile:complete:${safePrefix}`, handleReconcileComplete);
    
    return () => {
      socket.off('reconcile:progress', handleReconcileProgress);
      socket.off('reconcile:complete', handleReconcileComplete);
      socket.off(`reconcile:progress:${safePrefix}`, handleReconcileProgress);
      socket.off(`reconcile:complete:${safePrefix}`, handleReconcileComplete);
    };
  }, [prefix, transactions, allInvoices]);
  
  const loadImportHistory = async () => {
    try {
      const token = localStorage.getItem('authToken');
      if (!token) return;
      const res = await fetch(appendPrefix('/api/bank-imports'), {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setImportHistory(data);
      }
    } catch (e) {
      console.error('Fehler beim Laden der Import-Historie:', e);
    }
  };
  
  // Beschriftung für Import speichern
  const handleSaveImportDescription = async (importId: string) => {
    try {
      const token = localStorage.getItem('authToken');
      if (!token) return;
      
      const res = await fetch(appendPrefix(`/api/bank-imports/${importId}`), {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ description: editingDescription })
      });
      
      if (res.ok) {
        setImportHistory(prev => prev.map(imp => 
          imp.id === importId ? { ...imp, description: editingDescription } : imp
        ));
        setEditingImportId(null);
        setEditingDescription('');
      }
    } catch (e) {
      console.error('Fehler beim Speichern der Beschreibung:', e);
    }
  };
  
  // Alle Importe löschen (nur Admin)
  const handleDeleteAllImports = async () => {
    if (deleteAllConfirmText !== 'ALLE LÖSCHEN') {
      alert('Bitte gib "ALLE LÖSCHEN" ein um zu bestätigen.');
      return;
    }
    
    try {
      const token = localStorage.getItem('authToken');
      if (!token) return;
      
      const res = await fetch(appendPrefix('/api/bank-imports/all'), {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      
      if (res.ok) {
        setImportHistory([]);
        setShowDeleteAllConfirm(false);
        setDeleteAllConfirmText('');
        alert('Alle Importe wurden gelöscht.');
      } else {
        const data = await res.json();
        alert(data.error || 'Fehler beim Löschen');
      }
    } catch (e) {
      console.error('Fehler beim Löschen aller Importe:', e);
      alert('Fehler beim Löschen');
    }
  };
  
  // Verarbeite Matches (wiederverwendbar für sync und async)
  const processReconcileMatches = (matches: any[]) => {
    let matchedCount = 0;
    
    for (const matchGroup of matches) {
      const tx = transactions.find(t => t.id === matchGroup.transactionId);
      if (!tx || !matchGroup.matches?.length) continue;
      
      // Für Sammelbuchungen: Mehrere Zuweisungen
      if (matchGroup.isBatchPayment && matchGroup.matches.length > 1) {
        const assignments: TransactionAssignment[] = matchGroup.matches.map((m: any) => ({
          invoiceId: m.invoiceId,
          invoiceNumber: m.invoiceNumber,
          amount: m.suggestedAmount,
          date: tx.date,
          isAutoAssigned: true  // Automatisch durch KI
        }));
        
        if (onUpdateTransaction) {
          onUpdateTransaction({
            ...tx,
            assignments,
            isAutoAssigned: true,  // Marker für automatische Zuweisung
            linkedInvoiceId: null as any,
            relatedInvoiceId: null as any
          });
        }
        
        // Rechnungsstatus aktualisieren - speichere Original-Status!
        if (onUpdateInvoice) {
          for (const assignment of assignments) {
            const invoice = allInvoices.find(i => i.id === assignment.invoiceId);
            if (invoice) {
              const newPaidAmount = (invoice.paidAmount || 0) + assignment.amount;
              const newStatus = newPaidAmount >= (invoice.amount || 0) 
                ? InvoiceStatus.PAID 
                : InvoiceStatus.PARTIALLY_PAID;
              
              // Speichere Original-Status NUR wenn noch nicht gesetzt (null oder undefined)
              const shouldSaveOriginal = invoice.statusBeforeAssignment == null;
              
              console.log('🔄 Zuweisung - Rechnung:', invoice.number);
              console.log('   Aktueller Status:', invoice.status);
              console.log('   statusBeforeAssignment:', invoice.statusBeforeAssignment);
              console.log('   shouldSaveOriginal:', shouldSaveOriginal);
              console.log('   Neuer Status:', newStatus);
              
              onUpdateInvoice({
                ...invoice,
                status: newStatus,
                paidAmount: newPaidAmount,
                paidDate: newStatus === InvoiceStatus.PAID ? tx.date : invoice.paidDate,
                paidVia: 'reconciliation',
                // Nur setzen wenn noch nicht vorhanden!
                statusBeforeAssignment: shouldSaveOriginal ? invoice.status : invoice.statusBeforeAssignment,
                paidAmountBeforeAssignment: shouldSaveOriginal ? (invoice.paidAmount || 0) : invoice.paidAmountBeforeAssignment
              });
            }
          }
        }
        
        matchedCount++;
      } 
      // Einzelzuweisung
      else if (matchGroup.matches.length === 1 && onUpdateTransaction) {
        const match = matchGroup.matches[0];
        const invoice = allInvoices.find(i => i.id === match.invoiceId);
        
        // Zuweisungsbetrag = suggestedAmount vom Match, nie mehr als offener Betrag
        const invoiceTotal = Number(invoice?.amount) || Number(invoice?.grossAmount) || 0;
        const alreadyPaid = Number(invoice?.paidAmount) || 0;
        const openAmount = invoiceTotal - alreadyPaid;
        const assignAmount = Math.min(Math.abs(tx.amount), openAmount > 0 ? openAmount : Math.abs(tx.amount));
        
        // Transaktion mit Assignment-Array aktualisieren (konsistent mit Sammelbuchungen)
        const assignments: TransactionAssignment[] = [{
          invoiceId: match.invoiceId,
          invoiceNumber: match.invoiceNumber || invoice?.number || '',
          amount: assignAmount,
          date: tx.date,
          isAutoAssigned: true
        }];
        
        onUpdateTransaction({
          ...tx,
          assignments,
          linkedInvoiceId: match.invoiceId,
          matchConfidence: match.confidence,
          isAutoAssigned: true
        });
        
        if (onUpdateInvoice && invoice) {
          const newPaidAmount = alreadyPaid + assignAmount;
          const newStatus = newPaidAmount >= invoiceTotal
            ? InvoiceStatus.PAID
            : InvoiceStatus.PARTIALLY_PAID;
          
          // Speichere Original-Status NUR wenn noch nicht gesetzt
          const shouldSaveOriginal = invoice.statusBeforeAssignment == null;
          
          console.log(`🔄 Einzelzuweisung - ${invoice.number}: €${assignAmount} von €${invoiceTotal} (${newPaidAmount >= invoiceTotal ? 'VOLL' : 'TEIL'})`);
          
          onUpdateInvoice({
            ...invoice,
            status: newStatus,
            paidDate: newStatus === InvoiceStatus.PAID ? tx.date : invoice.paidDate,
            paidAmount: newPaidAmount,
            paidVia: 'reconciliation',
            statusBeforeAssignment: shouldSaveOriginal ? invoice.status : invoice.statusBeforeAssignment,
            paidAmountBeforeAssignment: shouldSaveOriginal ? alreadyPaid : invoice.paidAmountBeforeAssignment
          });
        }
        
        matchedCount++;
      }
    }
    
    // Erfolgsmeldung
    setTimeout(() => {
      setReconcileProgress({ current: 0, total: 0, matched: 0 });
      if (matchedCount > 0) {
        alert(`✅ Abgleich fertig! ${matchedCount} Zuordnungen gefunden.`);
      } else {
        alert('Abgleich fertig. Keine passenden Rechnungen gefunden.');
      }
    }, 500);
    
    return matchedCount;
  };
  
  // Manueller KI-Abgleich mit Backend-API
  // ═══ NATIVER ABGLEICH: Strikt Name+Betrag, synchron ═══
  const handleManualReconcile = async () => {
    const openInvoices = allInvoices.filter(inv => 
      inv.status !== 'Bezahlt' && inv.status !== 'Entwurf' && inv.status !== 'paid'
    );
    
    if (openInvoices.length === 0) {
      alert('Keine offenen Rechnungen zum Abgleichen vorhanden.');
      return;
    }
    
    setReconciling(true);
    setReconcileProgress({ current: 0, total: openInvoices.length, matched: 0 });
    
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/banking/reconcile`), {
        method: 'POST',
        body: JSON.stringify({})
      });
      
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Backend-Fehler');
      }
      
      const result = await response.json();
      const matches = result.matches || [];
      
      console.log(`🔍 Nativer Abgleich: ${matches.length} Matches (${result.invoicesChecked} Rechnungen geprüft)`);
      
      if (matches.length > 0) {
        processReconcileMatches(matches);
        alert(`✅ ${matches.length} Zuordnungen gefunden (${result.unmatchedInvoices || 0} Rechnungen ohne Match)`);
      } else {
        alert('Keine passenden Zuordnungen gefunden. Versuche den KI-Abgleich für unsichere Fälle.');
      }
      
      setReconciling(false);
      setReconcileProgress({ current: 0, total: 0, matched: 0 });
      
    } catch (err) {
      console.error('Reconcile Fehler:', err);
      setReconciling(false);
      setReconcileProgress({ current: 0, total: 0, matched: 0 });
      alert('Fehler beim Abgleich: ' + (err as Error).message);
    }
  };

  // ═══ KI-ABGLEICH: Für übrige offene Rechnungen, async mit Fortschritt ═══
  const handleAiReconcile = async () => {
    const openInvoices = allInvoices.filter(inv => 
      inv.status !== 'Bezahlt' && inv.status !== 'Entwurf' && inv.status !== 'paid'
    );
    
    if (openInvoices.length === 0) {
      alert('Keine offenen Rechnungen für KI-Abgleich vorhanden.');
      return;
    }
    
    setReconciling(true);
    setReconcileProgress({ current: 0, total: openInvoices.length, matched: 0 });
    
    try {
      const socket = socketService.getSocket();
      const socketId = socket?.id || '';
      
      const response = await authFetch(appendPrefix(`${getApiUrl()}/banking/reconcile-ai`), {
        method: 'POST',
        body: JSON.stringify({ socketId, prefix })
      });
      
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Backend-Fehler');
      }
      
      const data = await response.json();
      console.log('🤖 KI-Abgleich gestartet:', data);
      
      if (data.status === 'completed') {
        // Alles schon nativ gelöst
        if (data.matches?.length > 0) {
          processReconcileMatches(data.matches);
        }
        setReconciling(false);
        setReconcileProgress({ current: 0, total: 0, matched: 0 });
        alert(`✅ ${data.matches?.length || 0} Zuordnungen gefunden (alle nativ)`);
      }
      // Bei 'processing': WebSocket-Events (handleReconcileComplete) verarbeiten
      
    } catch (err) {
      console.error('KI-Reconcile Fehler:', err);
      setReconciling(false);
      setReconcileProgress({ current: 0, total: 0, matched: 0 });
      alert('Fehler beim KI-Abgleich: ' + (err as Error).message);
    }
  };

  // Banking komplett zurücksetzen

  // Ausgewaehlte Transaktionen loeschen
  const handleDeleteSelectedTx = async () => {
    if (selectedTxIds.length === 0) return;
    if (!confirm(`${selectedTxIds.length} Transaktion(en) wirklich loeschen?`)) return;
    
    try {
      const token = localStorage.getItem('authToken');
      let deleted = 0;
      
      for (const txId of selectedTxIds) {
        const res = await fetch(appendPrefix(`${getApiUrl()}/bank/transactions/${txId}`), {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) deleted++;
      }
      
      setSelectedTxIds([]);
      console.log(`Deleted ${deleted}/${selectedTxIds.length} Transaktionen`);
      
      // Reload damit alles aktuell ist
      window.location.reload();
    } catch (err) {
      alert('Fehler beim Loeschen: ' + (err as Error).message);
    }
  };

  // Transaktion-Checkbox toggle
  const toggleTxSelection = (txId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedTxIds(prev => 
      prev.includes(txId) ? prev.filter(id => id !== txId) : [...prev, txId]
    );
  };

  // Alle/Keine auswaehlen
  const toggleAllTxSelection = () => {
    if (selectedTxIds.length === filteredTransactions.length) {
      setSelectedTxIds([]);
    } else {
      setSelectedTxIds(filteredTransactions.map(t => t.id));
    }
  };

  const handleBankingReset = async () => {
    if (!currentUser || currentUser.role !== 'admin') {
      alert('Nur Administratoren können das Banking zurücksetzen.');
      return;
    }
    
    setResetting(true);
    try {
      const response = await authFetch(`${getApiUrl()}/banking/reset?prefix=${prefix}`, {
        method: 'POST'
      });
      
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Fehler beim Zurücksetzen');
      }
      
      const result = await response.json();
      console.log('✅ Banking Reset:', result);
      
      // Seite neu laden um alle Daten zu aktualisieren
      alert(`Banking zurückgesetzt!\n\n• ${result.stats.transactionsDeleted} Transaktionen gelöscht\n• ${result.stats.importsDeleted} Importe gelöscht\n• ${result.stats.invoicesReset} Rechnungen auf "Offen" gesetzt`);
      window.location.reload();
      
    } catch (err) {
      console.error('Reset Fehler:', err);
      alert('Fehler: ' + (err as Error).message);
    } finally {
      setResetting(false);
      setShowResetConfirm(false);
    }
  };

  // Berechne aktuellen Saldo für ein Konto (Startsaldo + alle Transaktionen des Kontos)
  const getCalculatedBalance = (accountId: string): number => {
    const account = accounts.find(a => a.id === accountId);
    const startBalance = Number(account?.balance) || 0;
    const txSum = transactions
      .filter(t => t.accountId === accountId)
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    return startBalance + txSum;
  };

  // Gesamt-Liquidität: Alle Konten-Startsaldo + alle Transaktionen
  const totalLiquidity = accounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0) +
    transactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  
  // Filter transactions by selected account and sort by date (newest first)
  const accountTransactions = (selectedAccountId === 'all' 
    ? transactions 
    : transactions.filter(t => t.accountId === selectedAccountId)
  ).sort((a, b) => {
    // Sortiere nach Datum absteigend (neueste zuerst)
    const dateA = new Date(a.date || '1970-01-01').getTime();
    const dateB = new Date(b.date || '1970-01-01').getTime();
    return dateB - dateA;
  });

  // Filter transactions by search term
  const filteredTransactions = accountTransactions.filter(t => {
    // Status-Filter
    if (txFilterStatus === 'unassigned') {
      if (isTransactionAssigned(t)) return false;
    } else if (txFilterStatus === 'assigned') {
      if (!isTransactionAssigned(t)) return false;
    }
    
    // Richtungs-Filter
    if (txFilterDirection === 'incoming' && t.amount < 0) return false;
    if (txFilterDirection === 'outgoing' && t.amount >= 0) return false;
    
    // Suchbegriff-Filter
    if (txSearchTerm.trim()) {
      const search = txSearchTerm.toLowerCase();
      return (
        t.counterparty?.toLowerCase().includes(search) ||
        t.counterpartyName?.toLowerCase().includes(search) ||
        t.description?.toLowerCase().includes(search) ||
        t.reference?.toLowerCase().includes(search) ||
        t.counterpartyIban?.toLowerCase().includes(search) ||
        t.amount?.toString().includes(search) ||
        t.date?.toLowerCase().includes(search)
      );
    }
    
    return true;
  });

  // Pending Payments Logic
  const unpaidInvoices = allInvoices.filter(i => 
    i.status === 'Freigegeben' || i.status === 'Überfällig' || i.status === 'Teilbezahlt' || i.status === 'Offen'
  );
  const toggleInvoice = (id: string) => setSelectedInvoiceIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  const handleBatchPay = () => {
      if (selectedInvoiceIds.length > 0 && selectedAccountId && selectedAccountId !== 'all') {
          onPayInvoice(selectedInvoiceIds, selectedAccountId);
          setSelectedInvoiceIds([]);
      }
  };

  // SEPA pain.001 XML Export für Sammelüberweisungen
  const handleSepaExport = () => {
    const selectedInvs = unpaidInvoices.filter(i => selectedInvoiceIds.includes(i.id));
    if (selectedInvs.length === 0) return;
    
    // Firma-IBAN/BIC aus Settings oder ausgewähltem Konto
    const account = accounts.find(a => a.id === selectedAccountId);
    const debtorIban = (account?.iban || companySettings?.iban || '').replace(/\s/g, '');
    const debtorBic = (account?.bic || companySettings?.bic || '');
    const debtorName = companySettings?.name || 'Firma';
    
    if (!debtorIban) {
      alert('Bitte IBAN in den Firmeneinstellungen oder im Bankkonto hinterlegen.');
      return;
    }
    
    // Prüfe ob alle Rechnungen IBAN haben
    const missingIban = selectedInvs.filter(i => !i.iban);
    if (missingIban.length > 0) {
      alert(`${missingIban.length} Rechnung(en) ohne IBAN: ${missingIban.map(i => i.number || i.supplier).join(', ')}\n\nBitte IBAN in den Rechnungen ergänzen.`);
      return;
    }
    
    const msgId = `SEPA-${Date.now()}`;
    const creationDate = new Date().toISOString().replace(/\.\d+Z/, 'Z');
    const executionDate = new Date().toISOString().split('T')[0];
    const totalAmount = selectedInvs.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
    
    const escXml = (s: string) => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').substring(0, 70);
    
    const pmtInfs = selectedInvs.map((inv, idx) => {
      const creditorIban = (inv.iban || '').replace(/\s/g, '');
      const creditorBic = (inv.bic || '');
      const creditorName = escXml(inv.supplier || inv.customer || 'Empfänger');
      const amount = (Number(inv.amount) || 0).toFixed(2);
      const reference = escXml(inv.paymentReference || inv.number || `Rechnung ${inv.number}`);
      
      return `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${escXml(inv.number || `E2E-${idx}`)}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="EUR">${amount}</InstdAmt></Amt>${creditorBic ? `
        <CdtrAgt><FinInstnId><BIC>${escXml(creditorBic)}</BIC></FinInstnId></CdtrAgt>` : ''}
        <Cdtr><Nm>${creditorName}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${creditorIban}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${reference}</Ustrd></RmtInf>
      </CdtTrfTxInf>`;
    }).join('\n');
    
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${msgId}</MsgId>
      <CreDtTm>${creationDate}</CreDtTm>
      <NbOfTxs>${selectedInvs.length}</NbOfTxs>
      <CtrlSum>${totalAmount.toFixed(2)}</CtrlSum>
      <InitgPty><Nm>${escXml(debtorName)}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${msgId}-1</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>${selectedInvs.length}</NbOfTxs>
      <CtrlSum>${totalAmount.toFixed(2)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>
      <ReqdExctnDt>${executionDate}</ReqdExctnDt>
      <Dbtr><Nm>${escXml(debtorName)}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${debtorIban}</IBAN></Id></DbtrAcct>${debtorBic ? `
      <DbtrAgt><FinInstnId><BIC>${escXml(debtorBic)}</BIC></FinInstnId></DbtrAgt>` : `
      <DbtrAgt><FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId></DbtrAgt>`}
      <ChrgBr>SLEV</ChrgBr>
${pmtInfs}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>`;
    
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SEPA_Sammelueberweisung_${executionDate}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConnectBank = async () => {
      setConnectStep('loading');
      
      if (isRealBackend) {
          try {
              const token = localStorage.getItem('authToken');
              const res = await fetch(appendPrefix('/api/finapi/connect'), { 
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
              });
              const data = await res.json();
              
              if (data.success && data.webFormUrl) {
                  window.open(data.webFormUrl, '_blank');
                  setConnectStep('success');
              } else if (data.error) {
                  alert("Fehler: " + data.error);
                  setConnectStep('error');
              } else {
                  setConnectStep('error');
              }
          } catch (e) {
              console.error(e);
              setConnectStep('error');
          }
      } else {
          setTimeout(() => setConnectStep('login'), 1000);
      }
  };

  // Duplikat-Prüfung
  // Verbesserte Duplikat-Erkennung
  const isDuplicate = (newTx: AnalyzedTransaction): boolean => {
    // Normalisiere für Vergleich
    const normalizeStr = (s: string | undefined): string => 
      (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    
    const newDate = newTx.date;
    const newAmount = newTx.amount;
    const newName = normalizeStr(newTx.counterpartyName);
    const newIban = normalizeStr(newTx.counterpartyIban);
    const newDesc = normalizeStr(newTx.description);
    // Erstelle Hash aus ersten 30 Zeichen des Verwendungszwecks
    const newDescHash = newDesc.substring(0, 30);
    
    // Ermittle ob Eingang oder Ausgang
    const newIsIncome = newAmount > 0;
    
    console.log(`🔍 Duplikat-Check: ${newDate} | ${newAmount > 0 ? '+' : ''}${newAmount.toFixed(2)}€ | ${newName || newDesc.substring(0,20)}`);
    
    return transactions.some(existing => {
      // Datum muss gleich sein
      if (existing.date !== newDate) return false;
      
      // Betrag muss EXAKT gleich sein (inkl. Vorzeichen!)
      // +1000 und -1000 sind NICHT gleich!
      if (Math.abs(existing.amount - newAmount) >= 0.01) return false;
      
      // ZUSÄTZLICH: Vorzeichen muss gleich sein (Eingang vs Ausgang)
      const existingIsIncome = existing.amount > 0;
      if (existingIsIncome !== newIsIncome) {
        console.log(`   ↳ Unterschiedliches Vorzeichen: existing=${existing.amount}, new=${newAmount} → KEIN Duplikat`);
        return false;
      }
      
      const existingName = normalizeStr(existing.counterparty);
      const existingIban = normalizeStr((existing as any).counterpartyIban);
      const existingDesc = normalizeStr(existing.description);
      const existingDescHash = existingDesc.substring(0, 30);
      
      // Prüfe mehrere Kriterien für bessere Erkennung:
      
      // 1. Gleicher Name (case-insensitive) und gleicher Verwendungszweck-Start
      if (existingName && newName && existingName === newName && existingDescHash === newDescHash) {
        console.log(`   ↳ DUPLIKAT erkannt (Name + Beschreibung): ${existingName}`);
        return true;
      }
      
      // 2. Gleiche IBAN
      if (existingIban && newIban && existingIban === newIban && existingIban.length > 5) {
        console.log(`   ↳ DUPLIKAT erkannt (IBAN): ${existingIban}`);
        return true;
      }
      
      // 3. Verwendungszweck-Hash identisch (auch ohne Name-Match)
      if (existingDescHash && newDescHash && existingDescHash === newDescHash && existingDescHash.length > 10) {
        console.log(`   ↳ DUPLIKAT erkannt (Beschreibung): ${existingDescHash}`);
        return true;
      }
      
      // 4. Gleicher Name und IBAN leer (fallback für alte Logik)
      if (existingName && newName && existingName === newName && !existingIban && !newIban) {
        console.log(`   ↳ DUPLIKAT erkannt (nur Name): ${existingName}`);
        return true;
      }
      
      return false;
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!e.target.files || !e.target.files[0]) return;
      
      const file = e.target.files[0];
      setImportStep('analyzing');
      setImportError('');
      setDuplicatesSkipped(0);
      
      try {
        const isPdf = file.name.toLowerCase().endsWith('.pdf');
        
        // PDF: Immer Vision-Import verwenden
        if (isPdf) {
          console.log('📄 PDF erkannt - starte Vision-Import');
          
          const formData = new FormData();
          formData.append('file', file);
          formData.append('prefix', prefix);
          formData.append('accountId', importTargetAccountId);
          
          const socket = socketService.getSocket();
          formData.append('socketId', socket?.id || '');
          
          const token = localStorage.getItem('authToken');
          
          // Progress initialisieren
          setAsyncImportProgress({
            isActive: true,
            importId: '',
            fileName: file.name,
            currentChunk: 0,
            totalChunks: 1,
            processedTransactions: 0,
            status: 'analyzing',
            isPdf: true
          });
          
          const res = await fetch(appendPrefix('/api/analyze/import-pdf'), {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
          });
          
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || 'PDF-Import fehlgeschlagen');
          }
          
          const data = await res.json();
          console.log('📊 PDF-Import Ergebnis:', data);
          
          if (!data.transactions || data.transactions.length === 0) {
            throw new Error('Keine Transaktionen im PDF gefunden');
          }
          
          // Filter Duplikate
          const newTransactions = data.transactions.filter((t: AnalyzedTransaction) => !isDuplicate(t));
          const skipped = data.transactions.length - newTransactions.length;
          
          setAnalyzedTransactions(newTransactions);
          setDuplicatesSkipped(skipped);
          setImportSummary(data.summary);
          setCurrentImportId(data.importId);
          setAsyncImportProgress(null);
          setImportStep('preview');
          return;
        }
        
        // Bei CSV: Zeilenanzahl prüfen
        let useAsyncImport = false;
        let lineCount = 0;
        
        if (file.name.toLowerCase().endsWith('.csv') || file.name.toLowerCase().endsWith('.txt')) {
          const text = await file.text();
          lineCount = text.split('\n').filter(l => l.trim()).length - 1;
          useAsyncImport = true;
        } else if (file.name.toLowerCase().match(/\.xlsx?$/)) {
          useAsyncImport = true;
        }
        
        const formData = new FormData();
        formData.append('file', file);
        formData.append('type', 'transactions');
        formData.append('prefix', prefix);
        
        const token = localStorage.getItem('authToken');
        
        // Bei großen CSVs: Async-Import verwenden
        if (useAsyncImport) {
          // Socket-ID holen
          const socket = socketService.getSocket();
          const socketId = socket?.id || '';
          formData.append('socketId', socketId);
          
          // Async-Import starten
          const res = await fetch(appendPrefix('/api/analyze/import-async'), {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
          });
          
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || 'Async-Import fehlgeschlagen');
          }
          
          const data = await res.json();
          console.log('📊 Async-Import Ergebnis:', data);
          
          // Nativer Parser liefert Transaktionen direkt → Vorschau anzeigen
          if (data.transactions && data.transactions.length > 0) {
            const newTransactions = data.transactions.filter((t: AnalyzedTransaction) => !isDuplicate(t));
            const skipped = data.transactions.length - newTransactions.length;
            
            setAnalyzedTransactions(newTransactions);
            setDuplicatesSkipped(skipped);
            setImportSummary(data.summary || {
              totalCount: newTransactions.length,
              originalCount: data.transactions.length
            });
            setCurrentImportId(data.importId || '');
            setImportStep('preview');
            loadImportHistory();
            return;
          }
          
          // Fallback: Progress-State für chunked import
          setAsyncImportProgress({
            isActive: true,
            importId: data.importId,
            fileName: file.name,
            currentChunk: 0,
            totalChunks: data.totalChunks,
            processedTransactions: 0,
            status: 'started'
          });
          
          // Modal offen lassen, Progress wird per WebSocket aktualisiert
          return;
        }
        
        // Kleine CSVs: Synchroner Import (wie bisher)
        const res = await fetch(appendPrefix('/api/analyze/import'), {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });
        
        if (!res.ok) throw new Error('Import-Analyse fehlgeschlagen');
        
        const data = await res.json();
        
        if (data.analysis?.parseError) {
          throw new Error('KI konnte die Datei nicht analysieren');
        }
        
        if (!data.analysis?.transactions || data.analysis.transactions.length === 0) {
          throw new Error('Keine Transaktionen in der Datei gefunden');
        }
        
        // Filter Duplikate
        const newTransactions = data.analysis.transactions.filter((t: AnalyzedTransaction) => !isDuplicate(t));
        const skipped = data.analysis.transactions.length - newTransactions.length;
        
        setAnalyzedTransactions(newTransactions);
        setDuplicatesSkipped(skipped);
        setImportSummary({
          ...data.analysis.summary,
          totalCount: newTransactions.length,
          originalCount: data.analysis.transactions.length
        });
        setCurrentImportId(data.analysis.importId || '');
        setImportStep('preview');
        loadImportHistory();
        
      } catch (err: any) {
        console.error('Import-Fehler:', err);
        setImportError(err.message || 'Unbekannter Fehler');
        setImportStep('error');
      }
  };
  
  const handleConfirmImport = async () => {
    if (!onImportTransactions || analyzedTransactions.length === 0) return;
    
    // Prüfe ob Zielkonto ausgewählt
    if (!importTargetAccountId) {
      alert('Bitte wähle ein Zielkonto für den Import aus.');
      return;
    }
    
    setImportStep('importing');
    
    try {
      const targetAccountId = importTargetAccountId;
      const token = localStorage.getItem('authToken');
      
      const newTxs: BankTransaction[] = analyzedTransactions.map((t, idx) => ({
        id: `imp-${Date.now()}-${idx}`,
        accountId: targetAccountId,
        date: t.date,
        amount: t.amount,
        description: t.description,
        counterparty: t.counterpartyName,
        counterpartyIban: t.counterpartyIban,
        status: 'Booked' as const
      }));
      
      // Alle Transaktionen in einem Bulk-Request speichern
      const bulkResponse = await fetch(appendPrefix(`${getApiUrl()}/bank/transactions/bulk`), {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ transactions: newTxs })
      });

      if (!bulkResponse.ok) {
        throw new Error('Bulk-Import fehlgeschlagen');
      }

      const bulkResult = await bulkResponse.json();
      console.log(`\u2705 ${bulkResult.count} Transaktionen importiert`);
      
      if (currentImportId) {
        await fetch(appendPrefix(`/api/bank-imports/${currentImportId}`), {
          method: 'PUT',
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ status: 'imported', description: importDescription || undefined })
        });
      }
      
      setImportStep('done');
      loadImportHistory();
      
      setTimeout(() => {
        setIsImportModalOpen(false);
        resetImportState();
      }, 2000);
      
    } catch (err: any) {
      setImportError(err.message || 'Import fehlgeschlagen');
      setImportStep('error');
    }
  };
  
  const resetImportState = () => {
    setImportStep('upload');
    setImportError('');
    setAnalyzedTransactions([]);
    setImportSummary(null);
    setCurrentImportId('');
    setDuplicatesSkipped(0);
    setImportDescription('');
  };
  
  const handleCancelImport = async () => {
    if (currentImportId) {
      const token = localStorage.getItem('authToken');
      await fetch(appendPrefix(`/api/bank-imports/${currentImportId}`), {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: 'cancelled' })
      });
      loadImportHistory();
    }
    setIsImportModalOpen(false);
    resetImportState();
  };
  
  const handleDownloadImport = async (imp: BankImport) => {
    const token = localStorage.getItem('authToken');
    const res = await fetch(appendPrefix(`/api/bank-imports/${imp.id}/download`), {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = imp.fileName;
      a.click();
      URL.revokeObjectURL(url);
    }
  };
  
  const handleDeleteImport = async (imp: BankImport) => {
    if (!confirm(`Import "${imp.fileName}" wirklich löschen?`)) return;
    
    const token = localStorage.getItem('authToken');
    await fetch(appendPrefix(`/api/bank-imports/${imp.id}`), {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    loadImportHistory();
  };

  // Helper to find linked invoice
  const getLinkedInvoice = (tx: BankTransaction) => {
      return allInvoices.find(i => i.id === tx.linkedInvoiceId || i.id === tx.relatedInvoiceId);
  };
  
  // Berechne bereits zugewiesenen Betrag einer Transaktion
  const getAssignedAmount = (tx: BankTransaction): number => {
    if (!tx.assignments || tx.assignments.length === 0) {
      // Legacy: einzelne Zuweisung
      if (tx.linkedInvoiceId || tx.relatedInvoiceId) {
        return Math.abs(tx.amount);
      }
      return 0;
    }
    return tx.assignments.reduce((sum, a) => sum + a.amount, 0);
  };
  
  // Berechne Restbetrag einer Transaktion
  const getUnassignedAmount = (tx: BankTransaction): number => {
    return Math.abs(tx.amount) - getAssignedAmount(tx);
  };
  
  // Berechne bereits bezahlten Betrag einer Rechnung (aus allen Transaktionen)
  const getInvoicePaidAmount = (invoiceId: string): number => {
    let total = 0;
    transactions.forEach(tx => {
      // Legacy Zuweisung
      if (tx.linkedInvoiceId === invoiceId || tx.relatedInvoiceId === invoiceId) {
        if (!tx.assignments || tx.assignments.length === 0) {
          total += Math.abs(tx.amount);
        }
      }
      // Neue Mehrfach-Zuweisungen
      if (tx.assignments) {
        tx.assignments.forEach(a => {
          if (a.invoiceId === invoiceId) {
            total += a.amount;
          }
        });
      }
    });
    return total;
  };
  
  // Berechne offenen Betrag einer Rechnung
  const getInvoiceOpenAmount = (invoice: Invoice): number => {
    const paid = getInvoicePaidAmount(invoice.id);
    return Math.max(0, (invoice.amount || 0) - paid);
  };
  
  // Initialisiere pending assignments wenn Transaktion ausgewählt wird
  const openTransactionDetail = (tx: BankTransaction) => {
    setSelectedTx(tx);
    // Lade existierende Zuweisungen
    if (tx.assignments && tx.assignments.length > 0) {
      setPendingAssignments(tx.assignments.map(a => {
        const inv = allInvoices.find(i => i.id === a.invoiceId);
        return {
          invoiceId: a.invoiceId,
          invoiceNumber: a.invoiceNumber || inv?.number || 'Unbekannt',
          invoiceName: inv?.supplier || inv?.customer || '',
          invoiceTotal: inv?.amount || 0,
          amount: a.amount
        };
      }));
      setAiSuggestion(null);
    } else if (tx.linkedInvoiceId || tx.relatedInvoiceId) {
      // Legacy: konvertiere einzelne Zuweisung
      const inv = getLinkedInvoice(tx);
      if (inv) {
        setPendingAssignments([{
          invoiceId: inv.id,
          invoiceNumber: inv.number,
          invoiceName: inv.supplier || inv.customer || '',
          invoiceTotal: inv.amount || 0,
          amount: Math.abs(tx.amount)
        }]);
      } else {
        setPendingAssignments([]);
      }
      setAiSuggestion(null);
    } else {
      setPendingAssignments([]);
      setAiSuggestion(null);
      // Lade KI-Vorschläge für unzugewiesene Transaktionen
      loadAiSuggestions(tx);
    }
  };
  
  // Lade KI-Vorschläge für eine Transaktion (Backend-API)
  const loadAiSuggestions = async (tx: BankTransaction) => {
    setLoadingAiSuggestion(true);
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/banking/reconcile`), {
        method: 'POST',
        body: JSON.stringify({
          transactionIds: [tx.id]
        })
      });
      
      if (response.ok) {
        const result = await response.json();
        if (result.matches && result.matches.length > 0) {
          const matchGroup = result.matches[0];
          // Konvertiere zu MultiMatch Format
          const suggestion: MultiMatch = {
            transactionId: matchGroup.transactionId,
            matches: matchGroup.matches || [],
            isBatchPayment: matchGroup.isBatchPayment || matchGroup.matches?.length > 1,
            totalMatched: matchGroup.matches?.reduce((s: number, m: any) => s + (m.suggestedAmount || 0), 0) || 0,
            transactionAmount: Math.abs(tx.amount),
            difference: Math.abs(tx.amount) - (matchGroup.matches?.reduce((s: number, m: any) => s + (m.suggestedAmount || 0), 0) || 0)
          };
          setAiSuggestion(suggestion);
        }
      }
    } catch (e) {
      console.error('KI-Vorschläge Fehler:', e);
    }
    setLoadingAiSuggestion(false);
  };
  
  // Übernehme KI-Vorschläge
  const applyAiSuggestions = () => {
    if (!aiSuggestion || !selectedTx) return;
    
    const newAssignments = aiSuggestion.matches.map(m => {
      const inv = allInvoices.find(i => i.id === m.invoiceId);
      return {
        invoiceId: m.invoiceId,
        invoiceNumber: m.invoiceNumber || inv?.number || 'Unbekannt',
        invoiceName: inv?.supplier || inv?.customer || '',
        invoiceTotal: inv?.amount || 0,
        amount: m.suggestedAmount
      };
    });
    
    setPendingAssignments(newAssignments);
    setAiSuggestion(null);
  };
  
  // Öffne Zuweisungs-Modal mit vorgeschlagenem Betrag
  const openAssignModal = () => {
    if (!selectedTx) return;
    const remaining = Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0);
    setAssignAmount(Math.max(0, remaining));
    setSelectedInvoiceForAssign(null);
    setAssignSearchTerm('');
    setShowAssignModal(true);
  };
  
  // Füge Zuweisung zur pending Liste hinzu
  const addPendingAssignment = () => {
    if (!selectedInvoiceForAssign || assignAmount <= 0) return;
    
    // Prüfe ob diese Rechnung schon zugewiesen ist
    const existing = pendingAssignments.find(a => a.invoiceId === selectedInvoiceForAssign.id);
    if (existing) {
      // Addiere zum bestehenden Betrag
      setPendingAssignments(prev => prev.map(a => 
        a.invoiceId === selectedInvoiceForAssign.id 
          ? { ...a, amount: a.amount + assignAmount }
          : a
      ));
    } else {
      setPendingAssignments(prev => [...prev, {
        invoiceId: selectedInvoiceForAssign.id,
        invoiceNumber: selectedInvoiceForAssign.number,
        invoiceName: selectedInvoiceForAssign.supplier || selectedInvoiceForAssign.customer || '',
        invoiceTotal: selectedInvoiceForAssign.amount || 0,
        amount: assignAmount
      }]);
    }
    
    setShowAssignModal(false);
    setSelectedInvoiceForAssign(null);
    setAssignAmount(0);
  };
  
  // Entferne eine Zuweisung aus der pending Liste
  const removePendingAssignment = (invoiceId: string) => {
    setPendingAssignments(prev => prev.filter(a => a.invoiceId !== invoiceId));
  };
  
  // Speichere alle Zuweisungen
  const saveAssignments = () => {
    if (!selectedTx || !onUpdateTransaction) return;
    
    console.log('💾 saveAssignments aufgerufen');
    console.log('   selectedTx.id:', selectedTx.id);
    console.log('   selectedTx.linkedInvoiceId:', selectedTx.linkedInvoiceId);
    console.log('   selectedTx.assignments:', selectedTx.assignments);
    console.log('   pendingAssignments:', pendingAssignments);
    
    // Erstelle assignments Array
    const assignments: TransactionAssignment[] = pendingAssignments.map(a => ({
      invoiceId: a.invoiceId,
      invoiceNumber: a.invoiceNumber,
      amount: a.amount,
      date: selectedTx.date
    }));
    
    // Update Transaktion - WICHTIG: null statt undefined für JSON-Speicherung!
    const updatedTx: BankTransaction = {
      ...selectedTx,
      assignments: assignments.length > 0 ? assignments : [],
      // Entferne legacy Felder wenn wir neue Zuweisungen haben
      linkedInvoiceId: null as any,
      relatedInvoiceId: null as any,
      // Entferne Auto-Marker wenn manuell geändert
      isAutoAssigned: assignments.length > 0 ? selectedTx.isAutoAssigned : false
    };
    onUpdateTransaction(updatedTx);
    setSelectedTx(updatedTx);
    
    // Berechne alte und neue Assignment IDs für den Vergleich
    const oldAssignmentIds = selectedTx.assignments?.map(a => a.invoiceId) || 
      (selectedTx.linkedInvoiceId ? [selectedTx.linkedInvoiceId] : []);
    const newAssignmentIds = pendingAssignments.map(a => a.invoiceId);
    
    console.log('   oldAssignmentIds:', oldAssignmentIds);
    console.log('   newAssignmentIds:', newAssignmentIds);
    
    // Update Rechnungsstatus
    if (onUpdateInvoice) {
      pendingAssignments.forEach(a => {
        const invoice = allInvoices.find(i => i.id === a.invoiceId);
        if (invoice) {
          const totalPaid = getInvoicePaidAmount(invoice.id) - 
            // Subtrahiere alte Zuweisungen dieser Transaktion
            (selectedTx.assignments?.find(old => old.invoiceId === invoice.id)?.amount || 0) +
            // Addiere neue Zuweisung
            a.amount;
          
          const invoiceAmount = invoice.amount || 0;
          let newStatus: InvoiceStatus;
          
          if (totalPaid >= invoiceAmount) {
            newStatus = InvoiceStatus.PAID;
          } else if (totalPaid > 0) {
            newStatus = InvoiceStatus.PARTIALLY_PAID;
          } else {
            newStatus = InvoiceStatus.APPROVED;
          }
          
          // Speichere Original-Status NUR wenn noch nicht gesetzt (null oder undefined)
          const shouldSaveOriginal = invoice.statusBeforeAssignment == null;
          
          onUpdateInvoice({
            ...invoice,
            status: newStatus,
            paidAmount: totalPaid,
            paidDate: totalPaid >= invoiceAmount ? selectedTx.date : invoice.paidDate,
            paidVia: 'reconciliation',
            // Nur setzen wenn noch nicht vorhanden!
            statusBeforeAssignment: shouldSaveOriginal ? invoice.status : invoice.statusBeforeAssignment,
            paidAmountBeforeAssignment: shouldSaveOriginal ? (invoice.paidAmount || 0) : invoice.paidAmountBeforeAssignment
          });
        }
      });
      
      // Prüfe ob Rechnungen entfernt wurden und setze deren Status zurück
      oldAssignmentIds.forEach(oldId => {
        console.log('   Prüfe oldId:', oldId, 'in newAssignmentIds:', newAssignmentIds.includes(oldId));
        if (!newAssignmentIds.includes(oldId)) {
          const invoice = allInvoices.find(i => i.id === oldId);
          console.log('   → Rechnung gefunden:', invoice?.number);
          if (invoice) {
            // Berechne verbleibenden bezahlten Betrag ohne diese Transaktion
            const removedAmount = selectedTx.assignments?.find(a => a.invoiceId === oldId)?.amount || Math.abs(selectedTx.amount);
            const remainingPaid = getInvoicePaidAmount(oldId) - removedAmount;
            
            // Wenn keine Zuweisungen mehr übrig sind, stelle Original-Status wieder her
            if (remainingPaid <= 0) {
              // Prüfe ob es noch andere Transaktionen gibt die zu dieser Rechnung zugewiesen sind
              const otherAssignments = transactions.filter(t => 
                t.id !== selectedTx.id && (
                  t.linkedInvoiceId === oldId || 
                  t.assignments?.some(a => a.invoiceId === oldId)
                )
              );
              
              if (otherAssignments.length === 0) {
                // Stelle Original-Status wieder her
                console.log('🔓 Auflösen - Rechnung:', invoice.number);
                console.log('   Aktueller Status:', invoice.status);
                console.log('   statusBeforeAssignment:', invoice.statusBeforeAssignment);
                console.log('   Stelle wieder her auf:', invoice.statusBeforeAssignment || InvoiceStatus.APPROVED);
                
                onUpdateInvoice({
                  ...invoice,
                  status: invoice.statusBeforeAssignment || InvoiceStatus.APPROVED,
                  paidAmount: invoice.paidAmountBeforeAssignment ?? 0,
                  paidDate: null as any,
                  // Lösche die Backup-Felder - WICHTIG: null statt undefined!
                  statusBeforeAssignment: null as any,
                  paidAmountBeforeAssignment: null as any
                });
              } else {
                // Es gibt noch andere Zuweisungen - berechne neuen Status
                let newStatus: InvoiceStatus;
                if (remainingPaid >= (invoice.amount || 0)) {
                  newStatus = InvoiceStatus.PAID;
                } else if (remainingPaid > 0) {
                  newStatus = InvoiceStatus.PARTIALLY_PAID;
                } else {
                  newStatus = invoice.statusBeforeAssignment || InvoiceStatus.APPROVED;
                }
                
                onUpdateInvoice({
                  ...invoice,
                  status: newStatus,
                  paidAmount: remainingPaid > 0 ? remainingPaid : (invoice.paidAmountBeforeAssignment ?? 0),
                  paidDate: newStatus === InvoiceStatus.PAID ? invoice.paidDate : null as any
                });
              }
            } else {
              // Es gibt noch andere Zahlungen
              let newStatus: InvoiceStatus;
              if (remainingPaid >= (invoice.amount || 0)) {
                newStatus = InvoiceStatus.PAID;
              } else {
                newStatus = InvoiceStatus.PARTIALLY_PAID;
              }
              
              onUpdateInvoice({
                ...invoice,
                status: newStatus,
                paidAmount: remainingPaid,
                paidDate: newStatus === InvoiceStatus.PAID ? invoice.paidDate : null as any
              });
            }
          }
        }
      });
    }
  };
  
  // Schließe Detail-Modal und reset State
  const closeTransactionDetail = () => {
    setSelectedTx(null);
    setPendingAssignments([]);
  };
  
  // PDF-Druck der Kontoumsätze
  const handlePrintTransactions = () => {
    const jsPDF = (window as any).jspdf?.jsPDF;
    if (!jsPDF) {
      alert('PDF-Bibliothek nicht geladen');
      return;
    }
    
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let y = 20;
    
    // Titel
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('Kontoumsätze', 14, y);
    
    // Kontoinfo
    const account = accounts.find(a => a.id === selectedAccountId);
    if (account) {
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      y += 8;
      doc.text(`Konto: ${account.name}`, 14, y);
      y += 5;
      doc.text(`IBAN: ${account.iban}`, 14, y);
    }
    
    // Datum
    y += 5;
    doc.setFontSize(9);
    doc.text(`Erstellt: ${new Date().toLocaleDateString('de-DE')}`, 14, y);
    
    // Zusammenfassung
    y += 10;
    const assigned = filteredTransactions.filter(t => t.linkedInvoiceId || (t.assignments && t.assignments.length > 0));
    const unassigned = filteredTransactions.filter(t => !t.linkedInvoiceId && (!t.assignments || t.assignments.length === 0));
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Gesamt: ${filteredTransactions.length} Umsätze`, 14, y);
    doc.setTextColor(0, 128, 0);
    doc.text(`Zugewiesen: ${assigned.length}`, 80, y);
    doc.setTextColor(200, 100, 0);
    doc.text(`Offen: ${unassigned.length}`, 130, y);
    doc.setTextColor(0, 0, 0);
    
    // Tabellen-Header
    y += 12;
    doc.setFillColor(240, 240, 240);
    doc.rect(14, y - 4, pageWidth - 28, 8, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text('Datum', 16, y);
    doc.text('Gegenpartei', 38, y);
    doc.text('Beschreibung', 85, y);
    doc.text('Betrag', 145, y);
    doc.text('Zugewiesen', 170, y);
    
    // Transaktionen
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    
    for (const tx of filteredTransactions) {
      if (y > pageHeight - 20) {
        doc.addPage();
        y = 20;
        // Header wiederholen
        doc.setFillColor(240, 240, 240);
        doc.rect(14, y - 4, pageWidth - 28, 8, 'F');
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.text('Datum', 16, y);
        doc.text('Gegenpartei', 38, y);
        doc.text('Beschreibung', 85, y);
        doc.text('Betrag', 145, y);
        doc.text('Zugewiesen', 170, y);
        y += 8;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
      }
      
      // Zuweisungs-Info ermitteln
      let assignInfo = '—';
      let isAssigned = false;
      
      if (tx.assignments && tx.assignments.length > 0) {
        assignInfo = tx.assignments.map(a => a.invoiceNumber || a.invoiceId.substring(0, 8)).join(', ');
        isAssigned = true;
      } else if (tx.linkedInvoiceId) {
        const inv = allInvoices.find(i => i.id === tx.linkedInvoiceId);
        assignInfo = inv?.number || tx.linkedInvoiceId.substring(0, 8);
        isAssigned = true;
      }
      
      // Zeile zeichnen
      doc.text(tx.date, 16, y);
      doc.text((tx.counterparty || '-').substring(0, 25), 38, y);
      doc.text((tx.description || '-').substring(0, 35), 85, y);
      
      // Betrag mit Farbe
      const amountStr = tx.amount.toLocaleString('de-DE', { minimumFractionDigits: 2 }) + ' €';
      if (tx.amount > 0) {
        doc.setTextColor(0, 128, 0);
      } else {
        doc.setTextColor(0, 0, 0);
      }
      doc.text(amountStr, 145, y);
      doc.setTextColor(0, 0, 0);
      
      // Zuweisungsstatus
      if (isAssigned) {
        doc.setTextColor(0, 128, 0);
        doc.text('[x] ' + assignInfo.substring(0, 15), 170, y);
      } else {
        doc.setTextColor(200, 100, 0);
        doc.text('[ ] Offen', 170, y);
      }
      doc.setTextColor(0, 0, 0);
      
      y += 6;
    }
    
    // Summen am Ende
    y += 5;
    if (y > pageHeight - 30) {
      doc.addPage();
      y = 20;
    }
    
    doc.setDrawColor(200, 200, 200);
    doc.line(14, y, pageWidth - 14, y);
    y += 8;
    
    const totalIn = filteredTransactions.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const totalOut = filteredTransactions.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0);
    
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 128, 0);
    doc.text(`Eingänge: +${totalIn.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`, 14, y);
    doc.setTextColor(0, 0, 0);
    doc.text(`Ausgänge: ${totalOut.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`, 80, y);
    doc.setFont('helvetica', 'bold');
    doc.text(`Saldo: ${(totalIn + totalOut).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`, 145, y);
    
    // PDF öffnen
    const pdfBlob = doc.output('blob');
    const url = URL.createObjectURL(pdfBlob);
    window.open(url, '_blank');
  };
  
  // Konto hinzufügen/bearbeiten
  const handleSaveAccount = () => {
    if (!newAccountData.name || !newAccountData.iban) {
      alert('Name und IBAN sind erforderlich');
      return;
    }
    
    const account: BankAccount = {
      id: editingAccount?.id || `acc-${Date.now()}`,
      name: newAccountData.name,
      iban: newAccountData.iban,
      balance: newAccountData.balance,
      currency: 'EUR',
      type: newAccountData.type
    };
    
    if (editingAccount && onUpdateAccount) {
      onUpdateAccount(account);
    } else if (onAddAccount) {
      onAddAccount(account);
    }
    
    setShowAccountModal(false);
    setEditingAccount(null);
    setNewAccountData({ name: '', iban: '', balance: 0, type: 'Checking' });
  };
  
  const openEditAccount = (account: BankAccount) => {
    setEditingAccount(account);
    setNewAccountData({
      name: account.name,
      iban: account.iban,
      balance: account.balance,
      type: account.type
    });
    setShowAccountModal(true);
  };
  
  // Filtere Rechnungen für Zuweisung - nach Transaktionsrichtung!
  // Ausgaben (negativ) = Eingangsrechnungen (ER)
  // Einnahmen (positiv) = Ausgangsrechnungen (AR)
  const getInvoicesForAssign = () => {
    if (!selectedTx) return [];
    
    const isExpense = selectedTx.amount < 0;
    const relevantInvoices = isExpense ? invoices : outgoingInvoices;
    
    if (!assignSearchTerm) return relevantInvoices;
    
    const searchLower = assignSearchTerm.toLowerCase();
    return relevantInvoices.filter(inv => 
      inv.number?.toLowerCase().includes(searchLower) ||
      inv.supplier?.toLowerCase().includes(searchLower) ||
      inv.customer?.toLowerCase().includes(searchLower) ||
      inv.amount?.toString().includes(searchLower)
    );
  };
  
  const filteredInvoicesForAssign = getInvoicesForAssign();

  return (
    <div className="space-y-6 animate-fade-in relative">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Banking & Finanzen</h1>
          <p className="text-sm text-slate-500">Finanzstatus, Zahlungsverkehr und Bankabgleich</p>
        </div>
        <div className="flex space-x-3 items-center">
          {reconciling && (
            <div className="flex items-center gap-3 bg-brand-50 px-4 py-2 rounded-lg border border-brand-200">
              <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
              <div className="text-sm min-w-[200px]">
                <p className="text-brand-700 font-medium">
                  {reconcileProgress.total > 0 
                    ? `${reconcileProgress.current}/${reconcileProgress.total} Rechnungen geprüft`
                    : 'Starte Abgleich...'
                  }
                </p>
                <div className="w-full h-2 bg-brand-200 rounded-full mt-1.5 overflow-hidden">
                  <div 
                    className="h-full bg-brand-600 rounded-full transition-all duration-300"
                    style={{ width: `${reconcileProgress.total > 0 ? (reconcileProgress.current / reconcileProgress.total) * 100 : 0}%` }}
                  />
                </div>
                {reconcileProgress.matched > 0 && (
                  <p className="text-xs text-green-600 font-medium mt-1">
                    ✓ {reconcileProgress.matched} Zuordnungen gefunden
                  </p>
                )}
              </div>
            </div>
          )}
          <button 
            onClick={handleManualReconcile}
            disabled={reconciling}
            className="bg-white text-slate-600 border border-slate-200 px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 flex items-center disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${reconciling ? 'animate-spin' : ''}`} /> Abgleichen
          </button>
          <button 
            onClick={handleAiReconcile}
            disabled={reconciling}
            className="bg-purple-50 text-purple-700 border border-purple-200 px-3 py-2 rounded-lg text-sm font-medium hover:bg-purple-100 flex items-center disabled:opacity-50"
            title="KI-gestützter Abgleich für Rechnungen ohne exakte Übereinstimmung"
          >
            <Sparkles className={`w-4 h-4 mr-2`} /> KI-Abgleich
          </button>
          <button onClick={() => setIsImportModalOpen(true)} className="bg-white text-slate-600 border border-slate-200 px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 flex items-center">
            <Upload className="w-4 h-4 mr-2" /> CSV Import
          </button>
          <button 
            onClick={handlePrintTransactions}
            className="bg-white text-slate-600 border border-slate-200 px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 flex items-center"
            title="Kontoumsätze als PDF drucken"
          >
            <Printer className="w-4 h-4 mr-2" /> Drucken
          </button>
          {currentUser?.role === 'admin' && (
            <button 
              onClick={() => setShowResetConfirm(true)} 
              className="bg-white text-red-600 border border-red-200 px-3 py-2 rounded-lg text-sm font-medium hover:bg-red-50 flex items-center"
              title="Banking komplett zurücksetzen"
            >
              <RotateCcw className="w-4 h-4 mr-2" /> Zurücksetzen
            </button>
          )}
          <div className="bg-white px-4 py-2 rounded-lg border border-slate-200 shadow-sm flex items-center">
            <span className="text-xs text-slate-500 mr-2">Gesamt:</span>
            <span className={`font-bold text-lg ${totalLiquidity >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              € {totalLiquidity.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Konten-Auswahl (wie sevDesk) */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-slate-800 flex items-center">
            <Wallet className="w-5 h-5 mr-2 text-brand-600" /> Bankkonten
          </h3>
          <button 
            onClick={() => { setEditingAccount(null); setNewAccountData({ name: '', iban: '', balance: 0, type: 'Checking' }); setShowAccountModal(true); }}
            className="text-sm text-brand-600 hover:text-brand-700 flex items-center"
          >
            <Plus className="w-4 h-4 mr-1" /> Konto hinzufügen
          </button>
        </div>
        
        <div className="flex gap-3 overflow-x-auto pb-2">
          {/* Alle Konten Tab */}
          <button
            onClick={() => setSelectedAccountId('all')}
            className={`flex-shrink-0 px-4 py-3 rounded-lg border-2 transition-all ${
              selectedAccountId === 'all' 
                ? 'border-brand-500 bg-brand-50 text-brand-700' 
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <Banknote className="w-5 h-5" />
              <div className="text-left">
                <p className="font-medium text-sm">Alle Konten</p>
                <p className="text-xs opacity-75">{transactions.length} Transaktionen</p>
              </div>
            </div>
          </button>
          
          {/* Einzelne Konten */}
          {accounts.map(account => (
            <button
              key={account.id}
              onClick={() => setSelectedAccountId(account.id)}
              className={`flex-shrink-0 px-4 py-3 rounded-lg border-2 transition-all min-w-[200px] ${
                selectedAccountId === account.id 
                  ? 'border-brand-500 bg-brand-50 text-brand-700' 
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {account.type === 'CreditCard' ? <CreditCard className="w-5 h-5" /> : <Building className="w-5 h-5" />}
                  <div className="text-left">
                    <p className="font-medium text-sm">{account.name}</p>
                    <p className="text-xs font-mono opacity-75">{account.iban?.slice(-8)}</p>
                  </div>
                </div>
                <div className="text-right">
                  {(() => {
                    const calculatedBalance = getCalculatedBalance(account.id);
                    return (
                      <p className={`font-bold ${calculatedBalance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        € {calculatedBalance.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                      </p>
                    );
                  })()}
                  <div className="flex gap-1 justify-end">
                    <button 
                      onClick={(e) => { e.stopPropagation(); openEditAccount(account); }}
                      className="text-xs text-slate-400 hover:text-brand-600"
                      title="Bearbeiten"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                    <button 
                      onClick={(e) => { 
                        e.stopPropagation(); 
                        if (confirm(`Konto "${account.name}" wirklich löschen?`)) {
                          if (onDeleteAccount) {
                            onDeleteAccount(account.id);
                            if (selectedAccountId === account.id) {
                              setSelectedAccountId('all');
                            }
                          }
                        }
                      }}
                      className="text-xs text-slate-400 hover:text-red-600"
                      title="Löschen"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            </button>
          ))}
          
          {/* FinAPI verbinden */}
          <button
            onClick={() => { setConnectStep('select'); setIsConnectModalOpen(true); }}
            className="flex-shrink-0 px-4 py-3 rounded-lg border-2 border-dashed border-slate-300 text-slate-400 hover:border-brand-400 hover:text-brand-500 hover:bg-brand-50 transition-all"
          >
            <div className="flex items-center gap-2">
              <Link2 className="w-5 h-5" />
              <div className="text-left">
                <p className="font-medium text-sm">Bank verbinden</p>
                <p className="text-xs">FinAPI / PSD2</p>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Cashflow-Übersicht */}
      {(() => {
        const filteredTx = selectedAccountId === 'all'
          ? transactions
          : transactions.filter(t => t.accountId === selectedAccountId);
        
        const totalIncome = filteredTx
          .filter(t => t.amount > 0)
          .reduce((sum, t) => sum + t.amount, 0);
        
        const totalExpense = filteredTx
          .filter(t => t.amount < 0)
          .reduce((sum, t) => sum + Math.abs(t.amount), 0);
        
        const netCashflow = totalIncome - totalExpense;
        
        return (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium uppercase">Einnahmen</p>
                  <p className="text-xl font-bold text-green-600 mt-1">
                    + € {totalIncome.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
                  <ArrowDownLeft className="w-5 h-5 text-green-600" />
                </div>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                {filteredTx.filter(t => t.amount > 0).length} Transaktionen
              </p>
            </div>
            
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium uppercase">Ausgaben</p>
                  <p className="text-xl font-bold text-red-600 mt-1">
                    - € {totalExpense.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                  <ArrowUpRight className="w-5 h-5 text-red-600" />
                </div>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                {filteredTx.filter(t => t.amount < 0).length} Transaktionen
              </p>
            </div>
            
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium uppercase">Netto Cashflow</p>
                  <p className={`text-xl font-bold mt-1 ${netCashflow >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {netCashflow >= 0 ? '+' : '-'} € {Math.abs(netCashflow).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${netCashflow >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
                  <Wallet className={`w-5 h-5 ${netCashflow >= 0 ? 'text-green-600' : 'text-red-600'}`} />
                </div>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                Einnahmen - Ausgaben
              </p>
            </div>
            
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium uppercase">Zugewiesen</p>
                  <p className="text-xl font-bold text-brand-600 mt-1">
                    {countAssignedTransactions(filteredTx)} / {filteredTx.length}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {countAssignedInvoices(allInvoices, transactions)} Rechnungen verknüpft
                  </p>
                </div>
                <div className="w-10 h-10 bg-brand-100 rounded-full flex items-center justify-center">
                  <CheckCircle className="w-5 h-5 text-brand-600" />
                </div>
              </div>
              <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-brand-500 rounded-full transition-all"
                  style={{ 
                    width: `${filteredTx.length > 0 
                      ? (countAssignedTransactions(filteredTx) / filteredTx.length) * 100 
                      : 0}%` 
                  }}
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Zahlungs-Zentrale */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-100 flex flex-col h-[500px] relative overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex justify-between items-center">
            <h3 className="font-bold text-slate-800 flex items-center">
              <Send className="w-5 h-5 mr-2 text-brand-600" /> Zahlungs-Zentrale
              {unpaidInvoices.length > 0 && (
                <span className="ml-2 text-xs font-normal bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{unpaidInvoices.length}</span>
              )}
            </h3>
            <div className="flex gap-2">
              {unpaidInvoices.length > 0 && (
                <button 
                  onClick={() => {
                    if (selectedInvoiceIds.length === unpaidInvoices.length) {
                      setSelectedInvoiceIds([]);
                    } else {
                      setSelectedInvoiceIds(unpaidInvoices.map(i => i.id));
                    }
                  }} 
                  className="text-xs text-slate-500 hover:text-slate-700 font-medium px-2 py-1.5"
                >
                  {selectedInvoiceIds.length === unpaidInvoices.length ? 'Keine' : 'Alle'}
                </button>
              )}
              {selectedInvoiceIds.length > 0 && (
                <>
                  <button onClick={handleSepaExport} className="bg-white text-slate-700 border border-slate-200 px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-slate-50 flex items-center" title="SEPA XML für Bankupload">
                    <Download className="w-4 h-4 mr-1" /> SEPA
                  </button>
                  <button onClick={handleBatchPay} className="bg-brand-600 text-white px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-brand-700 flex items-center">
                    <CheckCircle className="w-4 h-4 mr-1" /> {selectedInvoiceIds.length} bezahlen
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {unpaidInvoices.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400">
                <CheckCircle className="w-12 h-12 mb-2 opacity-50" />
                <p>Keine offenen Zahlungen</p>
              </div>
            ) : (
              unpaidInvoices.map(inv => (
                <div 
                  key={inv.id} 
                  onClick={() => toggleInvoice(inv.id)} 
                  className={`p-4 rounded-lg border cursor-pointer transition-all ${selectedInvoiceIds.includes(inv.id) ? 'border-brand-500 bg-brand-50' : 'border-slate-100 hover:border-slate-200'}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center">
                      {selectedInvoiceIds.includes(inv.id) ? <CheckSquare className="w-5 h-5 text-brand-600 mr-3" /> : <Square className="w-5 h-5 text-slate-300 mr-3" />}
                      <div>
                        <p className="font-medium text-slate-800">{inv.supplier || inv.customer}</p>
                        <p className="text-xs text-slate-500">
                          <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold mr-1 ${inv.type === 'incoming' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                            {inv.type === 'incoming' ? 'ER' : 'AR'}
                          </span>
                          {inv.number} | Fällig: {inv.dueDate || inv.date}
                          {!inv.iban && inv.type === 'incoming' && <span className="text-red-500 ml-1">⚠ Keine IBAN</span>}
                        </p>
                      </div>
                    </div>
                    <p className="font-bold text-slate-800">€ {(inv.amount || 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Kontoumsätze */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-100 flex flex-col h-[500px] relative overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex justify-between items-center">
            <h3 className="font-bold text-slate-800 flex items-center">
              <ArrowDownLeft className="w-5 h-5 mr-2 text-brand-600" /> 
              Kontoumsätze
              {selectedAccountId !== 'all' && accounts.find(a => a.id === selectedAccountId) && (
                <span className="ml-2 text-sm font-normal text-slate-500">
                  ({accounts.find(a => a.id === selectedAccountId)?.name})
                </span>
              )}
            </h3>
            <span className="text-sm text-slate-500">
              {(txSearchTerm || txFilterStatus !== 'all' || txFilterDirection !== 'all') 
                ? `${filteredTransactions.length} von ${accountTransactions.length}` 
                : accountTransactions.length} Einträge
            </span>
          </div>
          
          {/* Suchfeld */}
          <div className="px-4 pb-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={txSearchTerm}
                onChange={(e) => setTxSearchTerm(e.target.value)}
                placeholder="Transaktionen durchsuchen (Name, Betrag, Verwendungszweck...)"
                className="w-full pl-10 pr-10 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              />
              {txSearchTerm && (
                <button 
                  onClick={() => setTxSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            
            {/* Filter-Buttons */}
            <div className="flex flex-wrap gap-2 mt-3">
              {/* Status-Filter */}
              <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs">
                <button
                  onClick={() => setTxFilterStatus('all')}
                  className={`px-3 py-1.5 ${txFilterStatus === 'all' ? 'bg-brand-500 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  Alle
                </button>
                <button
                  onClick={() => setTxFilterStatus('unassigned')}
                  className={`px-3 py-1.5 border-l border-slate-200 ${txFilterStatus === 'unassigned' ? 'bg-amber-500 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  Offen
                </button>
                <button
                  onClick={() => setTxFilterStatus('assigned')}
                  className={`px-3 py-1.5 border-l border-slate-200 ${txFilterStatus === 'assigned' ? 'bg-green-500 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  Zugewiesen
                </button>
              </div>
              
              {/* Richtungs-Filter */}
              <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs">
                <button
                  onClick={() => setTxFilterDirection('all')}
                  className={`px-3 py-1.5 ${txFilterDirection === 'all' ? 'bg-brand-500 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  Alle
                </button>
                <button
                  onClick={() => setTxFilterDirection('incoming')}
                  className={`px-3 py-1.5 border-l border-slate-200 ${txFilterDirection === 'incoming' ? 'bg-green-500 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  Eingänge
                </button>
                <button
                  onClick={() => setTxFilterDirection('outgoing')}
                  className={`px-3 py-1.5 border-l border-slate-200 ${txFilterDirection === 'outgoing' ? 'bg-red-500 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  Ausgänge
                </button>
              </div>
              
              {/* Filter zurücksetzen */}
              {(txFilterStatus !== 'all' || txFilterDirection !== 'all') && (
                <button
                  onClick={() => {
                    setTxFilterStatus('all');
                    setTxFilterDirection('all');
                  }}
                  className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Filter zurücksetzen
                </button>
              )}
            </div>
          </div>
          

            {/* Ausgewaehlte Transaktionen - Aktionsleiste */}
            {selectedTxIds.length > 0 && (
              <div className="flex items-center justify-between px-4 py-2 bg-red-50 border-b border-red-200">
                <span className="text-sm font-medium text-red-800">
                  {selectedTxIds.length} Transaktion(en) ausgewählt
                </span>
                <button
                  onClick={handleDeleteSelectedTx}
                  className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 flex items-center gap-1"
                >
                  <Trash2 className="w-4 h-4" /> Löschen
                </button>
              </div>
            )}
          <div className="overflow-y-auto flex-1">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 sticky top-0 z-10">
                <tr>
                   <th className="w-10 py-3 px-2"><input type="checkbox" checked={selectedTxIds.length === filteredTransactions.length && filteredTransactions.length > 0} onChange={toggleAllTxSelection} className="rounded border-slate-300" /></th>
                  <th className="text-left py-3 px-4 font-medium text-slate-500">Datum</th>
                  <th className="text-left py-3 px-4 font-medium text-slate-500">Empfänger/Auftraggeber</th>
                  <th className="text-left py-3 px-4 font-medium text-slate-500">Verwendungszweck</th>
                  <th className="text-right py-3 px-4 pr-6 font-medium text-slate-500">Betrag</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      {txSearchTerm ? (
                        <div>
                          <Search className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                          <p>Keine Transaktionen für "{txSearchTerm}" gefunden.</p>
                          <button 
                            onClick={() => setTxSearchTerm('')}
                            className="mt-2 text-brand-600 hover:underline text-sm"
                          >
                            Suche zurücksetzen
                          </button>
                        </div>
                      ) : (
                        'Keine Transaktionen.'
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map(tx => {
                    const linked = getLinkedInvoice(tx);
                    const assignmentCount = tx.assignments?.length || (linked ? 1 : 0);
                    const assignedAmount = getAssignedAmount(tx);
                    const isFullyAssigned = Math.abs(tx.amount) - assignedAmount < 0.01;
                    
                    return (
                      <tr 
                        key={tx.id} 
                        onClick={() => openTransactionDetail(tx)} 
                        className="border-t border-slate-50 hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                         <td className="py-3 px-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selectedTxIds.includes(tx.id)} onChange={() => toggleTxSelection(tx.id)} className="rounded border-slate-300" /></td>
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{tx.date}</td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-800">{tx.counterparty || '-'}</p>
                          {assignmentCount > 0 && (
                            <span className={`inline-flex items-center mt-1 text-[10px] px-1.5 py-0.5 rounded border ${
                              isFullyAssigned 
                                ? 'bg-green-50 text-green-700 border-green-100' 
                                : 'bg-orange-50 text-orange-700 border-orange-100'
                            }`}>
                              <CheckCircle className="w-3 h-3 mr-1" /> 
                              {assignmentCount === 1 && linked 
                                ? linked.number 
                                : `${assignmentCount} Zuweisung${assignmentCount > 1 ? 'en' : ''}`
                              }
                              {!isFullyAssigned && (
                                <span className="ml-1">(Teil)</span>
                              )}
                              {tx.isAutoAssigned && (
                                <Sparkles className="w-3 h-3 ml-1 text-purple-500" title="Automatisch zugewiesen (KI)" />
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-500 text-xs max-w-[250px]">
                          <p className="truncate" title={tx.description}>{tx.description || '-'}</p>
                        </td>
                        <td className={`py-3 px-4 text-right pr-6 font-bold whitespace-nowrap ${tx.amount > 0 ? 'text-green-600' : 'text-slate-800'}`}>
                          {tx.amount > 0 ? '+' : ''} {tx.amount.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Transaction Detail Modal - NEU mit Mehrfach-Zuweisungen */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-4">
              <h3 className="font-bold text-lg text-slate-800">Transaktionsdetails</h3>
              <button onClick={closeTransactionDetail}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            
            {/* Transaktions-Info */}
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-4">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-sm text-slate-500">{selectedTx.date}</p>
                  <p className="font-bold text-lg text-slate-900">{selectedTx.counterparty}</p>
                  <p className="text-xs text-slate-600">{selectedTx.description}</p>
                </div>
                <p className={`font-bold text-2xl ${selectedTx.amount > 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {selectedTx.amount > 0 ? '+' : ''}€ {selectedTx.amount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                </p>
              </div>
            </div>

            {/* KI-Vorschläge */}
            {loadingAiSuggestion && (
              <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-4">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-purple-600 animate-spin" />
                  <div>
                    <p className="font-medium text-purple-800">KI analysiert...</p>
                    <p className="text-xs text-purple-600">Suche passende Rechnungen</p>
                  </div>
                </div>
              </div>
            )}
            
            {aiSuggestion && aiSuggestion.matches.length > 0 && pendingAssignments.length === 0 && (
              <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-purple-600" />
                    <p className="font-medium text-purple-800">
                      KI-Vorschlag {aiSuggestion.isBatchPayment && <span className="text-xs bg-purple-200 px-2 py-0.5 rounded ml-2">Sammelbuchung</span>}
                    </p>
                  </div>
                  <button
                    onClick={applyAiSuggestions}
                    className="px-3 py-1 bg-purple-600 text-white text-sm rounded-lg hover:bg-purple-700"
                  >
                    Übernehmen
                  </button>
                </div>
                
                <div className="space-y-2">
                  {aiSuggestion.matches.map((match, idx) => {
                    const inv = allInvoices.find(i => i.id === match.invoiceId);
                    return (
                      <div key={idx} className="bg-white rounded p-2 border border-purple-100">
                        <div className="flex justify-between items-center">
                          <div>
                            <p className="font-medium text-sm text-slate-800">{match.invoiceNumber}</p>
                            <p className="text-xs text-slate-500">{inv?.supplier || inv?.customer}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-purple-700">€ {match.suggestedAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</p>
                            <p className="text-xs text-slate-500">{Math.round(match.confidence * 100)}% sicher</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                
                {/* Differenz-Warnung im KI-Vorschlag */}
                {Math.abs(aiSuggestion.difference) > 0.01 && (
                  <div className={`mt-3 p-2 rounded flex items-center gap-2 text-sm ${
                    aiSuggestion.difference > 0 
                      ? 'bg-orange-100 text-orange-800' 
                      : 'bg-yellow-100 text-yellow-800'
                  }`}>
                    <AlertTriangle className="w-4 h-4" />
                    {aiSuggestion.difference > 0 
                      ? `€ ${aiSuggestion.difference.toLocaleString('de-DE', { minimumFractionDigits: 2 })} Überzahlung`
                      : `€ ${Math.abs(aiSuggestion.difference).toLocaleString('de-DE', { minimumFractionDigits: 2 })} Unterzahlung`
                    }
                  </div>
                )}
              </div>
            )}

            {/* Zuweisungen Header */}
            <div className="flex justify-between items-center mb-3">
              <h4 className="font-bold text-sm text-slate-700">Zuweisungen</h4>
              <div className="text-sm">
                <span className="text-slate-500">Noch zuzuweisen: </span>
                <span className={`font-bold ${(Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0)) > 0.01 ? 'text-orange-600' : 'text-green-600'}`}>
                  € {(Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0)).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Zuweisungs-Liste */}
            <div className="space-y-2 mb-4 max-h-[200px] overflow-y-auto">
              {pendingAssignments.length === 0 ? (
                <div className="text-center py-6 bg-slate-50 border-2 border-dashed border-slate-200 rounded-lg">
                  <AlertCircle className="w-6 h-6 text-orange-400 mx-auto mb-2" />
                  <p className="text-sm text-slate-500">Keine Zuweisungen</p>
                </div>
              ) : (
                pendingAssignments.map((assignment, idx) => {
                  const inv = allInvoices.find(i => i.id === assignment.invoiceId);
                  const invoiceOpen = inv ? getInvoiceOpenAmount(inv) : 0;
                  // Prüfe auf Überzahlung der einzelnen Rechnung
                  const isOverpaid = assignment.amount > (inv?.amount || 0);
                  
                  return (
                    <div key={idx} className={`border rounded-lg p-3 ${isOverpaid ? 'bg-yellow-50 border-yellow-300' : 'bg-green-50 border-green-200'}`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <FileText className={`w-5 h-5 ${isOverpaid ? 'text-yellow-600' : 'text-green-600'}`} />
                          <div>
                            <p className={`font-medium ${isOverpaid ? 'text-yellow-800' : 'text-green-800'}`}>{assignment.invoiceNumber}</p>
                            <p className={`text-xs ${isOverpaid ? 'text-yellow-600' : 'text-green-600'}`}>{assignment.invoiceName}</p>
                            <p className="text-xs text-slate-500">
                              Rechnung: € {assignment.invoiceTotal.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                              {invoiceOpen > 0.01 && invoiceOpen < assignment.invoiceTotal && (
                                <span className="text-orange-600 ml-2">
                                  (Offen: € {invoiceOpen.toLocaleString('de-DE', { minimumFractionDigits: 2 })})
                                </span>
                              )}
                            </p>
                            {isOverpaid && (
                              <p className="text-xs text-yellow-700 font-medium flex items-center gap-1 mt-1">
                                <AlertTriangle className="w-3 h-3" />
                                Überzahlung: € {(assignment.amount - (inv?.amount || 0)).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="text-right">
                            <p className={`font-bold ${isOverpaid ? 'text-yellow-800' : 'text-green-800'}`}>€ {assignment.amount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</p>
                            <p className={`text-xs ${isOverpaid ? 'text-yellow-600' : 'text-green-600'}`}>zugewiesen</p>
                          </div>
                          <div className="flex flex-col gap-1">
                            {inv?.fileUrl && (
                              <button 
                                onClick={() => window.open(getUploadUrl(inv.fileUrl), '_blank')}
                                className="p-1 text-green-600 hover:bg-green-100 rounded"
                                title="Vorschau"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            )}
                            <button 
                              onClick={() => removePendingAssignment(assignment.invoiceId)}
                              className="p-1 text-red-500 hover:bg-red-100 rounded"
                              title="Entfernen"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Weitere Rechnung Button */}
            {(Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0)) > 0.01 && (
              <button 
                onClick={openAssignModal}
                className="w-full py-2 border-2 border-dashed border-brand-300 text-brand-600 rounded-lg text-sm font-medium hover:bg-brand-50 hover:border-brand-400 flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                {selectedTx.amount < 0 ? 'Eingangsrechnung' : 'Ausgangsrechnung'} zuweisen
              </button>
            )}

            {/* Differenz-Warnungen */}
            {pendingAssignments.length > 0 && (() => {
              const totalAssigned = pendingAssignments.reduce((s, a) => s + a.amount, 0);
              const txAmount = Math.abs(selectedTx.amount);
              const diff = txAmount - totalAssigned;
              
              if (Math.abs(diff) < 0.01) return null;
              
              if (diff > 0) {
                // Unterzahlung - es bleibt ein Rest
                return (
                  <div className="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-lg">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-orange-600 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-orange-800">
                          € {diff.toLocaleString('de-DE', { minimumFractionDigits: 2 })} nicht zugewiesen
                        </p>
                        <p className="text-xs text-orange-600">
                          Der Restbetrag wird keiner Rechnung zugeordnet.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              } else {
                // Überzahlung - mehr zugewiesen als Transaktion
                return (
                  <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-red-800">
                          Überzuweisung um € {Math.abs(diff).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                        </p>
                        <p className="text-xs text-red-600">
                          Du hast mehr zugewiesen als der Transaktionsbetrag. Bitte Beträge korrigieren.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }
            })()}

            {/* Aktionen */}
            <div className="mt-6 flex justify-end gap-3">
              <button 
                onClick={closeTransactionDetail} 
                className="px-4 py-2 text-slate-600 hover:text-slate-800"
              >
                Abbrechen
              </button>
              {pendingAssignments.length === 0 && !loadingAiSuggestion && !aiSuggestion && (
                <button 
                  onClick={() => loadAiSuggestions(selectedTx)}
                  className="px-4 py-2 bg-purple-100 text-purple-700 rounded-lg text-sm font-medium hover:bg-purple-200 flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  KI-Vorschlag
                </button>
              )}
              <button 
                onClick={() => { saveAssignments(); closeTransactionDetail(); }}
                disabled={pendingAssignments.reduce((s, a) => s + a.amount, 0) > Math.abs(selectedTx.amount)}
                className="px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Speichern
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Assignment Modal - NEU mit Betragseingabe */}
      {showAssignModal && selectedTx && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="font-bold text-lg text-slate-800">
                  {selectedTx.amount < 0 ? 'Eingangsrechnung' : 'Ausgangsrechnung'} zuweisen
                </h3>
                <p className="text-xs text-slate-500">
                  Noch zuzuweisen: € {(Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0)).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                </p>
              </div>
              <button onClick={() => { setShowAssignModal(false); setSelectedInvoiceForAssign(null); }}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            
            {/* Schritt 1: Rechnung auswählen */}
            {!selectedInvoiceForAssign ? (
              <>
                <div className="relative mb-4">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Suche nach Rechnungsnummer, Lieferant, Betrag..."
                    value={assignSearchTerm}
                    onChange={(e) => setAssignSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
                
                <div className="max-h-[300px] overflow-y-auto border border-slate-200 rounded-lg">
                  {filteredInvoicesForAssign.length === 0 ? (
                    <p className="text-center text-slate-400 py-8">
                      Keine {selectedTx.amount < 0 ? 'Eingangsrechnungen' : 'Ausgangsrechnungen'} gefunden
                    </p>
                  ) : (
                    filteredInvoicesForAssign.map(inv => {
                      const openAmount = getInvoiceOpenAmount(inv);
                      const isFullyPaid = openAmount < 0.01;
                      const alreadyAssigned = pendingAssignments.some(a => a.invoiceId === inv.id);
                      
                      return (
                        <div
                          key={inv.id}
                          onClick={() => {
                            if (!isFullyPaid || alreadyAssigned) {
                              setSelectedInvoiceForAssign(inv);
                              // Vorschlag: Minimum aus Restbetrag der Transaktion und offenen Betrag der Rechnung
                              const txRemaining = Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0);
                              setAssignAmount(Math.min(txRemaining, openAmount > 0 ? openAmount : inv.amount || 0));
                            }
                          }}
                          className={`p-3 border-b border-slate-100 transition-colors ${
                            isFullyPaid && !alreadyAssigned
                              ? 'bg-slate-50 opacity-50 cursor-not-allowed'
                              : 'hover:bg-brand-50 cursor-pointer'
                          }`}
                        >
                          <div className="flex justify-between items-center">
                            <div>
                              <p className="font-medium text-slate-800">{inv.number}</p>
                              <p className="text-xs text-slate-500">
                                {selectedTx.amount < 0 ? inv.supplier : inv.customer} | {inv.date}
                              </p>
                              {openAmount > 0.01 && openAmount < (inv.amount || 0) && (
                                <p className="text-xs text-orange-600">
                                  Teilbezahlt - Offen: € {openAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                </p>
                              )}
                              {isFullyPaid && (
                                <p className="text-xs text-green-600">✓ Vollständig bezahlt</p>
                              )}
                              {alreadyAssigned && (
                                <p className="text-xs text-brand-600">→ Bereits in dieser Zuweisung</p>
                              )}
                            </div>
                            <p className="font-bold text-slate-800">€ {(inv.amount || 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              /* Schritt 2: Betrag eingeben */
              <div className="space-y-4">
                <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
                  <p className="font-medium text-brand-800">{selectedInvoiceForAssign.number}</p>
                  <p className="text-sm text-brand-600">
                    {selectedInvoiceForAssign.supplier || selectedInvoiceForAssign.customer}
                  </p>
                  <p className="text-sm text-slate-600 mt-1">
                    Rechnungsbetrag: € {(selectedInvoiceForAssign.amount || 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                  </p>
                  {getInvoiceOpenAmount(selectedInvoiceForAssign) < (selectedInvoiceForAssign.amount || 0) && (
                    <p className="text-sm text-orange-600">
                      Offen: € {getInvoiceOpenAmount(selectedInvoiceForAssign).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                    </p>
                  )}
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Betrag zuweisen
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">€</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0)}
                      value={assignAmount}
                      onChange={(e) => setAssignAmount(parseFloat(e.target.value) || 0)}
                      className="w-full pl-8 pr-4 py-2 border border-slate-200 rounded-lg text-lg font-bold"
                    />
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => {
                        const txRemaining = Math.abs(selectedTx.amount) - pendingAssignments.reduce((s, a) => s + a.amount, 0);
                        setAssignAmount(txRemaining);
                      }}
                      className="text-xs px-2 py-1 bg-slate-100 text-slate-600 rounded hover:bg-slate-200"
                    >
                      Restbetrag
                    </button>
                    <button
                      onClick={() => {
                        const openAmount = getInvoiceOpenAmount(selectedInvoiceForAssign);
                        setAssignAmount(openAmount > 0 ? openAmount : selectedInvoiceForAssign.amount || 0);
                      }}
                      className="text-xs px-2 py-1 bg-slate-100 text-slate-600 rounded hover:bg-slate-200"
                    >
                      Offener RE-Betrag
                    </button>
                  </div>
                </div>
                
                <div className="flex gap-3">
                  <button
                    onClick={() => setSelectedInvoiceForAssign(null)}
                    className="flex-1 px-4 py-2 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50"
                  >
                    Zurück
                  </button>
                  <button
                    onClick={addPendingAssignment}
                    disabled={assignAmount <= 0}
                    className="flex-1 px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 disabled:opacity-50"
                  >
                    Zuweisen
                  </button>
                </div>
              </div>
            )}
            
            {!selectedInvoiceForAssign && (
              <div className="mt-4 flex justify-end">
                <button onClick={() => { setShowAssignModal(false); setAssignSearchTerm(''); }} className="px-4 py-2 text-slate-600 hover:text-slate-800">Abbrechen</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Account Modal */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-start mb-4">
              <h3 className="font-bold text-lg text-slate-800">{editingAccount ? 'Konto bearbeiten' : 'Neues Konto'}</h3>
              <button onClick={() => setShowAccountModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Kontoname</label>
                <input
                  type="text"
                  value={newAccountData.name}
                  onChange={(e) => setNewAccountData({ ...newAccountData, name: e.target.value })}
                  placeholder="z.B. Geschäftskonto Erste Bank"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">IBAN</label>
                <input
                  type="text"
                  value={newAccountData.iban}
                  onChange={(e) => setNewAccountData({ ...newAccountData, iban: e.target.value })}
                  placeholder="AT00 0000 0000 0000 0000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Kontostand</label>
                <input
                  type="number"
                  step="0.01"
                  value={newAccountData.balance}
                  onChange={(e) => setNewAccountData({ ...newAccountData, balance: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Kontotyp</label>
                <select
                  value={newAccountData.type}
                  onChange={(e) => setNewAccountData({ ...newAccountData, type: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Checking">Girokonto</option>
                  <option value="Savings">Sparkonto</option>
                  <option value="CreditCard">Kreditkarte</option>
                </select>
              </div>
            </div>
            
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setShowAccountModal(false)} className="px-4 py-2 text-slate-600 hover:text-slate-800">Abbrechen</button>
              <button onClick={handleSaveAccount} className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700">
                {editingAccount ? 'Speichern' : 'Hinzufügen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connect Bank Modal */}
      {isConnectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="font-bold text-slate-800 flex items-center"><ShieldCheck className="w-4 h-4 mr-2 text-brand-600" /> Bank verbinden (FinAPI)</h3>
              <button onClick={() => setIsConnectModalOpen(false)}><ArrowDownLeft className="rotate-45 w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="p-6 flex-1">
              {connectStep === 'loading' && (
                <div className="text-center py-12">
                  <Loader2 className="w-10 h-10 text-brand-600 animate-spin mx-auto mb-4" />
                  <p>Verbinde zu FinAPI...</p>
                </div>
              )}
              {connectStep === 'error' && (
                <div className="text-center py-8">
                  <ShieldCheck className="w-12 h-12 text-red-500 mx-auto mb-4" />
                  <h3 className="font-bold text-slate-800">Verbindungsfehler</h3>
                  <p className="text-sm text-slate-600 mt-2">Bitte prüfen Sie die FinAPI Zugangsdaten im System-Menü.</p>
                  <button onClick={() => setIsConnectModalOpen(false)} className="mt-4 text-sm text-slate-500">Schließen</button>
                </div>
              )}
              {connectStep === 'select' && (
                <div className="space-y-4">
                  <p className="text-sm text-slate-600 mb-4">Verbinden Sie Ihr Bankkonto über die sichere PSD2-Schnittstelle:</p>
                  {isRealBackend ? (
                    <div className="text-center py-6">
                      <p className="text-sm text-slate-500 mb-4">Nutzen Sie den sicheren FinAPI Web-Formular Prozess.</p>
                      <button onClick={handleConnectBank} className="bg-brand-600 text-white px-6 py-2 rounded-lg shadow-lg hover:bg-brand-700">
                        Zu FinAPI weiterleiten
                      </button>
                    </div>
                  ) : (
                    ['Erste Bank und Sparkasse', 'Raiffeisen Bank', 'Bank Austria', 'BAWAG P.S.K.', 'Volksbank'].map(bank => (
                      <button key={bank} onClick={() => setConnectStep('login')} className="w-full flex items-center justify-between p-3 border border-slate-200 rounded-lg hover:border-brand-500 hover:bg-brand-50 transition-all text-left">
                        <span className="font-medium text-slate-800">{bank}</span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>
                    ))
                  )}
                </div>
              )}
              {connectStep === 'login' && (
                <div className="space-y-4 text-center">
                  <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-2">
                    <Lock className="w-6 h-6 text-blue-600" />
                  </div>
                  <h3 className="font-bold text-slate-800">Sicherer Login (Simulation)</h3>
                  <p className="text-xs text-slate-500 mb-4">Bitte geben Sie Ihre Verfügernummer und PIN ein.</p>
                  <input type="text" placeholder="Verfügernummer" className="w-full border-slate-300 rounded-lg text-sm" />
                  <input type="password" placeholder="PIN / Passwort" className="w-full border-slate-300 rounded-lg text-sm" />
                  <button onClick={() => setConnectStep('success')} className="w-full bg-brand-600 text-white py-2 rounded-lg font-medium hover:bg-brand-700 mt-2">Anmelden</button>
                </div>
              )}
              {connectStep === 'success' && (
                <div className="text-center py-8">
                  <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
                  <h3 className="font-bold text-slate-800 text-lg">Verbindung erfolgreich!</h3>
                  <p className="text-sm text-slate-600 mt-2">Ihre Konten wurden synchronisiert.</p>
                  <button onClick={() => setIsConnectModalOpen(false)} className="mt-6 bg-slate-900 text-white px-6 py-2 rounded-lg text-sm">Fertig</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      
      {/* Import Modal */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className={`bg-white rounded-xl shadow-2xl w-full ${importStep === 'preview' ? 'max-w-4xl' : 'max-w-md'} p-6`}>
            
            {importStep === 'upload' && (
              <div className="text-center">
                <Upload className="w-12 h-12 text-brand-600 mx-auto mb-4" />
                <h3 className="font-bold text-slate-800 text-lg">Transaktionen importieren</h3>
                <p className="text-sm text-slate-500 mb-4">CSV/Excel wird automatisch eingelesen.</p>
                
                {/* Konto-Auswahl */}
                <div className="mb-4 text-left">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Zielkonto auswählen:</label>
                  <select
                    value={importTargetAccountId}
                    onChange={(e) => setImportTargetAccountId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                  >
                    <option value="">-- Konto auswählen --</option>
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.iban?.slice(-4) || 'Kein IBAN'})
                      </option>
                    ))}
                  </select>
                  {accounts.length === 0 && (
                    <p className="text-xs text-orange-500 mt-1">Erstelle zuerst ein Bankkonto!</p>
                  )}
                </div>
                
                <p className="text-xs text-slate-400 mb-4">Duplikate werden automatisch erkannt und übersprungen.</p>
                <label 
                  className={`block w-full border-2 border-dashed rounded-xl p-8 cursor-pointer transition-all mb-4 ${
                    !importTargetAccountId 
                      ? 'border-slate-200 bg-slate-50 cursor-not-allowed opacity-50'
                      : isDraggingImport 
                        ? 'border-brand-500 bg-brand-50 scale-[1.02]' 
                        : 'border-slate-300 hover:border-brand-400 hover:bg-brand-50'
                  }`}
                  onDragOver={e => { if (importTargetAccountId) { e.preventDefault(); setIsDraggingImport(true); } }}
                  onDragEnter={e => { if (importTargetAccountId) { e.preventDefault(); setIsDraggingImport(true); } }}
                  onDragLeave={e => { e.preventDefault(); setIsDraggingImport(false); }}
                  onDrop={e => {
                    e.preventDefault();
                    setIsDraggingImport(false);
                    if (!importTargetAccountId) return;
                    const file = e.dataTransfer.files?.[0];
                    if (file) {
                      const fakeEvent = { target: { files: [file] } } as any;
                      handleFileUpload(fakeEvent);
                    }
                  }}
                >
                  <input 
                    type="file" 
                    className="hidden" 
                    accept=".csv,.xml,.xlsx,.pdf,.txt" 
                    onChange={handleFileUpload}
                    disabled={!importTargetAccountId}
                  />
                  <div className={`text-center ${importTargetAccountId ? 'text-brand-600' : 'text-slate-400'}`}>
                    {isDraggingImport ? (
                      <>
                        <Upload className="w-10 h-10 mx-auto mb-2 text-brand-500 animate-bounce" />
                        <span className="font-semibold block text-brand-600">Datei hier ablegen!</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <span className="font-medium block">
                          {importTargetAccountId ? 'Datei hierher ziehen oder klicken' : 'Zuerst Konto auswählen'}
                        </span>
                        {importTargetAccountId && (
                          <span className="text-xs text-slate-500 mt-1 block">CSV, TXT, XML, XLSX oder PDF (Kontoauszug)</span>
                        )}
                      </>
                    )}
                  </div>
                </label>
                <div className="flex justify-between">
                  <button onClick={() => setShowImportHistory(true)} className="text-slate-500 hover:text-slate-700 text-sm flex items-center">
                    <History className="w-4 h-4 mr-1" /> Import-Historie
                  </button>
                  <button onClick={() => setIsImportModalOpen(false)} className="text-slate-400 hover:text-slate-600 text-sm">Abbrechen</button>
                </div>
              </div>
            )}
            
            {importStep === 'analyzing' && (
              <div className="text-center py-8">
                {asyncImportProgress?.isActive ? (
                  <>
                    <div className="w-16 h-16 mx-auto mb-4 relative">
                      <svg className="w-16 h-16 transform -rotate-90">
                        <circle cx="32" cy="32" r="28" stroke="#e2e8f0" strokeWidth="4" fill="none" />
                        <circle 
                          cx="32" cy="32" r="28" 
                          stroke="#0284c7" strokeWidth="4" fill="none"
                          strokeDasharray={`${(asyncImportProgress.currentChunk / asyncImportProgress.totalChunks) * 176} 176`}
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center font-bold text-brand-600">
                        {Math.round((asyncImportProgress.currentChunk / asyncImportProgress.totalChunks) * 100)}%
                      </span>
                    </div>
                    <h3 className="font-bold text-slate-800 text-lg">
                      {asyncImportProgress.isPdf ? '🔍 PDF wird analysiert...' : '📥 CSV Import läuft...'}
                    </h3>
                    <p className="text-sm text-slate-600 mt-2">
                      <span className="font-mono">{asyncImportProgress.fileName}</span>
                    </p>
                    <div className="mt-4 bg-slate-100 rounded-full h-3 w-64 mx-auto overflow-hidden">
                      <div 
                        className="bg-brand-500 h-full transition-all duration-300 ease-out"
                        style={{ width: `${(asyncImportProgress.currentChunk / asyncImportProgress.totalChunks) * 100}%` }}
                      />
                    </div>
                    <p className="text-sm text-slate-500 mt-3">
                      {asyncImportProgress.isPdf 
                        ? `${asyncImportProgress.currentChunk}% analysiert`
                        : `Chunk ${asyncImportProgress.currentChunk} von ${asyncImportProgress.totalChunks}`
                      }
                    </p>
                    {!asyncImportProgress.isPdf && (
                      <p className="text-sm text-green-600 font-medium">
                        {asyncImportProgress.processedTransactions} Transaktionen verarbeitet
                      </p>
                    )}
                    {asyncImportProgress.error && (
                      <p className="text-xs text-orange-500 mt-2">
                        ⚠️ Chunk-Fehler: {asyncImportProgress.error}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <Loader2 className="w-12 h-12 text-brand-600 mx-auto mb-4 animate-spin" />
                    <h3 className="font-bold text-slate-800 text-lg">Datei wird eingelesen...</h3>
                    <p className="text-sm text-slate-500 mt-2">Transaktionen werden eingelesen.</p>
                  </>
                )}
              </div>
            )}
            
            {importStep === 'preview' && (
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="font-bold text-slate-800 text-lg">Vorschau: {analyzedTransactions.length} neue Transaktionen</h3>
                    {duplicatesSkipped > 0 && (
                      <p className="text-sm text-orange-600">
                        ⚠️ {duplicatesSkipped} Duplikate wurden übersprungen
                      </p>
                    )}
                    {importSummary && (
                      <p className="text-sm text-slate-500">
                        Zeitraum: {importSummary.dateFrom} bis {importSummary.dateTo} |
                        <span className="text-green-600 ml-2">+€ {(importSummary.totalIncome || 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</span>
                        <span className="text-red-600 ml-2">-€ {(importSummary.totalExpense || 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</span>
                      </p>
                    )}
                  </div>
                  <button onClick={handleCancelImport} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
                </div>
                
                <div className="max-h-[400px] overflow-y-auto border border-slate-200 rounded-lg mb-4">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr>
                        <th className="text-left py-2 px-3 font-medium text-slate-600">Datum</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-600">Auftraggeber</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-600">IBAN</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-600">Verwendungszweck</th>
                        <th className="text-right py-2 px-3 font-medium text-slate-600">Betrag</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analyzedTransactions.map((t, idx) => (
                        <tr key={idx} className="border-t border-slate-100 hover:bg-slate-50">
                          <td className="py-2 px-3 text-slate-600">{t.date}</td>
                          <td className="py-2 px-3 font-medium text-slate-800">{t.counterpartyName}</td>
                          <td className="py-2 px-3 text-slate-500 text-xs font-mono">{t.counterpartyIban || '-'}</td>
                          <td className="py-2 px-3 text-slate-600 truncate max-w-[200px]" title={t.description}>{t.description}</td>
                          <td className={`py-2 px-3 text-right font-bold ${t.amount > 0 ? 'text-green-600' : 'text-slate-800'}`}>
                            {t.amount > 0 ? '+' : ''}{t.amount.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                
                <div className="flex items-center gap-3 mb-4 p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <label className="text-sm font-medium text-slate-600 whitespace-nowrap">Bezeichnung:</label>
                  <input
                    type="text"
                    value={importDescription}
                    onChange={e => setImportDescription(e.target.value)}
                    placeholder="z.B. Kontoauszug Jänner 2026"
                    className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                  />
                </div>
                
                <div className="flex justify-end gap-3">
                  <button onClick={handleCancelImport} className="px-4 py-2 text-slate-600 hover:text-slate-800">Abbrechen</button>
                  <button onClick={handleConfirmImport} disabled={importStep === 'importing'} className="px-6 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 flex items-center">
                    <Check className="w-4 h-4 mr-2" /> {analyzedTransactions.length} Transaktionen importieren
                  </button>
                </div>
              </div>
            )}
            
            {importStep === 'importing' && (
              <div className="text-center py-8">
                <Loader2 className="w-12 h-12 text-brand-600 mx-auto mb-4 animate-spin" />
                <h3 className="font-bold text-slate-800 text-lg">Importiere Transaktionen...</h3>
              </div>
            )}
            
            {importStep === 'done' && (
              <div className="text-center py-8">
                <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
                <h3 className="font-bold text-slate-800 text-lg">Import erfolgreich!</h3>
                <p className="text-sm text-slate-600 mt-2">{analyzedTransactions.length} Transaktionen wurden importiert.</p>
              </div>
            )}
            
            {importStep === 'error' && (
              <div className="text-center py-8">
                <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
                <h3 className="font-bold text-slate-800 text-lg">Import fehlgeschlagen</h3>
                <p className="text-sm text-red-600 mt-2">{importError}</p>
                <button onClick={resetImportState} className="mt-6 px-6 py-2 bg-slate-600 text-white rounded-lg hover:bg-slate-700">Erneut versuchen</button>
              </div>
            )}
          </div>
        </div>
      )}
      
      {/* Import-Historie Modal */}
      {showImportHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl p-6">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="font-bold text-slate-800 text-lg">📁 Importierte Daten</h3>
                <p className="text-sm text-slate-500">Alle hochgeladenen CSV-Dateien und Bankauszüge</p>
              </div>
              <button onClick={() => setShowImportHistory(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            
            {/* Admin: Alle löschen Button */}
            {isAdmin && importHistory.length > 0 && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-red-500" />
                    <span className="text-sm text-red-700 font-medium">Admin-Bereich</span>
                  </div>
                  <button 
                    onClick={() => setShowDeleteAllConfirm(true)}
                    className="px-3 py-1.5 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-4 h-4" />
                    Alle Importe löschen
                  </button>
                </div>
              </div>
            )}
            
            {importHistory.length === 0 ? (
              <p className="text-center text-slate-500 py-8">Noch keine Importe vorhanden.</p>
            ) : (
              <div className="max-h-[450px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr>
                      <th className="text-left py-2 px-3 font-medium text-slate-600">Beschriftung / Datei</th>
                      <th className="text-left py-2 px-3 font-medium text-slate-600">Import-Datum</th>
                      <th className="text-left py-2 px-3 font-medium text-slate-600">Zeitraum</th>
                      <th className="text-right py-2 px-3 font-medium text-slate-600">Anzahl</th>
                      <th className="text-left py-2 px-3 font-medium text-slate-600">Status</th>
                      <th className="text-right py-2 px-3 font-medium text-slate-600">Aktionen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importHistory.map(imp => (
                      <tr key={imp.id} className="border-t border-slate-100 hover:bg-slate-50">
                        <td className="py-2 px-3">
                          {editingImportId === imp.id ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={editingDescription}
                                onChange={(e) => setEditingDescription(e.target.value)}
                                placeholder="z.B. Auszug 12-2025"
                                className="flex-1 px-2 py-1 border border-slate-300 rounded text-sm"
                                autoFocus
                              />
                              <button 
                                onClick={() => handleSaveImportDescription(imp.id)}
                                className="text-green-600 hover:text-green-700"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => { setEditingImportId(null); setEditingDescription(''); }}
                                className="text-slate-400 hover:text-slate-600"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div>
                              {imp.description ? (
                                <div className="font-medium text-slate-800">{imp.description}</div>
                              ) : null}
                              <div className={`${imp.description ? 'text-xs text-slate-500' : 'font-medium text-slate-800'}`}>
                                {imp.fileName}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{new Date(imp.importDate).toLocaleString('de-DE')}</td>
                        <td className="py-2 px-3 text-slate-600 text-xs">{imp.dateFrom || '-'}<br/>{imp.dateTo || '-'}</td>
                        <td className="py-2 px-3 text-right text-slate-800 font-medium">{imp.transactionCount}</td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                            imp.status === 'imported' ? 'bg-green-100 text-green-700' :
                            imp.status === 'cancelled' ? 'bg-red-100 text-red-700' :
                            'bg-yellow-100 text-yellow-700'
                          }`}>
                            {imp.status === 'imported' ? 'Importiert' : imp.status === 'cancelled' ? 'Abgebrochen' : 'Analysiert'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button 
                            onClick={() => { setEditingImportId(imp.id); setEditingDescription(imp.description || ''); }}
                            className="text-slate-400 hover:text-brand-600 mr-2" 
                            title="Beschriftung bearbeiten"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDownloadImport(imp)} className="text-slate-400 hover:text-brand-600 mr-2" title="Herunterladen">
                            <Download className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDeleteImport(imp)} className="text-slate-400 hover:text-red-600" title="Löschen">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            
            <div className="flex justify-between items-center mt-4 pt-4 border-t border-slate-200">
              <div className="text-sm text-slate-500">
                {importHistory.length} Import{importHistory.length !== 1 ? 'e' : ''} • 
                {importHistory.reduce((sum, imp) => sum + imp.transactionCount, 0)} Transaktionen gesamt
              </div>
              <button onClick={() => setShowImportHistory(false)} className="px-4 py-2 text-slate-600 hover:text-slate-800">Schließen</button>
            </div>
          </div>
        </div>
      )}
      
      {/* Bestätigungs-Dialog für "Alle löschen" */}
      {showDeleteAllConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="w-8 h-8 text-red-600" />
              </div>
              <h3 className="font-bold text-slate-800 text-lg">Alle Importe löschen?</h3>
              <p className="text-sm text-slate-600 mt-2">
                Diese Aktion löscht <strong>{importHistory.length} Import-Einträge</strong> unwiderruflich.
                Die importierten Transaktionen bleiben erhalten.
              </p>
            </div>
            
            <div className="mb-4">
              <label className="text-sm text-slate-600 mb-1 block">
                Gib <strong>"ALLE LÖSCHEN"</strong> ein um zu bestätigen:
              </label>
              <input
                type="text"
                value={deleteAllConfirmText}
                onChange={(e) => setDeleteAllConfirmText(e.target.value)}
                placeholder="ALLE LÖSCHEN"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-center font-mono"
              />
            </div>
            
            <div className="flex gap-3">
              <button 
                onClick={() => { setShowDeleteAllConfirm(false); setDeleteAllConfirmText(''); }}
                className="flex-1 px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Abbrechen
              </button>
              <button 
                onClick={handleDeleteAllImports}
                disabled={deleteAllConfirmText !== 'ALLE LÖSCHEN'}
                className={`flex-1 px-4 py-2 rounded-lg text-white ${
                  deleteAllConfirmText === 'ALLE LÖSCHEN' 
                    ? 'bg-red-600 hover:bg-red-700' 
                    : 'bg-slate-300 cursor-not-allowed'
                }`}
              >
                Alle löschen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset-Bestätigungs-Modal */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <RotateCcw className="w-8 h-8 text-red-600" />
              </div>
              <h3 className="font-bold text-slate-800 text-lg">Banking zurücksetzen?</h3>
              <p className="text-sm text-slate-600 mt-2">
                Diese Aktion wird:
              </p>
              <ul className="text-sm text-slate-600 mt-2 text-left ml-4 list-disc">
                <li>Alle <strong>{transactions.length} Transaktionen</strong> löschen</li>
                <li>Alle <strong>{importHistory.length} Import-Einträge</strong> löschen</li>
                <li>Alle bezahlten Rechnungen auf <strong>"Offen"</strong> zurücksetzen</li>
              </ul>
              <p className="text-sm text-red-600 font-medium mt-3">
                Diese Aktion kann nicht rückgängig gemacht werden!
              </p>
            </div>
            
            <div className="flex gap-3">
              <button 
                onClick={() => setShowResetConfirm(false)}
                disabled={resetting}
                className="flex-1 px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Abbrechen
              </button>
              <button 
                onClick={handleBankingReset}
                disabled={resetting}
                className="flex-1 px-4 py-2 rounded-lg text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 flex items-center justify-center"
              >
                {resetting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Wird zurückgesetzt...
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4 mr-2" /> Ja, zurücksetzen
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Banking;
