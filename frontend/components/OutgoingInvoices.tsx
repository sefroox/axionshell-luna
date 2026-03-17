
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Invoice, InvoiceStatus, Project, CompanySettings, InvoiceItem, Contact, InvoiceComment, Offer, OfferStatus, PaymentRecord, AuditLogEntry, ServiceItem, BankTransaction } from '../types';
import { Send, FileText, Plus, Check, Printer, X, Trash2, Edit2, Eye, EyeOff, User, MapPin, MessageSquare, ChevronDown, ChevronUp, CalendarClock, FileSpreadsheet, Save, CheckCircle, MessageCircle, Loader2, ArrowRight, Download, Square, CheckSquare, Clock, AlertCircle, PenTool, Upload, UploadCloud, ExternalLink, Sparkles } from 'lucide-react';
import { generateOutgoingInvoicesListPDF, createOutgoingInvoicePDFBlob } from '../services/pdfService';
import { uploadFileToServer, getApiUrl, getUploadUrl, authFetch } from '../services/apiService';
import { isInvoiceAssigned, countAssignedInvoices } from '../services/assignmentHelpers';
// invoiceTemplates Import entfernt - Vorschau kommt jetzt vom Backend
import QRCode from 'qrcode';

// Declare jsPDF on window (loaded via CDN)
declare global {
    interface Window {
        jspdf: any;
    }
}

interface OutgoingInvoicesProps {
  invoices: Invoice[];
  projects: Project[];
  offers?: Offer[];
  contacts?: Contact[]; 
  transactions?: BankTransaction[];  // für einheitliche Zuweisungs-Zählung
  onAddInvoice: (invoice: Invoice) => void;
  onUpdateInvoice: (invoice: Invoice) => void;
  onDeleteInvoice?: (id: string) => void;
  onUpdateOffer?: (offer: Offer) => void;
  companySettings?: CompanySettings;
  onUpdateCompanySettings?: (settings: CompanySettings) => void;
  addAuditLog?: (action: AuditLogEntry['action'], entityType: AuditLogEntry['entityType'], entityId?: string, entityName?: string, changes?: AuditLogEntry['changes']) => void;
  prefix?: string;
  serviceCatalog?: ServiceItem[];
}

interface BillingItem extends InvoiceItem {
    originalQty?: number;
    originalPrice?: number;
    previouslyBilledNet?: number;
    billingMode?: 'full' | 'remaining' | 'manual_percent' | 'manual_amount';
    billPercent?: number;
}

const DEFAULT_INTRO = "Sehr geehrte Damen und Herren,\n\nhierfür erlauben wir uns, folgende Leistungen in Rechnung zu stellen:";
const DEFAULT_FOOTER = "Bitte überweisen Sie den Betrag innerhalb von 14 Tagen auf das unten angeführte Konto.\nVielen Dank für Ihren Auftrag!";

const OutgoingInvoices: React.FC<OutgoingInvoicesProps> = ({ invoices, projects, offers = [], contacts = [], transactions = [], onAddInvoice, onUpdateInvoice, onDeleteInvoice, onUpdateOffer, companySettings, onUpdateCompanySettings, addAuditLog, prefix = 'nexgen_', serviceCatalog = [] }) => {
  // Helper für API URLs mit Prefix
  const appendPrefix = (url: string) => {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
  };

  const [filter, setFilter] = useState<string>('all');
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Selection State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // UI States
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Email-Konten aus Settings (neue Struktur)
  const emailAccounts = companySettings?.emailAccounts || [];
  
  // Aktives E-Mail-Konto ermitteln (Standard-Konto oder erstes Konto oder Legacy)
  const getActiveEmailConfig = () => {
    // Priorität 1: Neue E-Mail-Konten
    if (emailAccounts.length > 0) {
      const defaultAccount = emailAccounts.find((a: any) => a.isDefault) || emailAccounts[0];
      return defaultAccount;
    }
    // Priorität 2: Legacy emailConfig
    if (companySettings?.emailConfig?.outgoingHost) {
      return companySettings.emailConfig;
    }
    return null;
  };
  
  const activeEmailConfig = getActiveEmailConfig();
  const canSendEmail = !!activeEmailConfig?.outgoingHost;

  // ====== FORTLAUFENDE NUMMERIERUNG ======
  const generateNextInvoiceNumber = (): string => {
    const prefix = companySettings?.invoiceNumberPrefix || 'RE';
    const digits = companySettings?.invoiceNumberDigits || 4;
    const nextNum = companySettings?.nextInvoiceNumber || 1;
    const year = new Date().getFullYear();
    
    return `${prefix}-${year}-${String(nextNum).padStart(digits, '0')}`;
  };

  const incrementInvoiceNumber = () => {
    if (onUpdateCompanySettings && companySettings) {
      const currentNum = companySettings.nextInvoiceNumber || 1;
      onUpdateCompanySettings({
        ...companySettings,
        nextInvoiceNumber: currentNum + 1
      });
    }
  };

  // Comment Modal State
  const [isCommentModalOpen, setIsCommentModalOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentInvoiceId, setCommentInvoiceId] = useState<string | null>(null);

  // Generator Form State
  const [customer, setCustomer] = useState('');
  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [selectedOfferId, setSelectedOfferId] = useState<string>('');
  const [customerNumber, setCustomerNumber] = useState('');
  const [showCustomerNumber, setShowCustomerNumber] = useState(true);
  const [showQrCode, setShowQrCode] = useState(true);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerUID, setCustomerUID] = useState('');
  
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]);
  const [showServicePeriod, setShowServicePeriod] = useState(false);
  const [servicePeriodFrom, setServicePeriodFrom] = useState('');
  const [servicePeriodTo, setServicePeriodTo] = useState('');
  const [isReverseCharge, setIsReverseCharge] = useState(false);
  const [showOrtstaxe, setShowOrtstaxe] = useState(false);
  const [ortstaxeType, setOrtstaxeType] = useState<'percent' | 'fixed'>('percent');
  const [ortstaxeValue, setOrtstaxeValue] = useState<number>(0);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [locationAddress, setLocationAddress] = useState('');
  const [currentStatus, setCurrentStatus] = useState<InvoiceStatus>(InvoiceStatus.DRAFT);
  const [currentNumber, setCurrentNumber] = useState('');
  
  // Custom Texts
  const [introText, setIntroText] = useState(DEFAULT_INTRO);
  const [footerText, setFooterText] = useState(DEFAULT_FOOTER);
  
  // Teilrechnungs-Modus (Partial Invoice)
  const [isPartialInvoice, setIsPartialInvoice] = useState(false);
  const [isFinalInvoice, setIsFinalInvoice] = useState(false);
  const [showContractDetails, setShowContractDetails] = useState(true); // Auftragssumme auf Rechnung anzeigen
  const [simplePartialInvoice, setSimplePartialInvoice] = useState(false); // Einfache Abrechnung ohne Abzüge
  
  // Live Preview HTML (vom Backend generiert)
  const [livePreviewHtml, setLivePreviewHtml] = useState<string>('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  
  // Billing Assistant State
  const [isBillingModalOpen, setIsBillingModalOpen] = useState(false);
  const [billingItems, setBillingItems] = useState<BillingItem[]>([]);

  // EXTERNE RECHNUNG IMPORT STATE
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFilePreview, setImportFilePreview] = useState<string>('');
  const [importFileType, setImportFileType] = useState<string>('');
  const [importFileName, setImportFileName] = useState<string>('');
  const [isImportAnalyzing, setIsImportAnalyzing] = useState(false);
  const [importStatus, setImportStatus] = useState<string>('');
  const [importData, setImportData] = useState<Partial<Invoice>>({
    customer: '',
    number: '',
    amount: 0,
    netAmount: 0,
    taxAmount: 0,
    vatRate: 20,
    date: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
    projectId: '',
    status: InvoiceStatus.CAPTURED,
    fileUrl: ''
  });
  const [isDragOver, setIsDragOver] = useState(false);

  // BULK IMPORT STATE (Stapelimport)
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkProgress, setBulkProgress] = useState<{
    current: number;
    total: number;
    currentFile: string;
    completed: string[];
    errors: string[];
  } | null>(null);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const bulkInputRef = useRef<HTMLInputElement>(null);

  // Items State
  const [items, setItems] = useState<InvoiceItem[]>([
      { id: '1', description: '', quantity: 1, unitType: 'piece', unitPriceNet: 0, taxRate: 20, totalNet: 0, totalGross: 0 }
  ]);

  // Calculated Totals
  const netTotal = items.reduce((sum, item) => sum + item.totalNet, 0);
  const taxTotal = items.reduce((sum, item) => sum + (item.totalGross - item.totalNet), 0);
  const grossTotal = netTotal + taxTotal;

  const filteredInvoices = invoices.filter(inv => {
    if (filter === 'all') return true;
    if (filter === 'draft') return inv.status === InvoiceStatus.DRAFT;
    if (filter === 'sent') return inv.status === InvoiceStatus.SENT || inv.status === InvoiceStatus.CAPTURED;
    if (filter === 'paid') return inv.status === InvoiceStatus.PAID || inv.status === InvoiceStatus.PARTIALLY_PAID;
    if (filter === 'cancelled') return inv.status === InvoiceStatus.CANCELLED;
    if (filter === 'overdue') {
      // Überfällig: Fälligkeitsdatum überschritten UND nicht bezahlt/storniert
      const unpaidStatuses = [InvoiceStatus.SENT, InvoiceStatus.CAPTURED, InvoiceStatus.APPROVED, InvoiceStatus.OVERDUE, InvoiceStatus.REMINDER, InvoiceStatus.DUNNING_1, InvoiceStatus.DUNNING_2, InvoiceStatus.LEGAL];
      return inv.dueDate && new Date(inv.dueDate) < new Date() && unpaidStatuses.includes(inv.status as InvoiceStatus);
    }
    if (filter === 'dunning') {
      return [InvoiceStatus.REMINDER, InvoiceStatus.DUNNING_1, InvoiceStatus.DUNNING_2, InvoiceStatus.LEGAL].includes(inv.status as InvoiceStatus);
    }
    if (filter === 'assigned') {
      return transactions.length > 0
        ? isInvoiceAssigned(inv.id, transactions)
        : (inv.paidVia === 'reconciliation' || inv.statusBeforeAssignment != null);
    }
    if (filter === 'unassigned') {
      const assigned = transactions.length > 0
        ? isInvoiceAssigned(inv.id, transactions)
        : (inv.paidVia === 'reconciliation' || inv.statusBeforeAssignment != null);
      return !assigned && 
        inv.status !== InvoiceStatus.PAID && inv.status !== InvoiceStatus.PARTIALLY_PAID && 
        inv.status !== InvoiceStatus.DRAFT && inv.status !== InvoiceStatus.CANCELLED;
    }
    return true;
  });

  // Pagination
  const totalPages = Math.ceil(filteredInvoices.length / pageSize);
  const paginatedInvoices = filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Zähler für überfällige Rechnungen
  const overdueCount = invoices.filter(inv => {
    const unpaidStatuses = [InvoiceStatus.SENT, InvoiceStatus.CAPTURED, InvoiceStatus.APPROVED, InvoiceStatus.OVERDUE, InvoiceStatus.REMINDER, InvoiceStatus.DUNNING_1, InvoiceStatus.DUNNING_2, InvoiceStatus.LEGAL];
    return inv.dueDate && new Date(inv.dueDate) < new Date() && unpaidStatuses.includes(inv.status as InvoiceStatus);
  }).length;

  // Zähler für Zuweisungen
  const assignedCount = transactions.length > 0
    ? countAssignedInvoices(invoices, transactions)
    : invoices.filter(inv => inv.paidVia === 'reconciliation' || inv.statusBeforeAssignment != null).length;
  const unassignedCount = transactions.length > 0
    ? invoices.filter(inv => !isInvoiceAssigned(inv.id, transactions) && 
        inv.status !== InvoiceStatus.DRAFT && inv.status !== 'Entwurf' && inv.status !== 'Storniert').length
    : invoices.filter(inv => inv.paidVia !== 'reconciliation' && inv.statusBeforeAssignment == null && 
        inv.status !== InvoiceStatus.DRAFT && inv.status !== 'Entwurf' && inv.status !== 'Storniert').length;

  // === BULK IMPORT FUNCTIONS (Stapelimport) ===
  const handleBulkFilesSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      setBulkFiles(prev => [...prev, ...files]);
    }
    if (bulkInputRef.current) bulkInputRef.current.value = '';
  };

  const removeBulkFile = (index: number) => {
    setBulkFiles(prev => prev.filter((_, i) => i !== index));
  };

  const processBulkImport = async () => {
    if (bulkFiles.length === 0) return;
    
    setIsBulkProcessing(true);
    setBulkProgress({
      current: 0,
      total: bulkFiles.length,
      currentFile: bulkFiles[0].name,
      completed: [],
      errors: []
    });

    const token = localStorage.getItem('authToken');
    const collectedInvoices: Invoice[] = [];
    
    for (let i = 0; i < bulkFiles.length; i++) {
      const file = bulkFiles[i];
      
      setBulkProgress(prev => prev ? ({
        ...prev,
        current: i + 1,
        currentFile: file.name
      }) : null);

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('prefix', prefix);
        formData.append('type', 'ausgangsrechnungen');

        // KI-Analyse aufrufen
        const res = await fetch(appendPrefix('/api/analyze/invoice-vision-ar'), {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });

        if (!res.ok) {
          throw new Error('Analyse fehlgeschlagen');
        }

        const data = await res.json();
        
        if (data.invoice) {
          // Rechnung als Erfasst anlegen
          const invoice: Invoice = {
            id: `bulk-ar-${Date.now()}-${i}`,
            type: 'outgoing',
            number: data.invoice.number || data.invoice.invoiceNumber || `AR-BULK-${Date.now()}-${i}`,
            customer: data.invoice.customer || data.invoice.recipient || 'Unbekannt',
            amount: parseFloat(data.invoice.amount || data.invoice.grossAmount || data.invoice.totalAmount) || 0,
            netAmount: parseFloat(data.invoice.netAmount) || 0,
            taxAmount: parseFloat(data.invoice.taxAmount || data.invoice.vatAmount) || 0,
            vatRate: parseFloat(data.invoice.taxRate || data.invoice.vatRate) || 20,
            date: data.invoice.date || data.invoice.invoiceDate || new Date().toISOString().split('T')[0],
            dueDate: data.invoice.dueDate || new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
            status: InvoiceStatus.CAPTURED,
            fileUrl: data.fileUrl || '',
            fileName: data.savedFileName || file.name,
            createdBy: 'Stapelimport'
          };
          
          collectedInvoices.push(invoice);
          
          setBulkProgress(prev => prev ? ({
            ...prev,
            completed: [...prev.completed, file.name]
          }) : null);
        } else {
          throw new Error('Keine Daten erkannt');
        }
      } catch (error: any) {
        console.error(`Fehler bei ${file.name}:`, error);
        setBulkProgress(prev => prev ? ({
          ...prev,
          errors: [...prev.errors, `${file.name}: ${error.message || 'Fehler'}`]
        }) : null);
      }

      // Kleine Pause zwischen Dateien
      if (i < bulkFiles.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    // BATCH: Alle gesammelten Rechnungen gestaffelt hinzufügen
    if (collectedInvoices.length > 0) {
      console.log(`📦 AR Stapelimport: ${collectedInvoices.length} Rechnungen syncen...`);
      for (let j = 0; j < collectedInvoices.length; j++) {
        onAddInvoice(collectedInvoices[j]);
        if (j > 0 && j % 5 === 0) {
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }
    }

    setIsBulkProcessing(false);
    
    // Nach Abschluss: Zur Erfasst-Tab wechseln
    if (bulkProgress?.completed.length) {
      setFilter('captured'); setCurrentPage(1);
    }
  };

  const closeBulkImport = () => {
    setIsBulkImportOpen(false);
    setBulkFiles([]);
    setBulkProgress(null);
    setIsBulkProcessing(false);
  };

  // SELECTION HANDLERS
  const handleSelectAll = () => {
      if (selectedIds.length === filteredInvoices.length) {
          setSelectedIds([]);
      } else {
          setSelectedIds(filteredInvoices.map(i => i.id));
      }
  };

  const handleSelectOne = (id: string) => {
      if (selectedIds.includes(id)) {
          setSelectedIds(selectedIds.filter(sid => sid !== id));
      } else {
          setSelectedIds([...selectedIds, id]);
      }
  };

  const handleBulkDelete = () => {
      if (confirm(`${selectedIds.length} Rechnungen löschen?`)) {
          selectedIds.forEach(id => onDeleteInvoice && onDeleteInvoice(id));
          setSelectedIds([]);
      }
  };

  const handleViewInvoice = (inv: Invoice) => {
      setEditingId(inv.id);
      setCustomer(inv.customer || '');
      setSelectedContactId(inv.contactId || '');
      setSelectedOfferId(inv.offerId || '');
      setCustomerNumber(inv.customerNumber || '');
      setShowCustomerNumber(inv.showCustomerNumber !== false);
      setShowQrCode(inv.showQrCode !== false);
      setCustomerAddress(inv.customerAddress || '');
      setCustomerUID(inv.customerUID || '');
      setDate(inv.date || new Date().toISOString().split('T')[0]);
      setDueDate(inv.dueDate || '');
      setSelectedProjectId(inv.projectId || '');
      setLocationAddress(inv.locationAddress || '');
      setCurrentStatus(inv.status);
      setCurrentNumber(inv.number);
      setIntroText(inv.introText || DEFAULT_INTRO);
      setFooterText(inv.footerText || DEFAULT_FOOTER);
      setItems(inv.items || []);
      setShowServicePeriod(!!(inv.servicePeriodFrom || inv.servicePeriodTo));
      setServicePeriodFrom(inv.servicePeriodFrom || '');
      setServicePeriodTo(inv.servicePeriodTo || '');
      setIsReverseCharge(inv.isReverseCharge || false);
      setShowOrtstaxe(!!(inv.ortstaxeValue));
      setOrtstaxeType(inv.ortstaxeType || 'percent');
      setOrtstaxeValue(inv.ortstaxeValue || 0);
      setIsModalOpen(true);
  };

  // Sync Date change
  const handlePaidDateChange = (invoice: Invoice, dateVal: string) => {
      const updatedInv = { ...invoice };

      if (dateVal) {
          // Mark as Paid
          updatedInv.paidDate = dateVal;
          updatedInv.status = InvoiceStatus.PAID;
          updatedInv.paidAmount = invoice.amount; // Assume full payment
          
          // Add to history
          const newRecord: PaymentRecord = {
              id: `pay-manual-${Date.now()}`,
              date: dateVal,
              amount: invoice.amount,
              type: 'full',
              recordedBy: 'Manual Input'
          };
          updatedInv.paymentHistory = [...(invoice.paymentHistory || []), newRecord];

      } else {
          // Unmark / Clear
          updatedInv.paidDate = undefined;
          updatedInv.status = InvoiceStatus.SENT; // Revert to sent
          updatedInv.paidAmount = 0;
          // Optionally remove last manual payment record, but simpler to just reset amount/status
      }
      onUpdateInvoice(updatedInv);
  };

  // Auto-fill address when Project is selected
  useEffect(() => {
      if (selectedProjectId) {
          const proj = projects.find(p => p.id === selectedProjectId);
          if (proj) setLocationAddress(proj.address);
      } else {
          setLocationAddress('');
      }
  }, [selectedProjectId, projects]);

  // Auto-fill customer data when Contact is selected
  useEffect(() => {
      if (selectedContactId) {
          const contact = contacts.find(c => c.id === selectedContactId);
          if (contact) {
              setCustomer(contact.companyName || `${contact.firstName} ${contact.lastName}`);
              setCustomerAddress(`${contact.address}, ${contact.zip} ${contact.city}`);
              setCustomerNumber(contact.customerNumber || '');
              setCustomerUID(contact.uid || '');
          }
      }
  }, [selectedContactId, contacts]);

  // Generate EPC QR-Code for live preview
  useEffect(() => {
      // === AUTOMATISCHES MAHNWESEN ===
      // Prüft überfällige Rechnungen und eskaliert Status automatisch
      const ds = companySettings?.dunningSettings;
      if (!ds?.enabled) return;
      
      const now = new Date();
      const updated: Invoice[] = [];
      
      invoices.forEach(inv => {
        if (!inv.dueDate || inv.type !== 'outgoing') return;
        if ([InvoiceStatus.PAID, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.CANCELLED, InvoiceStatus.DRAFT].includes(inv.status as InvoiceStatus)) return;
        
        const due = new Date(inv.dueDate);
        const daysPastDue = Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
        
        if (daysPastDue <= 0) return; // Noch nicht fällig
        
        const currentLevel = inv.dunningLevel || 0;
        let newLevel = currentLevel;
        let newStatus = inv.status;
        
        // Eskalationslogik
        const reminderAfter = ds.reminderDaysAfterDue ?? 3;
        const d1After = reminderAfter + (ds.dunning1DaysAfterReminder ?? 7);
        const d2After = d1After + (ds.dunning2DaysAfterDunning1 ?? 14);
        const legalAfter = d2After + (ds.legalDaysAfterDunning2 ?? 14);
        
        if (daysPastDue >= legalAfter && currentLevel < 4) {
          // NICHT automatisch auf "Legal" setzen - nur vorbereiten
          newLevel = 3; // Bleibt auf 2. Mahnung, Legal wird manuell
          newStatus = InvoiceStatus.DUNNING_2;
        } else if (daysPastDue >= d2After && currentLevel < 3) {
          newLevel = 3;
          newStatus = InvoiceStatus.DUNNING_2;
        } else if (daysPastDue >= d1After && currentLevel < 2) {
          newLevel = 2;
          newStatus = InvoiceStatus.DUNNING_1;
        } else if (daysPastDue >= reminderAfter && currentLevel < 1) {
          newLevel = 1;
          newStatus = InvoiceStatus.REMINDER;
        }
        
        if (newLevel > currentLevel) {
          updated.push({
            ...inv,
            status: newStatus,
            dunningLevel: newLevel as any,
            dunningHistory: [
              ...(inv.dunningHistory || []),
              {
                id: `auto-${Date.now()}-${inv.id}`,
                date: now.toISOString().split('T')[0],
                level: newLevel === 1 ? 'reminder' : newLevel === 2 ? 'dunning1' : 'dunning2',
                sentVia: ds.autoSendEmails ? 'email' : 'manual',
                sentBy: 'System (automatisch)',
                notes: `Automatisch eskaliert (${daysPastDue} Tage überfällig)`
              }
            ]
          });
        }
      });
      
      // Batch-Update
      if (updated.length > 0) {
        console.log(`⚠️ Mahnwesen: ${updated.length} Rechnungen eskaliert`);
        updated.forEach(inv => onUpdateInvoice(inv));
      }
  }, [invoices, companySettings?.dunningSettings]); // Bei jeder Rechnungsänderung oder Mahnwesen-Konfigänderung prüfen

  // Generate EPC QR-Code for live preview
  useEffect(() => {
      const generateQRCode = async () => {
          if (!showQrCode || !companySettings?.iban || !companySettings?.bic) {
              setQrCodeDataUrl('');
              return;
          }
          
          try {
              // EPC QR-Code Format (European Payments Council)
              const epcData = [
                  'BCD',                                          // Service Tag
                  '002',                                          // Version
                  '1',                                            // Encoding (UTF-8)
                  'SCT',                                          // Identification
                  companySettings.bic || '',                      // BIC
                  (companySettings.name || 'Empfänger').substring(0, 70), // Name (max 70)
                  (companySettings.iban || '').replace(/\s/g, ''), // IBAN
                  `EUR${grossTotal.toFixed(2)}`,                  // Amount
                  '',                                             // Purpose (AT: leer)
                  (currentNumber || 'ENTWURF').substring(0, 25),  // Reference (max 25)
                  `Rechnung ${currentNumber || 'ENTWURF'}`.substring(0, 140), // Remittance (max 140)
                  ''                                              // Information (optional)
              ].join('\n');

              const qrDataUrl = await QRCode.toDataURL(epcData, {
                  errorCorrectionLevel: 'M',
                  margin: 1,
                  width: 150,
                  color: { dark: '#1e293b', light: '#ffffff' }
              });
              
              setQrCodeDataUrl(qrDataUrl);
          } catch (error) {
              console.warn('QR-Code Generierung fehlgeschlagen:', error);
              setQrCodeDataUrl('');
          }
      };
      
      generateQRCode();
  }, [showQrCode, companySettings, grossTotal, currentNumber]);

  const handleAddItem = () => {
      setItems([...items, { id: Date.now().toString(), description: '', quantity: 1, unitType: 'piece', unitPriceNet: 0, taxRate: isReverseCharge ? 0 : 20, totalNet: 0, totalGross: 0 }]);
  };

  const handleRemoveItem = (id: string) => {
      if (items.length > 1) {
          setItems(items.filter(i => i.id !== id));
      }
  };

  const calculateDaysBetween = (start: string, end: string): number => {
      if (!start || !end) return 0;
      const d1 = new Date(start);
      const d2 = new Date(end);
      const diffTime = Math.abs(d2.getTime() - d1.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
      return diffDays + 1; // Inclusive start date
  };

  const handleUpdateItem = (id: string, field: keyof InvoiceItem, value: any) => {
      setItems(items.map(item => {
          if (item.id === id) {
              let updatedItem = { ...item, [field]: value };
              
              // Katalog-Autocomplete: Bei Auswahl einer Leistung Preis/Einheit übernehmen
              if (field === 'description' && serviceCatalog.length > 0) {
                  const matchedService = serviceCatalog.find(s => s.title === value);
                  if (matchedService) {
                      updatedItem.unitPriceNet = matchedService.unitPrice;
                      updatedItem.unitType = matchedService.unitType;
                      updatedItem.taxRate = isReverseCharge ? 0 : (matchedService.taxRate ?? 20);
                      if (matchedService.description) updatedItem.notes = matchedService.description;
                  }
              }
              
              // Auto-calculate quantity if unitType is 'days' and dates change
              if (updatedItem.unitType === 'days' && (field === 'dateFrom' || field === 'dateTo')) {
                  if (updatedItem.dateFrom && updatedItem.dateTo) {
                      const days = calculateDaysBetween(updatedItem.dateFrom, updatedItem.dateTo);
                      updatedItem.quantity = days > 0 ? days : 1;
                  }
              }

              // Recalculate totals for this item
              updatedItem.totalNet = updatedItem.quantity * updatedItem.unitPriceNet;
              updatedItem.totalGross = updatedItem.totalNet * (1 + updatedItem.taxRate / 100);
              return updatedItem;
          }
          return item;
      }));
  };
  
  // --- TEILRECHNUNGS-LOGIK ---
  // Berechnet bisherige Teilrechnungen für ein Angebot
  const getPreviousPartialInvoices = (offerId: string) => {
      if (!offerId) return [];
      return invoices
          .filter(inv => 
              inv.offerId === offerId && 
              inv.id !== editingId &&  // Aktuelle Rechnung ausschließen
              inv.isPartialInvoice === true
          )
          .sort((a, b) => (a.partialInvoiceNumber || 0) - (b.partialInvoiceNumber || 0));
  };
  
  // Berechnet die nächste Teilrechnungsnummer
  const getNextPartialInvoiceNumber = (offerId: string) => {
      const prevInvoices = getPreviousPartialInvoices(offerId);
      if (prevInvoices.length === 0) return 1;
      const maxNumber = Math.max(...prevInvoices.map(inv => inv.partialInvoiceNumber || 0));
      return maxNumber + 1;
  };
  
  // Berechnet die Summe der bisherigen Teilrechnungen
  const getPreviousPartialInvoicesTotal = (offerId: string) => {
      const prevInvoices = getPreviousPartialInvoices(offerId);
      return prevInvoices.reduce((sum, inv) => sum + (inv.netAmount || 0), 0);
  };
  
  // Holt die Auftragssumme aus dem Angebot
  const getContractAmount = (offerId: string) => {
      const offer = offers.find(o => o.id === offerId);
      return offer?.netAmount || 0;
  };
  
  // Berechnet die Gesamtsumme aller Rechnungen für eine Angebotsgruppe
  const getTotalInvoicedAmount = (offerId: string, excludeInvoiceId?: string) => {
      if (!offerId) return 0;
      
      // Hole Hauptangebot + alle Zusatzangebote
      const mainOffer = offers.find(o => o.id === offerId);
      const isMainOffer = mainOffer && !mainOffer.parentOfferId;
      
      // Wenn es ein Hauptangebot ist, alle verknüpften IDs sammeln
      const allOfferIds = isMainOffer 
          ? [offerId, ...offers.filter(o => o.parentOfferId === offerId).map(o => o.id)]
          : [offerId];
      
      return invoices
          .filter(inv => 
              allOfferIds.includes(inv.offerId || '') && 
              inv.id !== excludeInvoiceId
          )
          .reduce((sum, inv) => sum + (inv.netAmount || 0), 0);
  };
  
  // Berechnet den Gesamtbetrag einer Angebotsgruppe
  const getGroupContractAmount = (offerId: string) => {
      const mainOffer = offers.find(o => o.id === offerId);
      if (!mainOffer) return 0;
      
      const isMainOffer = !mainOffer.parentOfferId;
      if (!isMainOffer) return mainOffer.netAmount || 0;
      
      const subOffers = offers.filter(o => o.parentOfferId === offerId);
      return mainOffer.netAmount + subOffers.reduce((sum, o) => sum + (o.netAmount || 0), 0);
  };
  
  // Prüft ob ein Angebot vollständig abgerechnet ist und aktualisiert den Status
  const checkAndUpdateOfferStatus = (offerId: string, newInvoiceAmount: number): { exceeded: boolean; difference: number } => {
      if (!offerId || !onUpdateOffer) return { exceeded: false, difference: 0 };
      
      const offer = offers.find(o => o.id === offerId);
      if (!offer) return { exceeded: false, difference: 0 };
      
      // Für Hauptangebote: Gesamtsumme der Gruppe betrachten
      const isMainOffer = !offer.parentOfferId;
      const contractAmount = isMainOffer ? getGroupContractAmount(offerId) : (offer.netAmount || 0);
      const previouslyInvoiced = getTotalInvoicedAmount(offerId, editingId || undefined);
      const totalInvoiced = previouslyInvoiced + newInvoiceAmount;
      const difference = totalInvoiced - contractAmount;
      
      // Hole alle Angebote der Gruppe für Status-Update
      const subOffers = isMainOffer ? offers.filter(o => o.parentOfferId === offerId) : [];
      const allGroupOffers = isMainOffer ? [offer, ...subOffers] : [offer];
      
      // Toleranz von 1 Cent für Rundungsfehler
      const tolerance = 0.01;
      
      const updateAllStatus = (newStatus: OfferStatus) => {
          allGroupOffers.forEach(o => {
              onUpdateOffer({ ...o, status: newStatus });
          });
      };
      
      if (totalInvoiced > contractAmount + tolerance) {
          // Überschritten!
          console.log(`⚠️ Angebot ${offer.number} ÜBERSCHRITTEN (${totalInvoiced.toFixed(2)}€ / ${contractAmount.toFixed(2)}€) → Differenz: +${difference.toFixed(2)}€`);
          updateAllStatus(OfferStatus.EXCEEDED);
          return { exceeded: true, difference };
      } else if (totalInvoiced >= contractAmount - tolerance) {
          // Vollständig abgerechnet
          console.log(`✅ Angebot ${offer.number} vollständig abgerechnet (${totalInvoiced.toFixed(2)}€ / ${contractAmount.toFixed(2)}€) → Status: Abgeschlossen`);
          updateAllStatus(OfferStatus.COMPLETED);
          return { exceeded: false, difference: 0 };
      } else if (totalInvoiced > 0) {
          // Teilabgerechnet
          console.log(`📊 Angebot ${offer.number} teilabgerechnet (${totalInvoiced.toFixed(2)}€ / ${contractAmount.toFixed(2)}€) → Status: Teilabgerechnet`);
          updateAllStatus(OfferStatus.PARTIAL);
          return { exceeded: false, difference: 0 };
      }
      
      return { exceeded: false, difference: 0 };
  };
  
  // --- BILLING LOGIC ---
  const handleOpenBillingModal = () => {
      if (!selectedOfferId) return;
      const mainOffer = offers.find(o => o.id === selectedOfferId);
      if (!mainOffer) return;

      // Hole Hauptangebot + alle Zusatzangebote
      const subOffers = offers.filter(o => o.parentOfferId === selectedOfferId);
      const allOffers = [mainOffer, ...subOffers];
      const allOfferIds = allOffers.map(o => o.id);

      // Calculate previously billed amounts for each item (über alle verknüpften Angebote)
      const prevBilledMap: Record<string, number> = {};
      
      invoices
        .filter(inv => allOfferIds.includes(inv.offerId || '') && inv.id !== editingId)
        .forEach(inv => {
            inv.items?.forEach(item => {
                if (item.offerItemId) {
                    prevBilledMap[item.offerItemId] = (prevBilledMap[item.offerItemId] || 0) + item.totalNet;
                }
            });
        });

      // Sammle alle Positionen aus allen verknüpften Angeboten
      const allItems: BillingItem[] = [];
      
      allOffers.forEach((offer, offerIndex) => {
          offer.items.forEach(item => {
              const billed = prevBilledMap[item.id] || 0;
              allItems.push({
                  ...item,
                  offerItemId: item.id,
                  id: `bill-${Date.now()}-${offer.id}-${item.id}`,
                  originalQty: item.quantity,
                  originalPrice: item.unitPriceNet,
                  previouslyBilledNet: billed,
                  billingMode: 'remaining',
                  billPercent: 100,
                  totalNet: Math.max(0, item.totalNet - billed),
                  quantity: item.quantity, 
                  unitPriceNet: item.unitPriceNet,
                  // Markierung für Zusatzangebot (visuell unterscheiden)
                  description: offerIndex > 0 
                      ? `[${offer.number}] ${item.description}` 
                      : item.description
              });
          });
      });

      // Adjust defaults logic
      const calculatedItems = allItems.map(item => {
          const remainingAmount = Math.max(0, (item.originalQty! * item.originalPrice!) - (item.previouslyBilledNet || 0));
          return {
              ...item,
              totalNet: remainingAmount,
              totalGross: remainingAmount * (1 + item.taxRate/100)
          };
      });

      setBillingItems(calculatedItems);
      setIsBillingModalOpen(true);
  };

  const handleUpdateBillingItem = (idx: number, field: keyof BillingItem, val: any) => {
      const newItems = [...billingItems];
      const item = { ...newItems[idx], [field]: val };
      
      const totalOriginalNet = (item.originalQty! * item.originalPrice!);
      const remainingNet = Math.max(0, totalOriginalNet - (item.previouslyBilledNet || 0));

      if (field === 'billingMode') {
          if (val === 'full') {
              item.totalNet = totalOriginalNet;
          } else if (val === 'remaining') {
              item.totalNet = remainingNet;
          } else if (val === 'manual_percent') {
              item.billPercent = 50;
              item.totalNet = remainingNet * 0.5;
          } else {
              item.totalNet = 0; // manual amount
          }
      }

      if (field === 'billPercent' && item.billingMode === 'manual_percent') {
          item.totalNet = remainingNet * (val / 100);
      }

      // Sync gross
      item.totalGross = item.totalNet * (1 + item.taxRate / 100);
      newItems[idx] = item;
      setBillingItems(newItems);
  };

  const applyBillingItems = () => {
      const convertedItems: InvoiceItem[] = billingItems
        .filter(bi => bi.totalNet !== 0) // Only include items with value
        .map(bi => ({
            id: bi.id,
            offerItemId: bi.offerItemId,
            description: bi.description,
            notes: bi.billingMode === 'remaining' ? 'Schlussrechnung' : bi.billingMode === 'full' ? '' : `Teilrechnung`,
            // If it's a flat amount billing, we set qty 1 and unit price = total
            quantity: 1,
            unitType: 'flat',
            unitPriceNet: bi.totalNet,
            taxRate: bi.taxRate,
            totalNet: bi.totalNet,
            totalGross: bi.totalGross
        }));
      
      if (convertedItems.length > 0) {
          setItems(convertedItems);
      }
      setIsBillingModalOpen(false);
  };

  const handleSave = async () => {
      if (!customer || items.some(i => !i.description || i.totalNet === 0)) {
          return alert("Bitte Kunden und gültige Positionen angeben.");
      }

      setIsSaving(true); // Loading Start

      // Logic: If editing a SENT invoice, revert to CAPTURED so it can be re-sent or just stored as updated.
      let newStatus = currentStatus;
      if (editingId && currentStatus === InvoiceStatus.SENT) {
          newStatus = InvoiceStatus.CAPTURED;
      }

      // Finde Angebot- und Projekt-Namen für PDF
      const selectedOffer = offers.find(o => o.id === selectedOfferId);
      const selectedProject = projects.find(p => p.id === selectedProjectId);

      // Fortlaufende Nummerierung: Nur bei neuer Rechnung generieren
      const invoiceNumber = editingId ? currentNumber : generateNextInvoiceNumber();

      const invoiceData: Invoice = {
          id: editingId || `ar-${Date.now()}`,
          type: 'outgoing',
          number: invoiceNumber,
          customer: customer,
          contactId: selectedContactId,
          offerId: selectedOfferId,
          // @ts-ignore - Zusatzfelder für PDF
          offerNumber: selectedOffer?.number || '',
          customerNumber: customerNumber,
          showCustomerNumber: showCustomerNumber,
          showQrCode: showQrCode,
          customerAddress: customerAddress,
          customerUID: customerUID,
          amount: grossTotal + (showOrtstaxe && ortstaxeValue > 0 ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue / 100 : ortstaxeValue) : 0),
          netAmount: netTotal,
          taxAmount: taxTotal,
          items: items,
          date: date,
          dueDate: dueDate,
          status: newStatus,
          projectId: selectedProjectId,
          // @ts-ignore - Zusatzfeld für PDF
          projectName: selectedProject?.name || '',
          locationAddress: locationAddress,
          category: 'Leistung',
          createdBy: editingId ? undefined : 'System',
          introText: introText,
          footerText: footerText,
          // Leistungszeitraum
          servicePeriodFrom: showServicePeriod ? servicePeriodFrom : undefined,
          servicePeriodTo: showServicePeriod ? servicePeriodTo : undefined,
          // Reverse Charge & Ortstaxe
          isReverseCharge: isReverseCharge || undefined,
          ortstaxeType: showOrtstaxe ? ortstaxeType : undefined,
          ortstaxeValue: showOrtstaxe ? ortstaxeValue : undefined,
          ortstaxeAmount: showOrtstaxe ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue / 100 : ortstaxeValue) : undefined,
          // Teilrechnungs-Felder
          isPartialInvoice: isPartialInvoice,
          isFinalInvoice: isFinalInvoice,
          showContractDetails: showContractDetails,
          simplePartialInvoice: simplePartialInvoice,
          partialInvoiceNumber: isPartialInvoice ? getNextPartialInvoiceNumber(selectedOfferId) : undefined,
          contractAmount: isPartialInvoice ? getContractAmount(selectedOfferId) : undefined
      };

      // PDF im Backend generieren
      if (companySettings) {
          try {
              console.log('📄 Generiere PDF im Backend...');
              const response = await fetch(`${getApiUrl()}/invoices/outgoing/generate-pdf?prefix=${encodeURIComponent(prefix)}`, {
                  method: 'POST',
                  headers: {
                      'Content-Type': 'application/json',
                      'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                  },
                  body: JSON.stringify({ invoice: invoiceData })
              });
              
              if (response.ok) {
                  const result = await response.json();
                  invoiceData.fileUrl = result.fileUrl;
                  console.log('✅ PDF generiert:', result.fileUrl);
                  
                  // PDF zum Download anbieten
                  const downloadLink = document.createElement('a');
                  downloadLink.href = getUploadUrl(result.fileUrl);
                  downloadLink.download = result.fileName || `Rechnung_${invoiceData.number}.pdf`;
                  downloadLink.target = '_blank';
                  document.body.appendChild(downloadLink);
                  downloadLink.click();
                  document.body.removeChild(downloadLink);
              } else {
                  console.error('PDF-Generierung fehlgeschlagen:', await response.text());
                  // Fallback: Lokale PDF-Generierung
                  const blob = await createOutgoingInvoicePDFBlob(invoiceData, companySettings);
                  if (blob) {
                      const downloadLink = document.createElement('a');
                      downloadLink.href = URL.createObjectURL(blob);
                      downloadLink.download = `Rechnung_${invoiceData.number}.pdf`;
                      document.body.appendChild(downloadLink);
                      downloadLink.click();
                      document.body.removeChild(downloadLink);
                      
                      const safeCustomer = (customer || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, '_').substring(0, 30);
                      const safeNumber = (invoiceData.number || '').replace(/[^a-zA-Z0-9\-]/g, '_');
                      const customName = `AR_${date}_${safeCustomer}_${safeNumber}`;
                      const file = new File([blob], `Rechnung_${invoiceData.number}.pdf`, { type: 'application/pdf' });
                      const uploadResult = await uploadFileToServer(file, 'ausgangsrechnungen', customName, prefix);
                      invoiceData.fileUrl = uploadResult.fileUrl || uploadResult.url;
                  }
              }
          } catch(e) {
              console.error("PDF generation failed", e);
              setIsSaving(false);
              alert("PDF-Generierung fehlgeschlagen. Bitte versuchen Sie es erneut.");
              return;
          }
      }

      if (editingId) {
          onUpdateInvoice(invoiceData);
          setSuccessMsg("Rechnung aktualisiert & PDF heruntergeladen");
      } else {
          onAddInvoice(invoiceData);
          incrementInvoiceNumber(); // Fortlaufende Nummer hochzählen
          setSuccessMsg("Rechnung erstellt & PDF heruntergeladen");
      }

      // Prüfe ob Angebot vollständig/teilweise abgerechnet oder überschritten
      if (selectedOfferId) {
          const result = checkAndUpdateOfferStatus(selectedOfferId, netTotal);
          if (result.exceeded) {
              const offer = offers.find(o => o.id === selectedOfferId);
              setTimeout(() => {
                  alert(`⚠️ ACHTUNG: Angebot ${offer?.number || ''} wurde um ${result.difference.toFixed(2)}€ überschritten!\n\nBitte prüfen Sie, ob das Angebot angepasst werden muss.`);
              }, 100);
          }
      }

      setIsSaving(false); // Loading Ende
      setIsModalOpen(false);
      resetForm();
      setTimeout(() => setSuccessMsg(null), 3000);
  };

  const resetForm = () => {
      setEditingId(null);
      setCustomer('');
      setSelectedContactId('');
      setSelectedOfferId('');
      setCustomerAddress('');
      setCustomerNumber('');
      setCustomerUID('');
      setShowCustomerNumber(true);
      setShowQrCode(true);
      setCurrentStatus(InvoiceStatus.DRAFT);
      setCurrentNumber('');
      setDate(new Date().toISOString().split('T')[0]);
      setDueDate(new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]);
      setSelectedProjectId('');
      setLocationAddress('');
      setIntroText(DEFAULT_INTRO);
      setFooterText(DEFAULT_FOOTER);
      setIsPartialInvoice(false);
      setIsFinalInvoice(false);
      setShowContractDetails(true);
      setSimplePartialInvoice(false);
      setIsReverseCharge(false);
      setShowOrtstaxe(false);
      setOrtstaxeType('percent');
      setOrtstaxeValue(0);
      setShowServicePeriod(false);
      setServicePeriodFrom('');
      setServicePeriodTo('');
      setItems([{ id: '1', description: '', quantity: 1, unitType: 'piece', unitPriceNet: 0, taxRate: 20, totalNet: 0, totalGross: 0 }]);
  };

  // Vorschau mit aktuellem Design öffnen
  const handlePreview = async () => {
      // Bei importierten Rechnungen: vorhandene PDF direkt anzeigen
      if (editingId) {
          const existingInv = invoices.find(i => i.id === editingId);
          if (existingInv?.fileUrl && (existingInv.createdBy === 'Stapelimport' || existingInv.createdBy === 'Import')) {
              window.open(getUploadUrl(existingInv.fileUrl), '_blank');
              return;
          }
      }

      // Finde Projekt- und Angebots-Namen
      const project = projects.find(p => p.id === selectedProjectId);
      const selectedOffer = offers.find(o => o.id === selectedOfferId);

      const invoiceForPreview: Invoice = {
          id: editingId || 'preview',
          type: 'outgoing',
          number: currentNumber || generateNextInvoiceNumber(),
          date,
          dueDate,
          customer,
          customerAddress,
          customerNumber: showCustomerNumber ? customerNumber : undefined,
          customerUID,
          contactId: selectedContactId,
          offerId: selectedOfferId,
          offerNumber: selectedOffer?.number || '',
          projectId: selectedProjectId,
          projectName: project?.name,
          locationAddress,
          introText,
          footerText,
          servicePeriodFrom: showServicePeriod ? servicePeriodFrom : undefined,
          servicePeriodTo: showServicePeriod ? servicePeriodTo : undefined,
          isReverseCharge: isReverseCharge || undefined,
          ortstaxeType: showOrtstaxe ? ortstaxeType : undefined,
          ortstaxeValue: showOrtstaxe ? ortstaxeValue : undefined,
          ortstaxeAmount: showOrtstaxe ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue / 100 : ortstaxeValue) : undefined,
          items,
          status: currentStatus,
          amount: grossTotal + (showOrtstaxe && ortstaxeValue > 0 ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue / 100 : ortstaxeValue) : 0),
          netAmount: netTotal,
          taxAmount: taxTotal,
          showCustomerNumber,
          showQrCode,
          // Teilrechnungs-Felder
          isPartialInvoice,
          isFinalInvoice,
          showContractDetails,
          simplePartialInvoice,
          partialInvoiceNumber: isPartialInvoice ? getNextPartialInvoiceNumber(selectedOfferId) : undefined,
          contractAmount: isPartialInvoice ? getContractAmount(selectedOfferId) : undefined
      };

      try {
          // HTML vom Backend holen (gleiches Template wie PDF!)
          const response = await fetch(`${getApiUrl()}/invoices/outgoing/preview-html?prefix=${encodeURIComponent(prefix)}`, {
              method: 'POST',
              headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${localStorage.getItem('authToken')}`
              },
              body: JSON.stringify({ invoice: invoiceForPreview })
          });
          
          if (!response.ok) throw new Error('Preview failed');
          const data = await response.json();
          
          const previewWindow = window.open('', '_blank', 'width=900,height=1100');
          if (previewWindow) {
              previewWindow.document.write(data.html);
              previewWindow.document.close();
          }
      } catch (error) {
          console.error('Preview error:', error);
          alert('Vorschau konnte nicht geladen werden');
      }
  };

  // Live-Vorschau HTML vom Backend holen (debounced)
  const updateLivePreview = useCallback(async () => {
      if (!isModalOpen) return;
      
      const project = projects.find(p => p.id === selectedProjectId);
      const selectedOffer = offers.find(o => o.id === selectedOfferId);

      const invoiceForPreview: Invoice = {
          id: editingId || 'preview',
          type: 'outgoing',
          number: currentNumber || generateNextInvoiceNumber(),
          date,
          dueDate,
          customer,
          customerAddress,
          customerNumber: showCustomerNumber ? customerNumber : undefined,
          customerUID,
          contactId: selectedContactId,
          offerId: selectedOfferId,
          offerNumber: selectedOffer?.number || '',
          projectId: selectedProjectId,
          projectName: project?.name,
          locationAddress,
          introText,
          footerText,
          servicePeriodFrom: showServicePeriod ? servicePeriodFrom : undefined,
          servicePeriodTo: showServicePeriod ? servicePeriodTo : undefined,
          isReverseCharge: isReverseCharge || undefined,
          ortstaxeType: showOrtstaxe ? ortstaxeType : undefined,
          ortstaxeValue: showOrtstaxe ? ortstaxeValue : undefined,
          ortstaxeAmount: showOrtstaxe ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue / 100 : ortstaxeValue) : undefined,
          items,
          status: currentStatus,
          amount: grossTotal + (showOrtstaxe && ortstaxeValue > 0 ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue / 100 : ortstaxeValue) : 0),
          netAmount: netTotal,
          taxAmount: taxTotal,
          showCustomerNumber,
          showQrCode,
          isPartialInvoice,
          isFinalInvoice,
          showContractDetails,
          simplePartialInvoice,
          partialInvoiceNumber: isPartialInvoice ? getNextPartialInvoiceNumber(selectedOfferId) : undefined,
          contractAmount: isPartialInvoice ? getContractAmount(selectedOfferId) : undefined
      };

      try {
          setIsPreviewLoading(true);
          const response = await fetch(`${getApiUrl()}/invoices/outgoing/preview-html?prefix=${encodeURIComponent(prefix)}`, {
              method: 'POST',
              headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${localStorage.getItem('authToken')}`
              },
              body: JSON.stringify({ invoice: invoiceForPreview })
          });
          
          if (response.ok) {
              const data = await response.json();
              setLivePreviewHtml(data.html);
          }
      } catch (error) {
          console.error('Live preview error:', error);
      } finally {
          setIsPreviewLoading(false);
      }
  }, [isModalOpen, customer, customerAddress, customerUID, customerNumber, showCustomerNumber, date, dueDate, 
      selectedProjectId, selectedOfferId, selectedContactId, locationAddress, introText, footerText, items, 
      currentStatus, showQrCode, isPartialInvoice, isFinalInvoice, showContractDetails, simplePartialInvoice, editingId, currentNumber,
      grossTotal, netTotal, taxTotal, projects, offers, prefix]);

  // Live-Vorschau bei Änderungen aktualisieren (debounced)
  useEffect(() => {
      const timer = setTimeout(() => {
          updateLivePreview();
      }, 500); // 500ms debounce
      return () => clearTimeout(timer);
  }, [updateLivePreview]);

  const openCreateModal = () => {
      resetForm();
      setIsModalOpen(true);
  };

  const openEditModal = (inv: Invoice) => {
      setEditingId(inv.id);
      setCustomer(inv.customer || '');
      setSelectedContactId(inv.contactId || '');
      setSelectedOfferId(inv.offerId || '');
      setCustomerNumber(inv.customerNumber || '');
      setShowCustomerNumber(inv.showCustomerNumber !== false);
      setShowQrCode(inv.showQrCode !== false);
      setCustomerAddress(inv.customerAddress || '');
      setCustomerUID(inv.customerUID || '');
      setDate(inv.date);
      setDueDate(inv.dueDate);
      setSelectedProjectId(inv.projectId || '');
      setLocationAddress(inv.locationAddress || '');
      setCurrentStatus(inv.status);
      setCurrentNumber(inv.number);
      setIntroText(inv.introText || DEFAULT_INTRO);
      setFooterText(inv.footerText || DEFAULT_FOOTER);
      setShowServicePeriod(!!(inv.servicePeriodFrom || inv.servicePeriodTo));
      setServicePeriodFrom(inv.servicePeriodFrom || '');
      setServicePeriodTo(inv.servicePeriodTo || '');
      setIsReverseCharge(inv.isReverseCharge || false);
      setShowOrtstaxe(!!(inv.ortstaxeValue));
      setOrtstaxeType(inv.ortstaxeType || 'percent');
      setOrtstaxeValue(inv.ortstaxeValue || 0);
      setIsPartialInvoice(inv.isPartialInvoice || false);
      setIsFinalInvoice(inv.isFinalInvoice || false);
      setShowContractDetails(inv.showContractDetails !== false);
      setSimplePartialInvoice(inv.simplePartialInvoice || false);
      
      if (inv.items && inv.items.length > 0) {
          setItems(inv.items);
      } else {
          setItems([{ 
              id: '1', 
              description: inv.category || 'Leistung', 
              quantity: 1, 
              unitType: 'piece', 
              unitPriceNet: inv.netAmount || (inv.amount / 1.2), 
              taxRate: 20, 
              totalNet: inv.netAmount || (inv.amount / 1.2), 
              totalGross: inv.amount 
          }]);
      }
      setIsModalOpen(true);
  };

  // ========== EXTERNE RECHNUNG IMPORT ==========
  
  const resetImportForm = () => {
    setImportData({
      customer: '',
      number: '',
      amount: 0,
      netAmount: 0,
      taxAmount: 0,
      vatRate: 20,
      date: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
      projectId: '',
      status: InvoiceStatus.CAPTURED,
      fileUrl: ''
    });
    setImportFilePreview('');
    setImportFileType('');
    setImportFileName('');
    setImportStatus('');
    setIsDragOver(false);
  };

  const openImportModal = () => {
    resetImportForm();
    setIsImportModalOpen(true);
  };

  const processImportFile = async (file: File) => {
    try {
      setImportFilePreview(URL.createObjectURL(file));
      setImportFileType(file.type);
      setImportFileName(file.name);
      setImportStatus('Analysiere mit KI...');
      setIsImportAnalyzing(true);

      // KI-Analyse für externe AR - speichert auch die Datei
      const response = await authFetch(appendPrefix(`${getApiUrl()}/ai/analyze-outgoing-invoice`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: await fileToBase64(file),
          fileName: file.name,
          mimeType: file.type
        })
      });

      if (response.ok) {
        const result = await response.json();
        setImportData(prev => ({
          ...prev,
          customer: result.customer || prev.customer,
          number: result.number || prev.number,
          amount: result.amount ?? prev.amount,
          netAmount: result.netAmount ?? prev.netAmount,
          taxAmount: result.taxAmount ?? prev.taxAmount,
          vatRate: result.taxRate ?? prev.vatRate ?? 20,
          date: result.date || prev.date,
          dueDate: result.dueDate || prev.dueDate,
          iban: result.iban,
          bic: result.bic,
          fileUrl: result.fileUrl || prev.fileUrl
        }));

        if (result.fileUrl) {
          setImportFilePreview(getUploadUrl(result.fileUrl));
        }

        setImportStatus('✓ Analysiert');
        setTimeout(() => setImportStatus(''), 3000);
      } else {
        // Fallback: Nur hochladen ohne Analyse
        const uploadResult = await uploadFileToServer(file, 'ausgangsrechnungen', undefined, prefix);
        if (uploadResult?.fileUrl) {
          setImportData(prev => ({ ...prev, fileUrl: uploadResult.fileUrl }));
          setImportFilePreview(getUploadUrl(uploadResult.fileUrl));
        }
        setImportStatus('Hochgeladen (ohne KI)');
      }

      setIsImportAnalyzing(false);
    } catch (err) {
      console.error('Import Fehler:', err);
      setImportStatus('Fehler beim Import');
      setIsImportAnalyzing(false);
    }
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  };

  const handleImportDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processImportFile(e.dataTransfer.files[0]);
    }
  };

  const handleImportFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processImportFile(e.target.files[0]);
    }
  };

  const handleSaveImport = () => {
    if (!importData.customer || !importData.number) {
      alert('Bitte Kunde und Rechnungsnummer angeben.');
      return;
    }

    const newInvoice: Invoice = {
      id: `ar-ext-${Date.now()}`,
      type: 'outgoing',
      number: importData.number || `AR-EXT-${Date.now()}`,
      customer: importData.customer,
      contactId: importData.contactId,
      amount: importData.amount || 0,
      netAmount: importData.netAmount || 0,
      taxAmount: importData.taxAmount || 0,
      vatRate: importData.vatRate || 20,
      date: importData.date || new Date().toISOString().split('T')[0],
      dueDate: importData.dueDate || new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
      status: importData.status || InvoiceStatus.CAPTURED,
      projectId: importData.projectId,
      fileUrl: importData.fileUrl,
      iban: importData.iban,
      bic: importData.bic,
      category: 'Externe Rechnung',
      isExternal: true,
      originalFileName: importFileName,
      createdBy: 'Import'
    };

    onAddInvoice(newInvoice);
    
    if (addAuditLog) {
      addAuditLog('create', 'invoice', newInvoice.id, `Externe AR ${newInvoice.number} importiert`);
    }

    setSuccessMsg(`Externe Rechnung ${newInvoice.number} importiert!`);
    setTimeout(() => setSuccessMsg(null), 3000);
    
    setIsImportModalOpen(false);
    resetImportForm();
  };

  // ========== ENDE IMPORT ==========

  const handleDelete = (inv: Invoice) => {
      if (confirm(`Rechnung ${inv.number} wirklich löschen?`)) {
          if (onDeleteInvoice) onDeleteInvoice(inv.id);
      }
  };

  const handleStorno = async (inv: Invoice) => {
      if (inv.status === InvoiceStatus.CANCELLED) return;
      if (!confirm(`Rechnung ${inv.number} wirklich stornieren?\n\nEs wird eine Storno-Rechnung mit negativem Betrag erstellt.`)) return;
      
      try {
          // Nächste Rechnungsnummer holen
          const settings = companySettings || {} as any;
          const nextNum = (settings.nextInvoiceNumber || 1);
          const year = new Date().getFullYear();
          const stornoNumber = `RE-${year}-${String(nextNum).padStart(4, '0')}-STORNO`;
          
          // Storno-Rechnung erstellen (negative Beträge)
          const stornoInvoice: Invoice = {
              id: `inv-storno-${Date.now()}`,
              number: stornoNumber,
              type: 'outgoing',
              contactId: inv.contactId,
              customer: inv.customer,
              customerAddress: inv.customerAddress,
              customerUID: inv.customerUID,
              customerNumber: inv.customerNumber,
              projectId: inv.projectId,
              costCenterId: inv.costCenterId,
              locationAddress: inv.locationAddress,
              amount: -(inv.amount || 0),
              netAmount: -(inv.netAmount || 0),
              vatAmount: -(inv.vatAmount || 0),
              taxRate: inv.taxRate,
              vatRate: inv.vatRate,
              isReverseCharge: inv.isReverseCharge,
              isIntraEU: inv.isIntraEU,
              euCountryCode: inv.euCountryCode,
              description: `Stornorechnung zu ${inv.number}`,
              introText: `Hiermit stornieren wir unsere Rechnung ${inv.number} vom ${inv.date}.`,
              footerText: inv.footerText,
              items: (inv.items || []).map(item => ({
                  ...item,
                  quantity: item.quantity,
                  unitPriceNet: -(item.unitPriceNet || 0),
                  totalNet: -(item.totalNet || 0),
                  totalGross: -(item.totalGross || 0),
              })),
              date: new Date().toISOString().split('T')[0],
              dueDate: new Date().toISOString().split('T')[0],
              status: InvoiceStatus.CANCELLED,
              isStorno: true,
              stornoOfInvoiceId: inv.id,
              showQrCode: false,
              createdAt: new Date().toISOString(),
          };
          
          // PDF generieren
          if (companySettings) {
              try {
                  const response = await fetch(`${getApiUrl()}/invoices/outgoing/generate-pdf?prefix=${encodeURIComponent(prefix)}`, {
                      method: 'POST',
                      headers: {
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                      },
                      body: JSON.stringify({ invoice: stornoInvoice })
                  });
                  if (response.ok) {
                      const result = await response.json();
                      stornoInvoice.fileUrl = result.fileUrl;
                      console.log('✅ Storno-PDF generiert:', result.fileUrl);
                  }
              } catch(e) {
                  console.error('Storno-PDF Fehler:', e);
              }
          }
          
          // Storno-Rechnung speichern
          if (onAddInvoice) onAddInvoice(stornoInvoice);
          
          // Original-Rechnung auf Storniert setzen
          const updatedOriginal: Invoice = {
              ...inv,
              status: InvoiceStatus.CANCELLED,
              stornedByInvoiceId: stornoInvoice.id,
          };
          if (onUpdateInvoice) onUpdateInvoice(updatedOriginal);
          
          // Rechnungsnummer hochzählen
          if (onUpdateCompanySettings) {
              onUpdateCompanySettings({ ...companySettings, nextInvoiceNumber: nextNum + 1 } as any);
          }
          
          if (addAuditLog) addAuditLog('create', 'invoice', stornoInvoice.id, `Storno zu ${inv.number}`);
          
          alert(`✅ Rechnung ${inv.number} storniert.\nStorno-Rechnung ${stornoNumber} erstellt.`);
      } catch(e) {
          console.error('Storno Fehler:', e);
          alert('Fehler beim Stornieren');
      }
  };

  const handleSend = async (invoice: Invoice) => {
      // Check if email is configured (neue + legacy Struktur)
      if (!canSendEmail) {
          alert('E-Mail nicht konfiguriert. Bitte in System → E-Mail konfigurieren.');
          return;
      }
      
      // Find customer email from contacts
      const contact = contacts?.find(c => 
          c.companyName === invoice.customer || 
          c.id === invoice.contactId
      );
      
      if (!contact?.email) {
          const email = prompt(`E-Mail-Adresse für "${invoice.customer}" eingeben:`);
          if (!email) return;
          // Use entered email
          await sendInvoiceEmail(invoice, email);
      } else {
          await sendInvoiceEmail(invoice, contact.email);
      }
  };
  
  const sendInvoiceEmail = async (invoice: Invoice, toEmail: string) => {
      setProcessingId(invoice.id);
      
      try {
          const emailSubject = `Rechnung ${invoice.number} - ${companySettings?.name || 'Unser Unternehmen'}`;
          const emailBody = `Sehr geehrte Damen und Herren,

anbei erhalten Sie unsere Rechnung ${invoice.number} vom ${invoice.date}.

Rechnungsbetrag: €${invoice.amount?.toFixed(2)}
Fällig bis: ${invoice.dueDate}

${invoice.description || ''}

Bei Fragen stehen wir Ihnen gerne zur Verfügung.

Mit freundlichen Grüßen
${companySettings?.name || ''}
${companySettings?.email || ''}`;

          // Prepare attachments - include PDF
          const attachments: { filename: string; path?: string; content?: string; contentType?: string }[] = [];
          
          if (invoice.fileUrl) {
              // PDF is stored on server - send path
              attachments.push({
                  filename: `Rechnung_${invoice.number}.pdf`,
                  path: invoice.fileUrl
              });
          } else if (companySettings) {
              // Generate PDF on-the-fly and send as base64
              const blob = await createOutgoingInvoicePDFBlob(invoice, companySettings);
              if (blob) {
                  const reader = new FileReader();
                  const base64Promise = new Promise<string>((resolve) => {
                      reader.onloadend = () => {
                          const base64 = (reader.result as string).split(',')[1];
                          resolve(base64);
                      };
                      reader.readAsDataURL(blob);
                  });
                  const base64Content = await base64Promise;
                  attachments.push({
                      filename: `Rechnung_${invoice.number}.pdf`,
                      content: base64Content,
                      contentType: 'application/pdf'
                  });
              }
          }

          // Verwende activeEmailConfig (Standard-Konto oder Legacy)
          const response = await authFetch(appendPrefix(`${getApiUrl()}/email/send`), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  config: activeEmailConfig,
                  to: toEmail,
                  subject: emailSubject,
                  text: emailBody,
                  html: emailBody.replace(/\n/g, '<br>'),
                  attachments: attachments.length > 0 ? attachments : undefined
              })
          });
          
          const data = await response.json();
          
          if (data.success) {
              // Speichere Sendezeitpunkt
              onUpdateInvoice({ 
                ...invoice, 
                status: InvoiceStatus.SENT,
                sentAt: new Date().toISOString(),
                sentTo: toEmail
              });
              
              // Audit-Log für Rechnungsversand per E-Mail
              if (addAuditLog) {
                addAuditLog('update', 'invoice', invoice.id, `AR ${invoice.number} per E-Mail versendet`, {
                  to: toEmail,
                  amount: invoice.amount,
                  sentAt: new Date().toISOString()
                });
              }
              
              setSuccessMsg(`Rechnung ${invoice.number} per E-Mail an ${toEmail} versendet!`);
              setTimeout(() => setSuccessMsg(null), 3000);
          } else {
              alert(`Fehler beim Versenden: ${data.error}`);
          }
      } catch (error: any) {
          console.error('Email send error:', error);
          alert(`Fehler: ${error.message}`);
      } finally {
          setProcessingId(null);
      }
  };

  const handleCapture = (invoice: Invoice) => {
      setProcessingId(invoice.id);
      setTimeout(() => {
          onUpdateInvoice({ ...invoice, status: InvoiceStatus.CAPTURED });
          setProcessingId(null);
          setSuccessMsg(`Rechnung ${invoice.number} wurde intern erfasst.`);
          setTimeout(() => setSuccessMsg(null), 3000);
      }, 600);
  };

  const openCommentModal = (inv: Invoice) => {
      setCommentInvoiceId(inv.id);
      setCommentText('');
      setIsCommentModalOpen(true);
  };

  const handleSaveComment = () => {
      if (!commentInvoiceId || !commentText.trim()) return;
      const inv = invoices.find(i => i.id === commentInvoiceId);
      if (inv) {
          const newComment: InvoiceComment = {
              id: `c-${Date.now()}`,
              text: commentText,
              author: 'User', 
              date: new Date().toISOString().split('T')[0]
          };
          const updatedInv = { ...inv, comments: [...(inv.comments || []), newComment] };
          onUpdateInvoice(updatedInv);
      }
      setIsCommentModalOpen(false);
      setCommentText('');
      setCommentInvoiceId(null);
  };

  const handleDownloadPdf = async (inv: Invoice) => {
      if (inv.fileUrl) {
          const link = document.createElement('a');
          link.href = getUploadUrl(inv.fileUrl);
          link.download = `Rechnung_${inv.number}.pdf`;
          link.target = '_blank';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
      } else if (companySettings) {
          // Check if jsPDF is loaded
          if (!window.jspdf) {
              alert("PDF-Bibliothek wird geladen, bitte kurz warten und erneut versuchen.");
              return;
          }
          const blob = await createOutgoingInvoicePDFBlob(inv, companySettings);
          if (blob) {
              const link = document.createElement('a');
              link.href = URL.createObjectURL(blob);
              link.download = `Rechnung_${inv.number}.pdf`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
          } else {
              alert("PDF konnte nicht erstellt werden. Bitte Seite neu laden.");
          }
      } else {
          alert("Firmendaten fehlen.");
      }
  };

  // ZUGFeRD PDF Download (mit eingebettetem XML für maschinelle Verarbeitung)
  const handleDownloadZugferd = async (inv: Invoice) => {
      try {
          setProcessingId(inv.id);
          
          // Angebot- und Projekt-Namen für PDF laden
          const offer = offers.find(o => o.id === inv.offerId);
          const project = projects.find(p => p.id === inv.projectId);
          
          const invoiceData = {
              ...inv,
              // @ts-ignore
              offerNumber: offer?.number,
              projectName: project?.name,
              projectCode: project?.costCenterCode
          };
          
          console.log('📄 Generiere ZUGFeRD PDF...');
          const response = await fetch(`${getApiUrl()}/invoices/outgoing/generate-zugferd?prefix=${encodeURIComponent(prefix)}`, {
              method: 'POST',
              headers: { 
                  'Content-Type': 'application/json',
                  ...getAuthHeaders()
              },
              body: JSON.stringify({ 
                  invoice: invoiceData,
                  design: selectedDesign 
              })
          });
          
          if (response.ok) {
              const result = await response.json();
              console.log('✅ ZUGFeRD PDF generiert:', result.fileUrl);
              
              // PDF zum Download anbieten
              const downloadLink = document.createElement('a');
              downloadLink.href = getUploadUrl(result.fileUrl);
              downloadLink.download = result.fileName || `Rechnung_${inv.number}_ZUGFeRD.pdf`;
              downloadLink.target = '_blank';
              document.body.appendChild(downloadLink);
              downloadLink.click();
              document.body.removeChild(downloadLink);
              
              setSuccessMsg(`ZUGFeRD PDF erstellt: ${result.fileName}`);
          } else {
              const errorText = await response.text();
              console.error('ZUGFeRD Fehler:', errorText);
              alert('ZUGFeRD-Generierung fehlgeschlagen: ' + errorText);
          }
      } catch (error) {
          console.error('ZUGFeRD Fehler:', error);
          alert('ZUGFeRD-Generierung fehlgeschlagen');
      } finally {
          setProcessingId(null);
      }
  };

  // XRechnung XML Download (für Behörden-Portale)
  const handleDownloadXRechnungXml = async (inv: Invoice) => {
      try {
          const response = await fetch(`${getApiUrl()}/invoices/outgoing/${inv.id}/zugferd-xml?prefix=${encodeURIComponent(prefix)}`, {
              headers: getAuthHeaders()
          });
          
          if (response.ok) {
              const xml = await response.text();
              const blob = new Blob([xml], { type: 'application/xml' });
              const link = document.createElement('a');
              link.href = URL.createObjectURL(blob);
              link.download = `XRechnung_${inv.number}.xml`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              setSuccessMsg(`XRechnung XML erstellt: XRechnung_${inv.number}.xml`);
          } else {
              alert('XML-Generierung fehlgeschlagen');
          }
      } catch (error) {
          console.error('XML Fehler:', error);
          alert('XML-Generierung fehlgeschlagen');
      }
  };

  const getUnitLabel = (type?: string) => {
      switch(type) {
          case 'days': return 'Tage';
          case 'hours': return 'Std.';
          case 'flat': return 'Psch.';
          default: return 'Stk.';
      }
  };

  // --- EXPORT HANDLERS ---
  const handleExportCSV = () => {
      const headers = ["Datum", "Beleg Nr.", "Kunde", "Projekt", "Netto", "Brutto", "Status", "Fällig"];
      const csvContent = [
          headers.join(';'),
          ...filteredInvoices.map(inv => {
              const project = projects.find(p => p.id === inv.projectId);
              const net = (Number(inv.netAmount) || Number(inv.amount)/1.2).toFixed(2).replace('.', ',');
              const gross = Number(inv.amount).toFixed(2).replace('.', ',');
              
              return [
                  inv.date,
                  inv.number,
                  (inv.customer || '').replace(/;/g, ','),
                  project ? project.costCenterCode : '-',
                  net,
                  gross,
                  inv.status,
                  inv.dueDate
              ].join(';');
          })
      ].join('\n');

      const blob = new Blob(["\ufeff" + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Ausgangsrechnungen_${filter}_${new Date().toISOString().slice(0,10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const handleExportPDF = () => {
      const filterName = filter === 'all' ? 'Alle' : 
                        filter === 'Entwurf' ? 'Entwürfe' :
                        filter === 'Gesendet' ? 'Gesendet' :
                        filter === 'Offen' ? 'Offen' :
                        filter === 'Bezahlt' ? 'Bezahlt' :
                        filter === 'Überfällig' ? 'Überfällig' : filter;
      if (companySettings) {
          // Projekte als Kostenstellen-Lookup übergeben
          const allCostCenters = projects.map(p => ({
              id: p.id,
              code: p.costCenterCode || p.code || p.name?.substring(0, 15),
              name: p.name,
              type: 'project'
          }));
          generateOutgoingInvoicesListPDF(filteredInvoices, companySettings, filterName, allCostCenters);
      } else {
          alert("Firmendaten fehlen für PDF Export.");
      }
  };

  // LIVE PREVIEW COMPONENT - Matches new PDF Design exactly
  const LiveInvoicePreview = () => {
      const project = projects.find(p => p.id === selectedProjectId);
      const selectedOffer = offers.find(o => o.id === selectedOfferId);
      const projectLabel = project?.name || '';
      const projectCode = project?.costCenterCode || '';
      const offerLabel = selectedOffer?.number || '';
      
      // Teilrechnungs-Logik
      const prevPartialInvoices = isPartialInvoice ? getPreviousPartialInvoices(selectedOfferId) : [];
      const prevTotal = getPreviousPartialInvoicesTotal(selectedOfferId);
      const contractAmt = getContractAmount(selectedOfferId);
      const remaining = Math.max(0, contractAmt - prevTotal - netTotal);
      const progress = contractAmt > 0 ? Math.min(100, Math.round(((prevTotal + netTotal) / contractAmt) * 100)) : 0;
      
      // Document Title
      const docTitle = isPartialInvoice 
          ? (isFinalInvoice ? 'Schlussrechnung' : `Teilrechnung ${getNextPartialInvoiceNumber(selectedOfferId)}`)
          : 'Rechnung';
      
      return (
      <div className="bg-white shadow-lg w-full h-full overflow-y-auto p-5 text-[11px] relative" style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
          <div className="absolute top-2 right-2 bg-orange-100 text-orange-700 px-2 py-0.5 text-[8px] font-bold rounded z-10">LIVE VORSCHAU</div>
          
          {/* ==================== HEADER ==================== */}
          <header className="flex justify-between items-start pb-4 border-b border-gray-200 mb-4">
              <div>
                  <h1 className="text-[22px] font-bold text-gray-900 tracking-tight">{docTitle}</h1>
                  <div className="text-[12px] text-gray-500 font-medium mt-0.5">{editingId ? currentNumber : 'ENTWURF'}</div>
              </div>
              <div className="flex items-start gap-3">
                  <div className="text-right text-[10px] text-gray-500 leading-relaxed">
                      <div className="text-[11px] font-semibold text-gray-900 mb-0.5">{companySettings?.name || 'Firma'}</div>
                      {companySettings?.address}<br/>
                      {companySettings?.zip} {companySettings?.city}
                      {companySettings?.phone && <><br/>{companySettings.phone}</>}
                  </div>
                  {companySettings?.logoUrl ? (
                      <img src={companySettings.logoUrl} alt="Logo" style={{ height: `${(companySettings.logoSize || 60) * 0.6}px`, maxWidth: `${(companySettings.logoSize || 60) * 1.2}px` }} className="object-contain" />
                  ) : (
                      <div className="w-10 h-10 bg-gray-50 border border-dashed border-gray-300 rounded flex items-center justify-center text-[7px] text-gray-400">Logo</div>
                  )}
              </div>
          </header>
          
          {/* ==================== META BAR ==================== */}
          <div className="flex flex-wrap gap-4 px-3 py-2 bg-gray-50 rounded mb-4 text-[10px]">
              <div className="flex gap-1"><span className="text-gray-400">Datum</span><span className="font-medium">{new Date(date).toLocaleDateString('de-DE')}</span></div>
              <div className="flex gap-1"><span className="text-gray-400">Fällig</span><span className="font-medium">{new Date(dueDate).toLocaleDateString('de-DE')}</span></div>
              {offerLabel && <div className="flex gap-1"><span className="text-gray-400">Angebot</span><span className="font-medium">{offerLabel}</span></div>}
              {(projectLabel || projectCode) && <div className="flex gap-1"><span className="text-gray-400">Projekt</span><span className="font-medium">{projectCode || projectLabel}</span></div>}
              {showCustomerNumber && customerNumber && <div className="flex gap-1"><span className="text-gray-400">Kunden-Nr.</span><span className="font-medium">{customerNumber}</span></div>}
          </div>
          
          {/* ==================== PARTIES ==================== */}
          <section className="flex gap-6 mb-4">
              <div className="flex-1">
                  <div className="text-[8px] font-semibold uppercase tracking-wider text-gray-400 mb-1">Empfänger</div>
                  <div className="text-[13px] font-semibold text-gray-900 mb-0.5">{customer || 'Kunde'}</div>
                  <div className="text-[10px] text-gray-500 leading-relaxed">
                      {customerAddress && customerAddress.split('\n').map((line, i) => <div key={i}>{line}</div>)}
                  </div>
                  {customerUID && <div className="text-[9px] text-gray-400 mt-0.5">UID: {customerUID}</div>}
              </div>
              <div className="flex-1">
                  {locationAddress && (
                      <>
                          <div className="text-[8px] font-semibold uppercase tracking-wider text-gray-400 mb-1">Leistungsort</div>
                          <div className="text-[12px] font-semibold text-gray-900">{locationAddress}</div>
                      </>
                  )}
                  {projectLabel && (
                      <div className="mt-2 px-2 py-1.5 bg-gray-50 rounded inline-block">
                          <div className="text-[8px] font-semibold uppercase tracking-wider text-gray-400">Projekt</div>
                          <div className="text-[10px] font-medium">{projectLabel}</div>
                      </div>
                  )}
              </div>
          </section>
          
          {/* ==================== TEILRECHNUNGS-BOX ==================== */}
          {isPartialInvoice && showContractDetails && contractAmt > 0 && (
              <div className="bg-gradient-to-r from-amber-50 to-yellow-50 border border-yellow-300 rounded-lg p-3 mb-4">
                  <div className="flex justify-between items-center pb-2 border-b border-yellow-300 mb-2">
                      <span className="text-[10px] font-semibold text-amber-800">Auftragssumme gemäß Angebot {offerLabel}</span>
                      <span className="text-[12px] font-bold text-amber-800">€{contractAmt.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                  </div>
                  {prevPartialInvoices.length > 0 && (
                      <div className="mb-2">
                          <div className="text-[8px] font-semibold uppercase text-amber-700 mb-1">Bisherige Teilrechnungen</div>
                          {prevPartialInvoices.map((inv, idx) => (
                              <div key={inv.id} className="flex justify-between text-[9px] text-amber-800 py-0.5">
                                  <span>TR {inv.partialInvoiceNumber || idx + 1} – {inv.number}</span>
                                  <span>€{(inv.netAmount || 0).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                              </div>
                          ))}
                          <div className="flex justify-between text-[10px] font-semibold text-amber-800 pt-1 mt-1 border-t border-dashed border-yellow-300">
                              <span>Summe bisherig</span>
                              <span>€{prevTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                      </div>
                  )}
                  <div className="h-1.5 bg-yellow-200 rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-green-500 to-yellow-500 rounded-full" style={{ width: `${progress}%` }}></div>
                  </div>
                  <div className="flex justify-between text-[8px] text-amber-700 mt-1">
                      <span>Fortschritt: {progress}%</span>
                      <span>Offen: €{remaining.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                  </div>
              </div>
          )}
          
          {/* ==================== INTRO TEXT ==================== */}
          {introText && <p className="text-[10px] text-gray-500 mb-3 whitespace-pre-line leading-relaxed">{introText}</p>}
          
          {/* ==================== TABLE ==================== */}
          <table className="w-full mb-3">
              <thead>
                  <tr className="border-b-2 border-gray-900">
                      <th className="text-left text-[8px] font-semibold uppercase tracking-wide text-gray-400 py-1.5">Beschreibung</th>
                      <th className="text-center text-[8px] font-semibold uppercase tracking-wide text-gray-400 py-1.5 w-12">Menge</th>
                      <th className="text-center text-[8px] font-semibold uppercase tracking-wide text-gray-400 py-1.5 w-12">Einheit</th>
                      <th className="text-right text-[8px] font-semibold uppercase tracking-wide text-gray-400 py-1.5 w-16">Betrag</th>
                  </tr>
              </thead>
              <tbody>
                  {items.map((item, idx) => (
                      <tr key={item.id} className="border-b border-gray-100">
                          <td className="py-2">
                              <div className="font-medium text-gray-900">{item.description || `Position ${idx + 1}`}</div>
                              {item.notes && <div className="text-[9px] text-gray-400 mt-0.5">{item.notes}</div>}
                          </td>
                          <td className="text-center text-gray-500">{item.quantity}</td>
                          <td className="text-center text-gray-500">{getUnitLabel(item.unitType)}</td>
                          <td className="text-right font-semibold">€{(item.totalGross || item.totalNet || 0).toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                      </tr>
                  ))}
              </tbody>
          </table>
          
          {/* ==================== SUMMARY ROW ==================== */}
          <div className={`flex items-end pt-3 border-t border-gray-200 mb-4 ${showQrCode && qrCodeDataUrl ? 'justify-between' : 'justify-end'}`}>
              {/* QR Code */}
              {showQrCode && qrCodeDataUrl && (
                  <div className="flex items-center gap-2">
                      <img src={qrCodeDataUrl} alt="QR" className="w-12 h-12" />
                      <div className="text-[8px] text-gray-400 leading-snug">
                          <div className="font-medium text-gray-500">Schnellzahlung</div>
                          EPC QR-Code scannen
                      </div>
                  </div>
              )}
              
              {/* Totals - unterschiedlich bei Schlussrechnung */}
              <div className="w-40">
                  {isFinalInvoice && prevTotal > 0 ? (
                      <>
                          {/* SCHLUSSRECHNUNG: Auftragssumme minus bisherige TRs */}
                          <div className="flex justify-between text-[10px] text-gray-500 py-0.5">
                              <span>Auftragssumme netto</span>
                              <span>€{contractAmt.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          <div className="flex justify-between text-[10px] text-red-600 py-0.5">
                              <span>Abzgl. Teilrechnungen</span>
                              <span>-€{prevTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          <div className="flex justify-between text-[10px] text-gray-900 font-medium py-0.5 pt-1 mt-0.5 border-t border-dashed border-gray-300">
                              <span>Restzahlung netto</span>
                              <span>€{netTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          <div className="flex justify-between text-[10px] text-gray-500 py-0.5">
                              <span>USt. {items[0]?.taxRate != null ? items[0].taxRate : 20}%</span>
                              <span>€{taxTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          {showOrtstaxe && ortstaxeValue > 0 && (
                          <div className="flex justify-between text-[10px] text-gray-500 py-0.5">
                              <span>Ortstaxe{ortstaxeType === 'percent' ? ` ${ortstaxeValue}%` : ''}</span>
                              <span>€{(ortstaxeType === 'percent' ? netTotal * ortstaxeValue * 0.01 : ortstaxeValue).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          )}
                          <div className="flex justify-between text-[13px] font-bold text-gray-900 pt-1.5 mt-1 border-t-2 border-gray-900">
                              <span>Endbetrag</span>
                              <span>€{(grossTotal + (showOrtstaxe && ortstaxeValue > 0 ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue * 0.01 : ortstaxeValue) : 0)).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                      </>
                  ) : (
                      <>
                          {/* NORMALE RECHNUNG / TEILRECHNUNG */}
                          <div className="flex justify-between text-[10px] text-gray-500 py-0.5">
                              <span>Netto</span>
                              <span>€{netTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          <div className="flex justify-between text-[10px] text-gray-500 py-0.5">
                              <span>USt. {items[0]?.taxRate != null ? items[0].taxRate : 20}%</span>
                              <span>€{taxTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          {showOrtstaxe && ortstaxeValue > 0 && (
                          <div className="flex justify-between text-[10px] text-gray-500 py-0.5">
                              <span>Ortstaxe{ortstaxeType === 'percent' ? ` ${ortstaxeValue}%` : ''}</span>
                              <span>€{(ortstaxeType === 'percent' ? netTotal * ortstaxeValue * 0.01 : ortstaxeValue).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                          )}
                          <div className="flex justify-between text-[13px] font-bold text-gray-900 pt-1.5 mt-1 border-t-2 border-gray-900">
                              <span>{showOrtstaxe && ortstaxeValue > 0 ? 'Rechnungsbetrag' : 'Gesamt'}</span>
                              <span>€{(grossTotal + (showOrtstaxe && ortstaxeValue > 0 ? (ortstaxeType === 'percent' ? netTotal * ortstaxeValue * 0.01 : ortstaxeValue) : 0)).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                          </div>
                      </>
                  )}
              </div>
          </div>
          
          {/* ==================== FOOTER TEXT ==================== */}
          {footerText && <p className="text-[9px] text-gray-500 mb-3 whitespace-pre-line">{footerText}</p>}
          {isReverseCharge && <p className="text-[8px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mb-3">Reverse Charge gemäß § 19 UStG – Steuerschuld geht auf den Leistungsempfänger über.</p>}
          
          {/* ==================== FOOTER ==================== */}
          <footer className="pt-3 border-t border-gray-200 flex gap-4 text-[8px]">
              <div className="flex-1">
                  <div className="text-[7px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">Bankverbindung</div>
                  <div className="text-gray-500">{companySettings?.iban || 'IBAN'}<br/>{companySettings?.bic && `BIC: ${companySettings.bic}`}</div>
              </div>
              <div className="flex-1">
                  <div className="text-[7px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">Firmendaten</div>
                  <div className="text-gray-500">{companySettings?.uid && `UID: ${companySettings.uid}`}</div>
              </div>
              <div className="flex-1">
                  <div className="text-[7px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">Kontakt</div>
                  <div className="text-gray-500">{companySettings?.phone}<br/>{companySettings?.email}</div>
              </div>
          </footer>
      </div>
  )};

  return (
    <div className="space-y-6 animate-fade-in relative">
       {/* SUCCESS TOAST */}
       {successMsg && (
            <div className="fixed top-20 right-8 bg-green-100 border border-green-200 text-green-800 px-6 py-4 rounded-xl shadow-lg flex items-center z-[60] animate-slide-up">
                <CheckCircle className="w-6 h-6 mr-3 text-green-600" />
                <div>
                    <h4 className="font-bold">Erfolgreich</h4>
                    <p className="text-sm">{successMsg}</p>
                </div>
            </div>
       )}

       <div className="flex justify-between items-center">
         <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-800">Ausgangsrechnungen</h1>
              <span className="px-2.5 py-0.5 bg-slate-100 text-slate-600 text-sm font-medium rounded-full">
                {invoices.filter(i => i.type === 'outgoing').length}
              </span>
            </div>
            <p className="text-sm text-slate-500">Rechnungen an Kunden erstellen und verwalten</p>
         </div>
         <div className="flex space-x-3">
             {/* EXPORT BUTTONS */}
             <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
               <button onClick={handleExportCSV} className="flex items-center px-3 py-1.5 text-green-700 hover:bg-green-50 rounded text-sm font-medium transition-colors" title="Als Excel/CSV">
                   <FileSpreadsheet className="w-4 h-4 mr-2" /> CSV
               </button>
               <div className="w-px bg-slate-200 mx-1"></div>
               <button onClick={handleExportPDF} className="flex items-center px-3 py-1.5 text-red-700 hover:bg-red-50 rounded text-sm font-medium transition-colors" title="Als PDF Liste">
                   <FileText className="w-4 h-4 mr-2" /> PDF
               </button>
             </div>

             <div className="flex items-center space-x-2">
               <button 
                  onClick={openImportModal}
                  className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700 shadow-sm flex items-center"
                  title="Externe Rechnung importieren (PDF hochladen)"
               >
                  <Upload className="w-4 h-4 mr-2" /> Import
               </button>
               <button 
                  onClick={() => setIsBulkImportOpen(true)}
                  className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 shadow-sm flex items-center"
                  title="Mehrere Rechnungen auf einmal importieren"
               >
                  <UploadCloud className="w-4 h-4 mr-2" /> Stapelimport
               </button>
               <input 
                  type="file" 
                  ref={bulkInputRef} 
                  accept="image/*,.pdf" 
                  multiple
                  className="hidden" 
                  onChange={handleBulkFilesSelect} 
               />
               <button 
                  onClick={openCreateModal}
                  className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 shadow-sm flex items-center"
               >
                  <Plus className="w-4 h-4 mr-2" /> Rechnung erstellen
               </button>
             </div>
         </div>
       </div>

       {/* Filters */}
       <div className="flex space-x-4 overflow-x-auto pb-2">
         <button onClick={() => { setFilter('all'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors flex items-center gap-1 ${filter === 'all' ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Alle <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${filter === 'all' ? 'bg-slate-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{invoices.filter(i => i.type === 'outgoing').length}</span>
         </button>
         <button onClick={() => { setFilter('draft'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors flex items-center ${filter === 'draft' ? 'bg-orange-500 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           <Save className="w-3 h-3 mr-1" /> Entwürfe
         </button>
         <button onClick={() => { setFilter('sent'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${filter === 'sent' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Versendet / Erfasst
         </button>
         <button onClick={() => { setFilter('paid'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${filter === 'paid' ? 'bg-green-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Bezahlt
         </button>
         <button onClick={() => { setFilter('overdue'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors flex items-center gap-1 ${filter === 'overdue' ? 'bg-amber-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Überfällig {overdueCount > 0 && <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${filter === 'overdue' ? 'bg-amber-500 text-white' : 'bg-red-100 text-red-700'}`}>{overdueCount}</span>}
         </button>
         <button onClick={() => { setFilter('dunning'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${filter === 'dunning' ? 'bg-red-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Mahnwesen
         </button>
         <button onClick={() => { setFilter('assigned'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors flex items-center gap-1 ${filter === 'assigned' ? 'bg-green-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Zugewiesen {assignedCount > 0 && <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${filter === 'assigned' ? 'bg-green-500 text-white' : 'bg-green-100 text-green-700'}`}>{assignedCount}</span>}
         </button>
         <button onClick={() => { setFilter('unassigned'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors flex items-center gap-1 ${filter === 'unassigned' ? 'bg-amber-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Nicht zugewiesen {unassignedCount > 0 && <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${filter === 'unassigned' ? 'bg-amber-500 text-white' : 'bg-amber-100 text-amber-700'}`}>{unassignedCount}</span>}
         </button>
         <button onClick={() => { setFilter('cancelled'); setCurrentPage(1); }} className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${filter === 'cancelled' ? 'bg-slate-500 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
           Storniert {invoices.filter(i => i.status === InvoiceStatus.CANCELLED).length > 0 ? `(${invoices.filter(i => i.status === InvoiceStatus.CANCELLED).length})` : ''}
         </button>
       </div>

       <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-100">
             {paginatedInvoices.length === 0 ? (
                <div className="py-12 text-center text-slate-400">Keine Ausgangsrechnungen gefunden.</div>
             ) : (
                paginatedInvoices.map(inv => {
                   const isSent = inv.status === InvoiceStatus.SENT || inv.status === InvoiceStatus.CAPTURED;
                   return (
                      <div key={inv.id} className="p-4 active:bg-slate-50" onClick={() => handleViewInvoice(inv)}>
                         <div className="flex justify-between items-start mb-2">
                            <span className={`px-2 py-1 rounded text-xs font-bold ${
                               inv.status === InvoiceStatus.CANCELLED ? 'bg-slate-200 text-slate-500 line-through' :
                               inv.status === InvoiceStatus.PAID ? 'bg-green-100 text-green-800' :
                               inv.status === InvoiceStatus.PARTIALLY_PAID ? 'bg-emerald-100 text-emerald-800' :
                               inv.status === InvoiceStatus.SENT ? 'bg-blue-100 text-blue-800' :
                               inv.status === InvoiceStatus.REMINDER ? 'bg-yellow-100 text-yellow-800' :
                               inv.status === InvoiceStatus.DUNNING_1 ? 'bg-orange-100 text-orange-800' :
                               inv.status === InvoiceStatus.DUNNING_2 ? 'bg-red-100 text-red-800' :
                               inv.status === InvoiceStatus.LEGAL ? 'bg-red-200 text-red-900' :
                               inv.status === InvoiceStatus.OVERDUE ? 'bg-amber-100 text-amber-800' :
                               'bg-slate-100 text-slate-600'
                            }`}>{inv.status}{inv.isStorno ? ' (Storno)' : ''}</span>
                            {inv.createdBy === 'Stapelimport' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-700">Import</span>
                            )}
                            {inv.paidVia === 'reconciliation' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-green-100 text-green-700">Abgleich</span>
                            )}
                            <span className="font-bold text-lg">€ {Number(inv.amount).toLocaleString('de-DE')}</span>
                         </div>
                         <p className="font-medium text-slate-900">{inv.customer}</p>
                         <p className="text-xs text-slate-500 font-mono flex items-center">
                           {inv.number}
                           {inv.isExternal && <Upload className="w-3 h-3 ml-1 text-purple-500" title="Externe Rechnung" />}
                         </p>
                         <div className="flex justify-between items-center mt-3 pt-3 border-t border-slate-100">
                            <span className="text-xs text-slate-400">Fällig: {inv.dueDate}</span>
                            {isSent && <span className="text-xs text-green-600">✓ Gesendet</span>}
                         </div>
                      </div>
                   );
                })
             )}
          </div>
          
          {/* Desktop Table */}
          <div className="hidden md:block table-wrapper">
          <table className="w-full text-sm text-left">
             <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                <tr>
                   <th className="py-4 pl-4 w-8 text-center">
                       <button onClick={handleSelectAll} className="text-slate-400 hover:text-slate-600">
                           {selectedIds.length > 0 && selectedIds.length === filteredInvoices.length ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                       </button>
                   </th>
                   <th className="py-4 px-4 w-40">Rech.-Nr.</th>
                   <th className="py-4 px-4">Name des Kundenunternehmens</th>
                   <th className="py-4 px-4">Summe</th>
                   <th className="py-4 px-4 w-32">Status</th>
                   <th className="py-4 px-4 w-12 text-center">Senden</th>
                   <th className="py-4 px-4 w-40">Gesendet</th>
                   <th className="py-4 px-4 w-32">Bezahlt am</th>
                   <th className="py-4 px-4 w-32">Fälligkeit</th>
                   <th className="py-4 px-4 text-right">Aktionen</th>
                </tr>
             </thead>
             <tbody className="divide-y divide-slate-100">
                {paginatedInvoices.length === 0 ? (
                   <tr><td colSpan={10} className="py-12 text-center text-slate-400">Keine Ausgangsrechnungen für diesen Filter gefunden.</td></tr>
                ) : (
                   paginatedInvoices.map(inv => {
                      const isProcessing = processingId === inv.id;
                      const isSent = inv.status === InvoiceStatus.SENT || inv.status === InvoiceStatus.CAPTURED;
                      const isOverdue = !isSent && new Date(inv.dueDate) < new Date();
                      const isSelected = selectedIds.includes(inv.id);

                      return (
                       <tr key={inv.id} className={`hover:bg-slate-50 transition-colors group ${isSelected ? 'bg-blue-50' : ''}`}>
                          <td className="py-4 pl-4 align-middle text-center">
                              <button onClick={() => handleSelectOne(inv.id)} className={`text-slate-300 hover:text-brand-600 ${isSelected ? 'text-brand-600' : ''}`}>
                                  {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                              </button>
                          </td>
                          <td className="py-4 px-4 align-middle">
                              <div className="flex items-center space-x-2">
                                  <span className="font-bold text-slate-700">{inv.number}</span>
                                  {inv.isExternal ? (
                                    <span className="flex items-center" title="Externe Rechnung (importiert)">
                                      <Upload className="w-4 h-4 text-purple-500" />
                                    </span>
                                  ) : (
                                    <FileText className="w-4 h-4 text-red-500" />
                                  )}
                                  {inv.createdBy === 'Stapelimport' && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-700" title="Per Stapelimport hochgeladen">Import</span>
                                  )}
                                  {inv.paidVia === 'reconciliation' && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-green-100 text-green-700" title="Bezahlt per Banking-Abgleich">Abgleich</span>
                                  )}
                              </div>
                          </td>
                          <td className="py-4 px-4 align-middle">
                              <div className="font-bold text-slate-900 uppercase text-xs">{inv.customer}</div>
                          </td>
                          <td className="py-4 px-4 align-middle font-medium text-slate-800">
                              € {Number(inv.amount).toLocaleString('de-DE', {minimumFractionDigits: 2})}
                          </td>
                          <td className="py-4 px-4 align-middle">
                              <div className={`flex items-center justify-between px-2 py-1 rounded border text-xs font-bold cursor-pointer ${
                                  inv.status === InvoiceStatus.CANCELLED ? 'bg-slate-200 text-slate-500 border-slate-300 line-through' :
                                  inv.status === InvoiceStatus.PAID ? 'bg-green-100 text-green-800 border-green-200' :
                                  inv.status === InvoiceStatus.PARTIALLY_PAID ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                                  inv.status === InvoiceStatus.SENT ? 'bg-blue-100 text-blue-800 border-blue-200' :
                                  inv.status === InvoiceStatus.REMINDER ? 'bg-yellow-100 text-yellow-800 border-yellow-300' :
                                  inv.status === InvoiceStatus.DUNNING_1 ? 'bg-orange-100 text-orange-800 border-orange-300' :
                                  inv.status === InvoiceStatus.DUNNING_2 ? 'bg-red-100 text-red-800 border-red-300' :
                                  inv.status === InvoiceStatus.LEGAL ? 'bg-red-200 text-red-900 border-red-400' :
                                  inv.status === InvoiceStatus.OVERDUE ? 'bg-amber-100 text-amber-800 border-amber-300' :
                                  'bg-slate-100 text-slate-600 border-slate-200'
                              }`}>
                                  {inv.status}
                                  {inv.statusBeforeAssignment && (
                                    <Sparkles className="w-3 h-3 ml-1 text-purple-500" title="Automatisch zugewiesen (Banking)" />
                                  )}
                                  <ChevronDown className="w-3 h-3 ml-1 opacity-50" />
                              </div>
                          </td>
                          <td className="py-4 px-4 align-middle text-center">
                              {(inv.status === InvoiceStatus.DRAFT || inv.status === InvoiceStatus.CAPTURED) && (
                                  <button 
                                    onClick={() => handleSend(inv)} 
                                    disabled={isProcessing || !canSendEmail}
                                    className={`p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 ${canSendEmail ? 'text-blue-600' : 'text-slate-300 cursor-not-allowed'}`}
                                    title={canSendEmail ? 'Per E-Mail senden' : 'E-Mail nicht konfiguriert'}
                                  >
                                      {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                                  </button>
                              )}
                          </td>
                          <td className="py-4 px-4 align-middle text-xs text-slate-500">
                              {isSent ? (
                                  <div className="flex flex-col">
                                      <div className="flex items-center text-green-600 font-bold mb-0.5">
                                          <CheckSquare className="w-3 h-3 mr-1" /> 
                                          {inv.sentAt 
                                            ? new Date(inv.sentAt).toLocaleDateString('de-AT')
                                            : inv.date}
                                      </div>
                                      <div className="flex items-center justify-between">
                                          <span>
                                            {inv.sentAt 
                                              ? new Date(inv.sentAt).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
                                              : '-'}
                                          </span>
                                          {inv.sentTo && (
                                            <span className="text-slate-400 truncate max-w-[100px]" title={inv.sentTo}>
                                              → {inv.sentTo}
                                            </span>
                                          )}
                                      </div>
                                  </div>
                              ) : '-'}
                          </td>
                          <td className="py-4 px-4 align-middle">
                              <input 
                                  type="date"
                                  className="text-xs border border-slate-200 rounded p-1 w-full bg-slate-50 focus:bg-white focus:border-brand-500 transition-colors"
                                  value={inv.paidDate || ''}
                                  onChange={(e) => handlePaidDateChange(inv, e.target.value)}
                              />
                          </td>
                          <td className="py-4 px-4 align-middle">
                              <span className={`text-xs ${isOverdue ? 'text-red-600 font-bold' : 'text-slate-600'}`}>
                                  {new Date(inv.dueDate).toLocaleDateString()}
                              </span>
                          </td>
                          <td className="py-4 px-4 align-middle text-right">
                              <div className="flex items-center justify-end space-x-3">
                                <button onClick={async () => {
                                    // Bei importierten Rechnungen: gespeicherte PDF öffnen
                                    if (inv.fileUrl && (inv.createdBy === 'Import' || inv.createdBy === 'Stapelimport')) {
                                        window.open(getUploadUrl(inv.fileUrl), '_blank');
                                        return;
                                    }
                                    try {
                                        const response = await fetch(`${getApiUrl()}/invoices/outgoing/preview-html?prefix=${encodeURIComponent(prefix)}`, {
                                            method: 'POST',
                                            headers: {
                                                'Content-Type': 'application/json',
                                                'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                                            },
                                            body: JSON.stringify({ invoice: inv })
                                        });
                                        if (!response.ok) throw new Error('Preview failed');
                                        const data = await response.json();
                                        const previewWindow = window.open('', '_blank', 'width=900,height=1100');
                                        if (previewWindow) {
                                            previewWindow.document.write(data.html);
                                            previewWindow.document.close();
                                        }
                                    } catch (error) {
                                        console.error('Preview error:', error);
                                    }
                                }} className="text-purple-600 hover:text-purple-800 text-xs font-bold hover:underline">
                                    Vorschau
                                </button>
                                <button onClick={() => openEditModal(inv)} className="text-green-600 hover:text-green-800 text-xs font-bold hover:underline">
                                    Bearbeiten
                                </button>
                                <button onClick={() => handleDownloadPdf(inv)} className="text-blue-600 hover:text-blue-800 text-xs font-bold hover:underline" title="Standard PDF">
                                    PDF
                                </button>
                                <button onClick={() => handleDownloadZugferd(inv)} className="text-purple-600 hover:text-purple-800 text-xs font-bold hover:underline" title="ZUGFeRD PDF (mit XML für Buchhaltungssoftware)">
                                    ZUGFeRD
                                </button>
                                <button onClick={() => handleDelete(inv)} className="text-red-500 hover:text-red-700 text-xs font-bold hover:underline">
                                    Löschen
                                </button>
                                {inv.status !== InvoiceStatus.CANCELLED && !inv.isStorno && (
                                    <button onClick={() => handleStorno(inv)} className="text-slate-500 hover:text-slate-700 text-xs font-bold hover:underline" title="Storno-Rechnung erstellen">
                                        Storno
                                    </button>
                                )}
                                {inv.stornoOfInvoiceId && (
                                    <span className="text-[10px] text-slate-400">Storno zu {invoices.find(i => i.id === inv.stornoOfInvoiceId)?.number || '?'}</span>
                                )}
                                {inv.stornedByInvoiceId && (
                                    <span className="text-[10px] text-slate-400">Storniert durch {invoices.find(i => i.id === inv.stornedByInvoiceId)?.number || '?'}</span>
                                )}
                              </div>
                          </td>
                       </tr>
                      );
                   })
                )}
             </tbody>
          </table>
          </div>
       </div>

        {/* PAGINATION */}
        {filteredInvoices.length > 0 && (
          <div className="flex items-center justify-between px-4 py-3 bg-white border-t border-slate-200 rounded-b-xl">
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <span>Zeige</span>
              <select
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                className="border border-slate-200 rounded-lg px-2 py-1 text-sm bg-white"
              >
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
                <option value={500}>500</option>
              </select>
              <span>von {filteredInvoices.length} Rechnungen</span>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                  className="px-2 py-1 rounded text-sm border border-slate-200 hover:bg-slate-50 disabled:opacity-30"
                >
                  &laquo;
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
                  let page: number;
                  if (totalPages <= 5) { page = idx + 1; }
                  else if (currentPage <= 3) { page = idx + 1; }
                  else if (currentPage >= totalPages - 2) { page = totalPages - 4 + idx; }
                  else { page = currentPage - 2 + idx; }
                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`px-2.5 py-1 rounded text-sm border ${currentPage === page ? 'bg-brand-600 text-white border-brand-600' : 'border-slate-200 hover:bg-slate-50'}`}
                    >
                      {page}
                    </button>
                  );
                })}
                <button
                  onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                  disabled={currentPage === totalPages}
                  className="px-2 py-1 rounded text-sm border border-slate-200 hover:bg-slate-50 disabled:opacity-30"
                >
                  &raquo;
                </button>
              </div>
            )}
          </div>
        )}

       {/* Bulk Actions Bar */}
       {selectedIds.length > 0 && (
           <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-slate-900 text-white px-6 py-3 rounded-xl shadow-2xl flex items-center space-x-4 z-40 animate-slide-up">
               <span className="font-bold text-sm">{selectedIds.length} ausgewählt</span>
               <div className="h-4 w-px bg-slate-700"></div>
               <button onClick={handleBulkDelete} className="text-red-400 hover:text-red-300 text-sm font-medium flex items-center">
                   <Trash2 className="w-4 h-4 mr-2" /> Löschen
               </button>
               <button onClick={() => setSelectedIds([])} className="text-slate-400 hover:text-white text-sm ml-2">
                   <X className="w-4 h-4" />
               </button>
           </div>
       )}

       {/* COMMENT MODAL */}
       {isCommentModalOpen && (
           <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
               <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
                   <h3 className="font-bold text-lg mb-4 text-slate-800">Kommentar hinzufügen</h3>
                   <div className="mb-4">
                       <div className="space-y-2 max-h-40 overflow-y-auto mb-4 bg-slate-50 p-2 rounded">
                           {invoices.find(i => i.id === commentInvoiceId)?.comments?.map(c => (
                               <div key={c.id} className="text-xs border-b border-slate-200 last:border-0 pb-2 mb-2">
                                   <div className="font-bold text-slate-700 flex justify-between">
                                       <span>{c.author}</span>
                                       <span className="text-slate-400 font-normal">{c.date}</span>
                                   </div>
                                   <p className="text-slate-600">{c.text}</p>
                               </div>
                           )) || <p className="text-xs text-slate-400">Keine Kommentare bisher.</p>}
                       </div>
                       <textarea 
                           className="w-full border border-slate-300 rounded-lg p-2 text-sm h-24" 
                           placeholder="Ihr Kommentar..."
                           value={commentText}
                           onChange={e => setCommentText(e.target.value)}
                           autoFocus
                       ></textarea>
                   </div>
                   <div className="flex justify-end space-x-2">
                       <button onClick={() => setIsCommentModalOpen(false)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm">Abbrechen</button>
                       <button onClick={handleSaveComment} className="px-4 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-lg text-sm font-medium">Speichern</button>
                   </div>
               </div>
           </div>
       )}

       {/* BILLING ASSISTANT MODAL */}
       {isBillingModalOpen && (
           <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fade-in">
               <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[80vh]">
                   <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                        <div>
                            <h3 className="font-bold text-slate-800">Positionen aus Angebot übernehmen</h3>
                            <p className="text-xs text-slate-500">Angebot: {offers.find(o => o.id === selectedOfferId)?.number}</p>
                        </div>
                        <button onClick={() => setIsBillingModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
                   </div>
                   <div className="p-0 overflow-y-auto flex-1">
                       <table className="w-full text-sm text-left">
                           <thead className="bg-slate-100 text-slate-600 font-medium sticky top-0">
                               <tr>
                                   <th className="p-3 pl-6">Position</th>
                                   <th className="p-3 text-right">Gesamt (Netto)</th>
                                   <th className="p-3 text-right">Bereits Verr.</th>
                                   <th className="p-3 text-right">Abrechnung</th>
                                   <th className="p-3 text-right pr-6">Betrag (Neu)</th>
                               </tr>
                           </thead>
                           <tbody className="divide-y divide-slate-100">
                               {billingItems.map((item, idx) => {
                                   const totalNet = (item.originalQty || 0) * (item.originalPrice || 0);
                                   return (
                                       <tr key={idx} className="hover:bg-slate-50">
                                           <td className="p-3 pl-6">
                                               <p className="font-bold text-slate-800">{item.description}</p>
                                               <p className="text-xs text-slate-500">{item.originalQty} x € {item.originalPrice?.toFixed(2)}</p>
                                           </td>
                                           <td className="p-3 text-right font-medium">€ {totalNet.toFixed(2)}</td>
                                           <td className="p-3 text-right text-slate-500">€ {item.previouslyBilledNet?.toFixed(2)}</td>
                                           <td className="p-3 text-right">
                                               <div className="flex justify-end space-x-1">
                                                   <select 
                                                        className="text-xs border border-slate-200 rounded p-1"
                                                        value={item.billingMode}
                                                        onChange={e => handleUpdateBillingItem(idx, 'billingMode', e.target.value)}
                                                   >
                                                       <option value="remaining">Restbetrag</option>
                                                       <option value="full">Voll (100%)</option>
                                                       <option value="manual_percent">% Anteil</option>
                                                       <option value="manual_amount">Betrag €</option>
                                                   </select>
                                                   {item.billingMode === 'manual_percent' && (
                                                       <input 
                                                            type="number" 
                                                            className="w-12 text-xs border border-slate-200 rounded p-1 text-center"
                                                            value={item.billPercent}
                                                            onChange={e => handleUpdateBillingItem(idx, 'billPercent', parseFloat(e.target.value))}
                                                       />
                                                   )}
                                               </div>
                                           </td>
                                           <td className="p-3 text-right pr-6">
                                               {item.billingMode === 'manual_amount' ? (
                                                   <input 
                                                        type="number" 
                                                        className="w-20 text-sm font-bold text-right border border-slate-300 rounded p-1"
                                                        value={item.totalNet}
                                                        onChange={e => handleUpdateBillingItem(idx, 'totalNet', parseFloat(e.target.value))}
                                                   />
                                               ) : (
                                                   <span className="font-bold text-brand-600">€ {item.totalNet.toFixed(2)}</span>
                                               )}
                                           </td>
                                       </tr>
                                   );
                               })}
                           </tbody>
                       </table>
                   </div>
                   <div className="p-4 border-t bg-slate-50 flex justify-end space-x-2">
                       <button onClick={() => setIsBillingModalOpen(false)} className="px-4 py-2 text-slate-600 hover:bg-white rounded-lg text-sm">Abbrechen</button>
                       <button onClick={applyBillingItems} className="px-6 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-lg text-sm font-medium flex items-center">
                           <Check className="w-4 h-4 mr-2" /> Positionen übernehmen
                       </button>
                   </div>
               </div>
           </div>
       )}

       {/* SPLIT VIEW CREATOR MODAL */}
       {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-2 bg-slate-900/80 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-none md:rounded-xl shadow-2xl w-full h-full md:h-[95vh] md:max-w-[95vw] overflow-hidden flex flex-col">
              {/* Header */}
              <div className="bg-slate-900 px-4 md:px-6 py-3 md:py-4 border-b border-slate-800 flex justify-between items-center flex-shrink-0 text-white">
                 <h3 className="font-bold flex items-center text-sm md:text-base"><Edit2 className="w-4 h-4 md:w-5 md:h-5 mr-2 text-brand-400" /> {editingId ? `Rechnung ${currentNumber}` : 'Neue Rechnung'}</h3>
                 <button onClick={() => setIsModalOpen(false)}><X className="w-6 h-6 text-slate-400 hover:text-white" /></button>
              </div>
              
              <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
                  {/* LEFT: LIVE PREVIEW - Hidden on Mobile, shown as tab */}
                  <div className="hidden md:flex w-1/2 bg-slate-200 p-8 justify-center overflow-y-auto shadow-inner relative">
                      <div className="absolute top-2 right-2 bg-orange-100 text-orange-700 px-2 py-0.5 text-[10px] font-bold rounded z-10">LIVE VORSCHAU</div>
                      {isPreviewLoading && (
                          <div className="absolute inset-0 bg-white/50 flex items-center justify-center z-20">
                              <Loader2 className="w-8 h-8 animate-spin text-brand-500" />
                          </div>
                      )}
                      <div className="w-[210mm] min-h-[297mm] transform scale-75 origin-top shadow-2xl bg-white">
                          {editingId && invoices.find(i => i.id === editingId)?.fileUrl && (invoices.find(i => i.id === editingId)?.createdBy === 'Import' || invoices.find(i => i.id === editingId)?.createdBy === 'Stapelimport') ? (
                              <iframe 
                                  src={getUploadUrl(invoices.find(i => i.id === editingId)!.fileUrl!)}
                                  className="w-full h-full border-0"
                                  style={{ minHeight: '297mm' }}
                                  title="Importierte Rechnung"
                              />
                          ) : livePreviewHtml ? (
                              <iframe 
                                  srcDoc={livePreviewHtml}
                                  className="w-full h-full border-0"
                                  style={{ minHeight: '297mm' }}
                                  title="Rechnungsvorschau"
                              />
                          ) : (
                              <div className="flex items-center justify-center h-full text-slate-400">
                                  <Loader2 className="w-6 h-6 animate-spin mr-2" />
                                  Vorschau wird geladen...
                              </div>
                          )}
                      </div>
                  </div>

                  {/* RIGHT: FORM */}
                  <div className="w-full md:w-1/2 bg-white flex flex-col border-l border-slate-200 flex-1">
                      <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6 md:space-y-8">
                          
                          {/* 1. EMPFÄNGER */}
                          <div className="space-y-4">
                              <h4 className="text-sm font-bold text-slate-800 border-b pb-2 uppercase tracking-wider">Empfänger & Daten</h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="col-span-2">
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Kunde wählen (aus Kontakten)</label>
                                      <select 
                                        className="w-full rounded-lg border-slate-300"
                                        value={selectedContactId}
                                        onChange={e => setSelectedContactId(e.target.value)}
                                      >
                                          <option value="">-- Manueller Eintrag --</option>
                                          {contacts.filter(c => c.type === 'customer').map(c => (
                                              <option key={c.id} value={c.id}>{c.companyName || `${c.firstName} ${c.lastName}`}</option>
                                          ))}
                                      </select>
                                  </div>
                                  
                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Kunde / Firma Name *</label>
                                      <input type="text" className="w-full rounded-lg border-slate-300" value={customer} onChange={e => setCustomer(e.target.value)} />
                                  </div>
                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Anschrift</label>
                                      <input type="text" className="w-full rounded-lg border-slate-300" value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} placeholder="Straße, PLZ, Ort" />
                                  </div>
                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Kundennummer</label>
                                      <div className="flex items-center space-x-2">
                                          <input type="text" className="w-full rounded-lg border-slate-300" value={customerNumber} onChange={e => setCustomerNumber(e.target.value)} />
                                          <button onClick={() => setShowCustomerNumber(!showCustomerNumber)} title={showCustomerNumber ? "Verstecken" : "Anzeigen"} className="text-slate-400 hover:text-slate-600">
                                              {showCustomerNumber ? <Eye size={20} /> : <EyeOff size={20} />}
                                          </button>
                                      </div>
                                  </div>
                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">UID-Nummer (E-Rechnung)</label>
                                      <input type="text" className="w-full rounded-lg border-slate-300" value={customerUID} onChange={e => setCustomerUID(e.target.value)} placeholder="ATU..." />
                                  </div>
                                  <div className="col-span-2">
                                      <label className="flex items-center space-x-3 cursor-pointer p-3 bg-amber-50 rounded-lg border border-amber-200 hover:bg-amber-100 transition-colors">
                                          <input 
                                              type="checkbox" 
                                              checked={isReverseCharge} 
                                              onChange={e => {
                                                  setIsReverseCharge(e.target.checked);
                                                  if (e.target.checked) {
                                                      // Alle Items auf 0% MwSt setzen
                                                      setItems(items.map(item => ({
                                                          ...item,
                                                          taxRate: 0,
                                                          totalGross: item.totalNet
                                                      })));
                                                  } else {
                                                      // Zurück auf 20% MwSt
                                                      setItems(items.map(item => ({
                                                          ...item,
                                                          taxRate: 20,
                                                          totalGross: item.totalNet * 1.20
                                                      })));
                                                  }
                                              }}
                                              className="w-5 h-5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                          />
                                          <div className="flex-1">
                                              <span className="text-sm font-medium text-slate-700">Reverse Charge (§ 19 UStG)</span>
                                              <p className="text-xs text-slate-500">Steuerschuld geht auf den Leistungsempfänger über — Rechnung ohne USt.</p>
                                          </div>
                                      </label>
                                  </div>
                              </div>
                          </div>

                          {/* 2. PROJEKT & ORT & OFFER ASSIGNMENT */}
                          <div className="space-y-4">
                              <h4 className="text-sm font-bold text-slate-800 border-b pb-2 uppercase tracking-wider">Projektbezug & Verknüpfung</h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="col-span-2">
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Basis-Angebot (Optional)</label>
                                      <div className="flex gap-2">
                                          <select 
                                            className="w-full rounded-lg border-slate-300"
                                            value={selectedOfferId}
                                            onChange={e => setSelectedOfferId(e.target.value)}
                                          >
                                              <option value="">-- Kein Angebot --</option>
                                              {offers
                                                .filter(o => !o.parentOfferId) // Nur Hauptangebote zeigen
                                                .filter(o => o.status === 'Beauftragt' || o.status === 'Angenommen' || o.status === 'Versendet' || o.status === 'Teilabgerechnet')
                                                .map(o => {
                                                  const subOffers = offers.filter(sub => sub.parentOfferId === o.id);
                                                  const totalGross = o.grossAmount + subOffers.reduce((sum, s) => sum + s.grossAmount, 0);
                                                  const hasSubOffers = subOffers.length > 0;
                                                  return (
                                                    <option key={o.id} value={o.id}>
                                                      {o.number}{hasSubOffers ? ` (+${subOffers.length})` : ''} - {o.customerName} (€ {totalGross.toFixed(2)})
                                                    </option>
                                                  );
                                              })}
                                          </select>
                                          {selectedOfferId && (
                                              <button 
                                                onClick={handleOpenBillingModal}
                                                className="whitespace-nowrap px-3 py-2 bg-blue-50 text-blue-600 text-xs font-bold rounded-lg border border-blue-200 hover:bg-blue-100 flex items-center"
                                              >
                                                  <ArrowRight className="w-3 h-3 mr-1" /> Positionen übernehmen
                                              </button>
                                          )}
                                      </div>
                                      
                                      {/* TEILRECHNUNGS-TOGGLE - nur wenn Angebot gewählt */}
                                      {selectedOfferId && (
                                          <div className="mt-3 p-4 bg-gradient-to-r from-amber-50 to-orange-50 rounded-xl border border-amber-200">
                                              <label className="flex items-start space-x-3 cursor-pointer">
                                                  <input 
                                                      type="checkbox" 
                                                      checked={isPartialInvoice} 
                                                      onChange={e => {
                                                          setIsPartialInvoice(e.target.checked);
                                                          if (!e.target.checked) setIsFinalInvoice(false);
                                                      }}
                                                      className="w-5 h-5 mt-0.5 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                                                  />
                                                  <div className="flex-1">
                                                      <span className="text-sm font-bold text-amber-800">Als Teilrechnung erstellen</span>
                                                      <p className="text-xs text-amber-600 mt-0.5">Bisherige Teilrechnungen werden automatisch auf der Rechnung aufgelistet</p>
                                                  </div>
                                              </label>
                                              
                                              {isPartialInvoice && (
                                                  <div className="mt-4 space-y-3">
                                                      {/* Fortschrittsanzeige */}
                                                      <div className="bg-white rounded-lg p-3 border border-amber-200">
                                                          <div className="flex justify-between text-xs mb-2">
                                                              <span className="text-slate-600">Auftragssumme:</span>
                                                              <span className="font-bold text-slate-800">€ {getContractAmount(selectedOfferId).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                                                          </div>
                                                          <div className="flex justify-between text-xs mb-2">
                                                              <span className="text-slate-600">Bereits berechnet ({getPreviousPartialInvoices(selectedOfferId).length} TR):</span>
                                                              <span className="font-bold text-green-600">€ {getPreviousPartialInvoicesTotal(selectedOfferId).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                                                          </div>
                                                          <div className="flex justify-between text-xs mb-2">
                                                              <span className="text-slate-600">Diese Teilrechnung:</span>
                                                              <span className="font-bold text-amber-600">€ {netTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                                                          </div>
                                                          <div className="border-t border-slate-200 pt-2 mt-2">
                                                              <div className="flex justify-between text-xs">
                                                                  <span className="text-slate-600">Noch offen:</span>
                                                                  <span className="font-bold text-slate-800">€ {Math.max(0, getContractAmount(selectedOfferId) - getPreviousPartialInvoicesTotal(selectedOfferId) - netTotal).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                                                              </div>
                                                          </div>
                                                          
                                                          {/* Fortschrittsbalken */}
                                                          <div className="mt-3">
                                                              <div className="flex justify-between text-xs mb-1">
                                                                  <span className="text-slate-500">Fortschritt</span>
                                                                  <span className="font-bold text-slate-700">
                                                                      {Math.min(100, Math.round(((getPreviousPartialInvoicesTotal(selectedOfferId) + netTotal) / getContractAmount(selectedOfferId)) * 100))}%
                                                                  </span>
                                                              </div>
                                                              <div className="h-3 bg-slate-200 rounded-full overflow-hidden">
                                                                  <div 
                                                                      className="h-full bg-gradient-to-r from-green-500 to-amber-500 rounded-full transition-all duration-300"
                                                                      style={{ width: `${Math.min(100, ((getPreviousPartialInvoicesTotal(selectedOfferId) + netTotal) / getContractAmount(selectedOfferId)) * 100)}%` }}
                                                                  />
                                                              </div>
                                                          </div>
                                                      </div>
                                                      
                                                      {/* Bisherige Teilrechnungen Liste */}
                                                      {getPreviousPartialInvoices(selectedOfferId).length > 0 && (
                                                          <div className="bg-white rounded-lg p-3 border border-amber-200">
                                                              <p className="text-xs font-bold text-slate-700 mb-2">Bisherige Teilrechnungen:</p>
                                                              <div className="space-y-1">
                                                                  {getPreviousPartialInvoices(selectedOfferId).map((inv, idx) => (
                                                                      <div key={inv.id} className="flex justify-between text-xs text-slate-600 py-1 border-b border-slate-100 last:border-0">
                                                                          <span>TR {inv.partialInvoiceNumber || idx + 1} - {inv.number} ({new Date(inv.date).toLocaleDateString('de-DE')})</span>
                                                                          <span className="font-medium">€ {(inv.netAmount || 0).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                                                                      </div>
                                                                  ))}
                                                              </div>
                                                          </div>
                                                      )}
                                                      
                                                      {/* Schlussrechnung Option */}
                                                      <label className="flex items-center space-x-3 cursor-pointer p-2 bg-white rounded-lg border border-amber-200 hover:bg-amber-50 transition-colors">
                                                          <input 
                                                              type="checkbox" 
                                                              checked={isFinalInvoice} 
                                                              onChange={e => setIsFinalInvoice(e.target.checked)}
                                                              className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                                                          />
                                                          <div>
                                                              <span className="text-xs font-medium text-slate-700">Dies ist die Schlussrechnung</span>
                                                              <p className="text-[10px] text-slate-500">Bisherige Teilrechnungen werden in der Summe abgezogen</p>
                                                          </div>
                                                      </label>
                                                      
                                                      {/* Auftragssumme anzeigen Toggle */}
                                                      <label className="flex items-center space-x-3 cursor-pointer p-2 bg-white rounded-lg border border-amber-200 hover:bg-amber-50 transition-colors">
                                                          <input 
                                                              type="checkbox" 
                                                              checked={showContractDetails} 
                                                              onChange={e => setShowContractDetails(e.target.checked)}
                                                              className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                                                          />
                                                          <div>
                                                              <span className="text-xs font-medium text-slate-700">Auftragssumme auf Rechnung anzeigen</span>
                                                              <p className="text-[10px] text-slate-500">Zeigt die gelbe Info-Box mit Auftragssumme und bisherigen TRs</p>
                                                          </div>
                                                      </label>
                                                      
                                                      {/* Einfache Abrechnung Toggle */}
                                                      <label className="flex items-center space-x-3 cursor-pointer p-2 bg-white rounded-lg border border-blue-200 hover:bg-blue-50 transition-colors">
                                                          <input 
                                                              type="checkbox" 
                                                              checked={simplePartialInvoice} 
                                                              onChange={e => setSimplePartialInvoice(e.target.checked)}
                                                              className="w-4 h-4 rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                                                          />
                                                          <div>
                                                              <span className="text-xs font-medium text-slate-700">Einfache Abrechnung (ohne Abzüge)</span>
                                                              <p className="text-[10px] text-slate-500">Keine kumulative Berechnung - zeigt nur den eingegebenen Betrag</p>
                                                          </div>
                                                      </label>
                                                  </div>
                                              )}
                                          </div>
                                      )}
                                  </div>

                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Kostenstelle / Projekt</label>
                                      <select className="w-full rounded-lg border-slate-300" value={selectedProjectId} onChange={e => setSelectedProjectId(e.target.value)}>
                                          <option value="">Kein Projekt</option>
                                          {projects.map(p => <option key={p.id} value={p.id}>{p.costCenterCode} - {p.name}</option>)}
                                      </select>
                                  </div>
                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Leistungsort (Adresse)</label>
                                      <input type="text" className="w-full rounded-lg border-slate-300" value={locationAddress} onChange={e => setLocationAddress(e.target.value)} />
                                  </div>
                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Rechnungsdatum</label>
                                      <input type="date" className="w-full rounded-lg border-slate-300" value={date} onChange={e => setDate(e.target.value)} />
                                  </div>
                                  <div>
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Fällig am</label>
                                      <input type="date" className="w-full rounded-lg border-slate-300" value={dueDate} onChange={e => setDueDate(e.target.value)} />
                                  </div>
                                  <div className="col-span-2">
                                      <label className="flex items-center space-x-3 cursor-pointer p-3 bg-slate-50 rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors">
                                          <input 
                                              type="checkbox" 
                                              checked={showServicePeriod} 
                                              onChange={e => setShowServicePeriod(e.target.checked)}
                                              className="w-5 h-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                                          />
                                          <div className="flex-1">
                                              <span className="text-sm font-medium text-slate-700">Leistungszeitraum angeben</span>
                                              <p className="text-xs text-slate-500">Zeitraum der erbrachten Leistung auf der Rechnung anzeigen</p>
                                          </div>
                                      </label>
                                      {showServicePeriod && (
                                          <div className="grid grid-cols-2 gap-3 mt-2">
                                              <div>
                                                  <label className="block text-xs font-medium text-slate-500 mb-1">Von</label>
                                                  <input type="date" className="w-full rounded-lg border-slate-300" value={servicePeriodFrom} onChange={e => setServicePeriodFrom(e.target.value)} />
                                              </div>
                                              <div>
                                                  <label className="block text-xs font-medium text-slate-500 mb-1">Bis</label>
                                                  <input type="date" className="w-full rounded-lg border-slate-300" value={servicePeriodTo} onChange={e => setServicePeriodTo(e.target.value)} />
                                              </div>
                                          </div>
                                      )}
                                      <label className="flex items-center space-x-3 cursor-pointer p-3 bg-slate-50 rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors">
                                          <input 
                                              type="checkbox" 
                                              checked={showQrCode} 
                                              onChange={e => setShowQrCode(e.target.checked)}
                                              className="w-5 h-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                                          />
                                          <div className="flex-1">
                                              <span className="text-sm font-medium text-slate-700">Zahlungs-QR-Code auf Rechnung</span>
                                              <p className="text-xs text-slate-500">EPC-QR-Code für einfache Zahlung per Banking-App</p>
                                          </div>
                                          <svg className="w-8 h-8 text-slate-400" viewBox="0 0 24 24" fill="currentColor">
                                              <path d="M3 3h6v6H3V3zm2 2v2h2V5H5zm8-2h6v6h-6V3zm2 2v2h2V5h-2zM3 13h6v6H3v-6zm2 2v2h2v-2H5zm13-2h1v1h-1v-1zm-3 0h1v3h-1v-3zm-2 0h1v1h-1v-1zm5 0h1v1h-1v-1zm-5 2h1v1h-1v-1zm2 0h1v1h-1v-1zm3 0h1v1h-1v-1zm-5 2h1v1h-1v-1zm3 0h3v1h-3v-1zm-1 2h1v1h-1v-1zm2 0h3v1h-3v-1z"/>
                                          </svg>
                                      </label>
                                  </div>
                              </div>
                          </div>

                          {/* 2.5 TEXTE & ANMERKUNGEN */}
                          <div className="space-y-4">
                              <h4 className="text-sm font-bold text-slate-800 border-b pb-2 uppercase tracking-wider flex items-center">
                                  <PenTool className="w-4 h-4 mr-2"/> Texte & Anmerkungen
                              </h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="col-span-2 md:col-span-1">
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Einleitungstext</label>
                                      <textarea 
                                          className="w-full rounded-lg border-slate-300 text-sm h-24 p-2" 
                                          value={introText}
                                          onChange={e => setIntroText(e.target.value)}
                                          placeholder="Sehr geehrte Damen und Herren..."
                                      />
                                  </div>
                                  <div className="col-span-2 md:col-span-1">
                                      <label className="block text-xs font-medium text-slate-500 mb-1">Fußzeile / Zahlungsbedingungen</label>
                                      <textarea 
                                          className="w-full rounded-lg border-slate-300 text-sm h-24 p-2" 
                                          value={footerText}
                                          onChange={e => setFooterText(e.target.value)}
                                          placeholder="Zahlbar bis..."
                                      />
                                  </div>
                              </div>
                          </div>

                          {/* 3. POSITIONEN */}
                          <div className="space-y-4">
                              <div className="flex justify-between items-center border-b pb-2">
                                  <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Positionen</h4>
                                  <span className="text-xs font-bold">Summe: € {grossTotal.toFixed(2)}</span>
                              </div>
                              
                              {/* HEADER ROW FOR INPUTS */}
                              <div className="grid grid-cols-12 gap-2 px-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                                  <div className="col-span-5">Beschreibung / Leistung</div>
                                  <div className="col-span-2 text-center">Menge / Zeit</div>
                                  <div className="col-span-2 text-right">Einzelpreis</div>
                                  <div className="col-span-2 text-center">Steuer</div>
                                  <div className="col-span-1 text-center"></div>
                              </div>

                              <div className="space-y-3">
                                  {/* Katalog-Autocomplete Datalist */}
                                  <datalist id="ar-service-list">
                                      {serviceCatalog.map(s => <option key={s.id} value={s.title} />)}
                                  </datalist>
                                  
                                  {items.map((item, idx) => (
                                      <div key={item.id} className="bg-slate-50 p-3 rounded border border-slate-200 hover:border-slate-300 transition-colors relative">
                                          {item.offerItemId && (
                                              <div className="absolute top-1 right-8 text-[9px] text-green-600 font-bold bg-green-50 px-1.5 rounded">
                                                  Verknüpft mit Angebot
                                              </div>
                                          )}
                                          <div className="grid grid-cols-12 gap-2 items-start">
                                              <div className="col-span-5">
                                                  <input 
                                                    type="text" 
                                                    list="ar-service-list"
                                                    className="w-full border-slate-200 rounded text-sm font-medium" 
                                                    placeholder="Leistung / Position (Katalog-Suche)" 
                                                    value={item.description} 
                                                    onChange={e => handleUpdateItem(item.id, 'description', e.target.value)} 
                                                  />
                                              </div>
                                              <div className="col-span-2 flex space-x-1">
                                                  <input 
                                                    type="number" 
                                                    className="w-1/2 border-slate-200 rounded text-sm text-center" 
                                                    placeholder="0" 
                                                    value={item.quantity} 
                                                    onChange={e => handleUpdateItem(item.id, 'quantity', parseFloat(e.target.value))} 
                                                  />
                                                  <select 
                                                    className="w-1/2 border-slate-200 rounded text-[10px] px-0 text-center bg-white"
                                                    value={item.unitType || 'piece'}
                                                    onChange={e => handleUpdateItem(item.id, 'unitType', e.target.value)}
                                                  >
                                                      <option value="piece">Stk</option>
                                                      <option value="hours">Std</option>
                                                      <option value="days">Tage</option>
                                                      <option value="flat">Psch</option>
                                                      <option value="m2">m²</option>
                                                      <option value="m3">m³</option>
                                                      <option value="lfm">lfm</option>
                                                      <option value="kg">kg</option>
                                                      <option value="t">t</option>
                                                      <option value="l">Liter</option>
                                                      <option value="set">Set</option>
                                                  </select>
                                              </div>
                                              <div className="col-span-2">
                                                  <input type="number" className="w-full border-slate-200 rounded text-sm text-right" placeholder="€" value={item.unitPriceNet} onChange={e => handleUpdateItem(item.id, 'unitPriceNet', parseFloat(e.target.value))} />
                                              </div>
                                              <div className="col-span-2">
                                                  {isReverseCharge ? (
                                                      <div className="w-full border border-slate-200 rounded text-sm px-3 py-1.5 bg-amber-50 text-amber-700 font-medium">0% (RC)</div>
                                                  ) : (
                                                      <select className="w-full border-slate-200 rounded text-sm" value={item.taxRate} onChange={e => handleUpdateItem(item.id, 'taxRate', parseFloat(e.target.value))}>
                                                          <option value={20}>20%</option>
                                                          <option value={10}>10%</option>
                                                          <option value={0}>0%</option>
                                                      </select>
                                                  )}
                                              </div>
                                              <div className="col-span-1 text-center flex flex-col justify-between h-full">
                                                  <button onClick={() => handleRemoveItem(item.id)} className="text-slate-400 hover:text-red-600 p-1"><Trash2 className="w-4 h-4" /></button>
                                              </div>
                                          </div>
                                          
                                          {/* DATE RANGE SELECTOR FOR DAYS */}
                                          {item.unitType === 'days' && (
                                              <div className="mt-2 flex items-center space-x-4 bg-white p-2 rounded border border-slate-100">
                                                  <div className="text-[10px] font-bold text-slate-500 flex items-center"><CalendarClock className="w-3 h-3 mr-1" /> Zeitraum (Autocalc):</div>
                                                  <div className="flex items-center space-x-2">
                                                      <label className="text-[10px] text-slate-400">Von</label>
                                                      <input type="date" className="text-xs border border-slate-200 rounded px-2 py-1" value={item.dateFrom || ''} onChange={e => handleUpdateItem(item.id, 'dateFrom', e.target.value)} />
                                                  </div>
                                                  <div className="flex items-center space-x-2">
                                                      <label className="text-[10px] text-slate-400">Bis</label>
                                                      <input type="date" className="text-xs border border-slate-200 rounded px-2 py-1" value={item.dateTo || ''} onChange={e => handleUpdateItem(item.id, 'dateTo', e.target.value)} />
                                                  </div>
                                              </div>
                                          )}

                                          {/* Additional Options Row */}
                                          <div className="mt-2 pt-2 border-t border-slate-200/50 flex items-start space-x-4">
                                               <div className="flex-1">
                                                   {/* Toggle Notes */}
                                                   <details className="group">
                                                       <summary className="list-none cursor-pointer text-[10px] font-bold text-brand-600 flex items-center hover:underline mb-1">
                                                           <MessageSquare className="w-3 h-3 mr-1" /> {item.notes ? 'Anmerkung bearbeiten' : 'Anmerkung hinzufügen'}
                                                       </summary>
                                                       <textarea 
                                                            className="w-full text-xs border-slate-200 rounded bg-white h-16"
                                                            placeholder="Detaillierte Beschreibung (erscheint kursiv unter der Position)..."
                                                            value={item.notes || ''}
                                                            onChange={e => handleUpdateItem(item.id, 'notes', e.target.value)}
                                                       ></textarea>
                                                   </details>
                                               </div>
                                               <div className="text-right text-xs">
                                                   <span className="text-slate-400 mr-2">Gesamt Netto:</span>
                                                   <span className="font-bold text-slate-700">€ {item.totalNet.toFixed(2)}</span>
                                               </div>
                                          </div>
                                      </div>
                                  ))}
                                  <button onClick={handleAddItem} className="text-xs text-brand-600 font-bold flex items-center hover:underline mt-2"><Plus className="w-3 h-3 mr-1" /> Position hinzufügen</button>
                                  
                                  {/* Ortstaxe Toggle */}
                                  <div className="mt-4 pt-4 border-t border-slate-200">
                                      <label className="flex items-center space-x-3 cursor-pointer p-3 bg-slate-50 rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors">
                                          <input 
                                              type="checkbox" 
                                              checked={showOrtstaxe} 
                                              onChange={e => setShowOrtstaxe(e.target.checked)}
                                              className="w-5 h-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                                          />
                                          <div className="flex-1">
                                              <span className="text-sm font-medium text-slate-700">Ortstaxe verrechnen</span>
                                              <p className="text-xs text-slate-500">Ortstaxe wird vom Nettobetrag berechnet</p>
                                          </div>
                                      </label>
                                      {showOrtstaxe && (
                                          <div className="flex items-center gap-3 mt-2 p-3 bg-white rounded-lg border border-slate-200">
                                              <select 
                                                  className="rounded-lg border-slate-300 text-sm"
                                                  value={ortstaxeType}
                                                  onChange={e => setOrtstaxeType(e.target.value as 'percent' | 'fixed')}
                                              >
                                                  <option value="percent">Prozent (%)</option>
                                                  <option value="fixed">Fixbetrag (€)</option>
                                              </select>
                                              <input 
                                                  type="number" 
                                                  step="0.01"
                                                  className="w-28 rounded-lg border-slate-300 text-sm"
                                                  value={ortstaxeValue || ''}
                                                  onChange={e => setOrtstaxeValue(parseFloat(e.target.value) || 0)}
                                                  placeholder={ortstaxeType === 'percent' ? 'z.B. 1.5' : 'z.B. 50.00'}
                                              />
                                              <span className="text-xs text-slate-500">
                                                  = € {(ortstaxeType === 'percent' ? (netTotal * ortstaxeValue * 0.01) : ortstaxeValue).toFixed(2)}
                                              </span>
                                          </div>
                                      )}
                                  </div>
                              </div>
                          </div>

                      </div>

                      <div className="p-6 border-t border-slate-200 bg-slate-50 flex justify-between items-center">
                          <div className="text-xs text-slate-500">
                              Netto: € {netTotal.toFixed(2)} | Steuer: € {taxTotal.toFixed(2)}
                              {showOrtstaxe && ortstaxeValue > 0 && (<span> | Ortstaxe: € {(ortstaxeType === 'percent' ? (netTotal * ortstaxeValue * 0.01) : ortstaxeValue).toFixed(2)}</span>)}
                              {' | '}<strong>Gesamt: € {(grossTotal + (showOrtstaxe ? (ortstaxeType === 'percent' ? (netTotal * ortstaxeValue * 0.01) : ortstaxeValue) : 0)).toFixed(2)}</strong>
                          </div>
                          <div className="flex space-x-3">
                              <button onClick={() => setIsModalOpen(false)} disabled={isSaving} className="px-4 py-2 text-slate-600 hover:bg-white rounded-lg text-sm border border-transparent hover:border-slate-300 disabled:opacity-50">Abbrechen</button>
                              <button onClick={handlePreview} disabled={isSaving} className="px-4 py-2 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-sm font-medium flex items-center border border-blue-200 disabled:opacity-50">
                                  <Eye className="w-4 h-4 mr-2" /> Vorschau
                              </button>
                              <button onClick={handleSave} disabled={isSaving} className="px-6 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-lg text-sm font-medium flex items-center shadow-lg disabled:opacity-70 disabled:cursor-wait">
                                  {isSaving ? (
                                      <>
                                          <Loader2 className="w-4 h-4 mr-2 animate-spin" /> PDF wird erstellt...
                                      </>
                                  ) : (
                                      <>
                                          <Check className="w-4 h-4 mr-2" /> {editingId ? 'Änderungen Speichern' : 'Rechnung Erstellen'}
                                      </>
                                  )}
                              </button>
                          </div>
                      </div>
                  </div>
              </div>
           </div>
        </div>
      )}

      {/* ========== EXTERNE RECHNUNG IMPORT MODAL ========== */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="bg-purple-50 px-6 py-4 border-b border-purple-200 flex justify-between items-center">
              <h3 className="font-bold text-slate-800 flex items-center">
                <Upload className="w-5 h-5 mr-2 text-purple-600" />
                Externe Rechnung importieren
              </h3>
              <button onClick={() => { setIsImportModalOpen(false); resetImportForm(); }}>
                <X className="w-5 h-5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-auto p-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* Left: Upload Area */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-2 uppercase">Rechnung hochladen</label>
                  <div
                    className={`relative border-2 border-dashed rounded-xl p-8 text-center transition-all ${
                      isDragOver ? 'border-purple-500 bg-purple-50' : 'border-slate-300 hover:border-purple-400'
                    }`}
                    onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={handleImportDrop}
                  >
                    {importFilePreview ? (
                      <div className="space-y-3">
                        {importFileType === 'application/pdf' ? (
                          <iframe src={importFilePreview} className="w-full h-64 rounded-lg border" />
                        ) : (
                          <img src={importFilePreview} alt="Vorschau" className="max-h-64 mx-auto rounded-lg shadow" />
                        )}
                        <p className="text-xs text-slate-500">{importFileName}</p>
                        {importStatus && (
                          <p className={`text-sm font-medium ${importStatus.includes('✓') ? 'text-green-600' : importStatus.includes('Fehler') ? 'text-red-600' : 'text-blue-600'}`}>
                            {isImportAnalyzing && <Loader2 className="w-4 h-4 inline mr-2 animate-spin" />}
                            {importStatus}
                          </p>
                        )}
                        <button 
                          onClick={() => { setImportFilePreview(''); setImportFileName(''); }}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Andere Datei wählen
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <UploadCloud className="w-12 h-12 mx-auto text-slate-400" />
                        <p className="text-sm text-slate-600">
                          PDF oder Bild hierher ziehen<br />
                          <span className="text-xs text-slate-400">oder klicken zum Auswählen</span>
                        </p>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          onChange={handleImportFileSelect}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </div>
                    )}
                  </div>

                  {/* Info Box */}
                  <div className="mt-4 bg-purple-50 p-3 rounded-lg border border-purple-200">
                    <p className="text-xs text-purple-700">
                      <ExternalLink className="w-3 h-3 inline mr-1" />
                      <strong>Externe Rechnungen</strong> sind Rechnungen, die Sie nicht in diesem System erstellt haben 
                      (z.B. aus altem System, von Partnern, etc.). Die KI analysiert Kunde, Betrag und Datum automatisch.
                    </p>
                  </div>
                </div>

                {/* Right: Form */}
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Rechnungsnummer *</label>
                      <input
                        type="text"
                        className="w-full text-sm rounded-lg border-slate-300"
                        placeholder="z.B. AR-2024-001"
                        value={importData.number || ''}
                        onChange={(e) => setImportData(prev => ({ ...prev, number: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Status</label>
                      <select
                        className="w-full text-sm rounded-lg border-slate-300"
                        value={importData.status}
                        onChange={(e) => setImportData(prev => ({ ...prev, status: e.target.value as InvoiceStatus }))}
                      >
                        <option value={InvoiceStatus.CAPTURED}>Erfasst</option>
                        <option value={InvoiceStatus.SENT}>Versendet</option>
                        <option value={InvoiceStatus.PAID}>Bezahlt</option>
                        <option value={InvoiceStatus.PARTIALLY_PAID}>Teilbezahlt</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Kunde *</label>
                    <input
                      type="text"
                      className="w-full text-sm rounded-lg border-slate-300"
                      placeholder="Kundenname"
                      value={importData.customer || ''}
                      onChange={(e) => setImportData(prev => ({ ...prev, customer: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Projekt zuweisen</label>
                    <select
                      className="w-full text-sm rounded-lg border-slate-300"
                      value={importData.projectId || ''}
                      onChange={(e) => setImportData(prev => ({ ...prev, projectId: e.target.value }))}
                    >
                      <option value="">-- Kein Projekt --</option>
                      {projects.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Rechnungsdatum</label>
                      <input
                        type="date"
                        className="w-full text-sm rounded-lg border-slate-300"
                        value={importData.date || ''}
                        onChange={(e) => setImportData(prev => ({ ...prev, date: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Fälligkeitsdatum</label>
                      <input
                        type="date"
                        className="w-full text-sm rounded-lg border-slate-300"
                        value={importData.dueDate || ''}
                        onChange={(e) => setImportData(prev => ({ ...prev, dueDate: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Netto €</label>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full text-sm rounded-lg border-slate-300"
                        value={importData.netAmount || ''}
                        onChange={(e) => {
                          const net = parseFloat(e.target.value) || 0;
                          const rate = importData.vatRate || 20;
                          const tax = net * (rate / 100);
                          setImportData(prev => ({ ...prev, netAmount: net, taxAmount: tax, amount: net + tax }));
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">USt %</label>
                      <select
                        className="w-full text-sm rounded-lg border-slate-300"
                        value={importData.vatRate || 20}
                        onChange={(e) => {
                          const rate = parseFloat(e.target.value);
                          const net = importData.netAmount || 0;
                          const tax = net * (rate / 100);
                          setImportData(prev => ({ ...prev, vatRate: rate, taxAmount: tax, amount: net + tax }));
                        }}
                      >
                        <option value={20}>20%</option>
                        <option value={13}>13%</option>
                        <option value={10}>10%</option>
                        <option value={0}>0%</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Brutto €</label>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full text-sm rounded-lg border-slate-300 bg-slate-50 font-bold"
                        value={importData.amount?.toFixed(2) || ''}
                        readOnly
                      />
                    </div>
                  </div>

                  {importData.iban && (
                    <div className="bg-green-50 p-3 rounded-lg border border-green-200">
                      <p className="text-xs text-green-700">
                        <CheckCircle className="w-3 h-3 inline mr-1" />
                        IBAN erkannt: <span className="font-mono">{importData.iban}</span>
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 border-t border-slate-200 bg-slate-50 flex justify-between items-center">
              <div className="text-xs text-slate-500">
                {importData.isExternal !== false && <span className="bg-purple-100 text-purple-700 px-2 py-0.5 rounded font-medium">Externe Rechnung</span>}
              </div>
              <div className="flex space-x-3">
                <button 
                  onClick={() => { setIsImportModalOpen(false); resetImportForm(); }}
                  className="px-4 py-2 text-slate-600 hover:bg-white rounded-lg text-sm border border-transparent hover:border-slate-300"
                >
                  Abbrechen
                </button>
                <button 
                  onClick={handleSaveImport}
                  disabled={!importData.customer || !importData.number || !importData.fileUrl}
                  className="px-6 py-2 bg-purple-600 text-white hover:bg-purple-700 rounded-lg text-sm font-medium flex items-center shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4 mr-2" /> Importieren
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BULK IMPORT MODAL (Stapelimport) */}
      {isBulkImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-slate-800 text-lg flex items-center">
                <UploadCloud className="w-5 h-5 mr-2 text-indigo-600" />
                Stapelimport Ausgangsrechnungen
              </h3>
              <button 
                onClick={closeBulkImport} 
                disabled={isBulkProcessing}
                className="text-slate-400 hover:text-slate-600 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isBulkProcessing && !bulkProgress?.completed.length ? (
              <>
                <p className="text-sm text-slate-500 mb-4">
                  Lade mehrere Ausgangsrechnungen (PDF/Bilder) hoch. Die KI analysiert jede automatisch und legt sie als "Erfasst" an.
                </p>

                {/* Datei-Upload Zone */}
                <div 
                  onClick={() => bulkInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsBulkDragging(true); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsBulkDragging(false); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsBulkDragging(false);
                    if (e.dataTransfer.files.length > 0) {
                      const newFiles = Array.from(e.dataTransfer.files).filter(f =>
                        f.type === 'application/pdf' || f.type.startsWith('image/')
                      );
                      setBulkFiles(prev => [...prev, ...newFiles]);
                    }
                  }}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                    isBulkDragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
                  }`}
                >
                  <UploadCloud className="w-10 h-10 text-indigo-400 mx-auto mb-2" />
                  <span className="text-indigo-600 font-medium block">Dateien auswählen</span>
                  <span className="text-xs text-slate-500">PDF, JPG, PNG - mehrere gleichzeitig möglich</span>
                </div>

                {/* Dateiliste */}
                {bulkFiles.length > 0 && (
                  <div className="mb-4">
                    <p className="text-sm font-medium text-slate-700 mb-2">{bulkFiles.length} Datei(en) ausgewählt:</p>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {bulkFiles.map((file, idx) => (
                        <div key={idx} className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg text-sm">
                          <span className="truncate flex-1 mr-2">{file.name}</span>
                          <button 
                            onClick={(e) => { e.stopPropagation(); removeBulkFile(idx); }}
                            className="text-red-500 hover:text-red-700"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Buttons */}
                <div className="flex justify-end gap-3">
                  <button 
                    onClick={closeBulkImport}
                    className="px-4 py-2 text-slate-600 hover:text-slate-800"
                  >
                    Abbrechen
                  </button>
                  <button 
                    onClick={processBulkImport}
                    disabled={bulkFiles.length === 0}
                    className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
                  >
                    <Loader2 className="w-4 h-4 mr-2" />
                    {bulkFiles.length} Rechnungen analysieren
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* Progress Anzeige */}
                <div className="text-center py-4">
                  {isBulkProcessing ? (
                    <>
                      <div className="w-20 h-20 mx-auto mb-4 relative">
                        <svg className="w-20 h-20 transform -rotate-90">
                          <circle cx="40" cy="40" r="35" stroke="#e2e8f0" strokeWidth="6" fill="none" />
                          <circle 
                            cx="40" cy="40" r="35" 
                            stroke="#4f46e5" strokeWidth="6" fill="none"
                            strokeDasharray={`${((bulkProgress?.current || 0) / (bulkProgress?.total || 1)) * 220} 220`}
                            strokeLinecap="round"
                          />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center font-bold text-indigo-600 text-lg">
                          {bulkProgress?.current}/{bulkProgress?.total}
                        </span>
                      </div>
                      <p className="font-medium text-slate-800">KI analysiert...</p>
                      <p className="text-sm text-slate-500 mt-1 truncate px-4">
                        {bulkProgress?.currentFile}
                      </p>
                      <div className="mt-4 bg-slate-100 rounded-full h-2 w-full overflow-hidden">
                        <div 
                          className="bg-indigo-500 h-full transition-all duration-300"
                          style={{ width: `${((bulkProgress?.current || 0) / (bulkProgress?.total || 1)) * 100}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="w-16 h-16 mx-auto mb-4 bg-green-100 rounded-full flex items-center justify-center">
                        <CheckCircle className="w-8 h-8 text-green-600" />
                      </div>
                      <p className="font-bold text-slate-800 text-lg">Import abgeschlossen!</p>
                      <p className="text-sm text-green-600 mt-1">
                        ✅ {bulkProgress?.completed.length} Rechnungen erfolgreich importiert
                      </p>
                      {bulkProgress?.errors.length ? (
                        <div className="mt-3 text-left bg-red-50 p-3 rounded-lg">
                          <p className="text-xs font-medium text-red-700 mb-1">Fehler bei:</p>
                          {bulkProgress.errors.map((err, i) => (
                            <p key={i} className="text-xs text-red-600">{err}</p>
                          ))}
                        </div>
                      ) : null}
                      <button 
                        onClick={closeBulkImport}
                        className="mt-4 bg-slate-800 text-white px-6 py-2 rounded-lg hover:bg-slate-900"
                      >
                        Schließen
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default OutgoingInvoices;
