
import React, {
  useState,
  useRef,
  useMemo,
  useEffect,
} from "react";
import {
  FileText,
  UploadCloud,
  Trash2,
  Check,
  Save,
  X,
  Split,
  Plus,
  Loader2,
  Euro,
  CheckCircle,
  Send,
  MessageSquare,
  Stamp,
  Clock,
  AlertCircle,
  Edit2,
  Search,
  Filter,
  Calendar,
  RefreshCw,
  Building2,
  Tag,
  Printer,
  FileSpreadsheet,
  Download,
  CreditCard,
  Upload,
  Sparkles,
  UserPlus
} from "lucide-react";

import {
  Invoice,
  InvoiceStatus,
  CostCenter,
  Project,
  UserRole,
  InvoiceAllocation,
  User,
  ApprovalData,
  CompanySettings,
  PaymentRecord,
  Contact,
  SubcontractorOffer,
  BankTransaction,
  getCreatedByName,
  isCreatedByApi,
} from "../types";

import { exportToCSV, exportToExcel } from "../services/exportService";
import {
  analyzeInvoiceImage,
  processInvoiceCSV,
} from "../services/geminiService";
import { generateIncomingInvoicesListPDF, generateInvoicePDF, addStampToOriginalPDF } from "../services/pdfService";
import { uploadFileToServer, analyzeFileOnBackend, getUploadUrl, getApiUrl, authFetch } from "../services/apiService";
import { INITIAL_COMPANY_SETTINGS } from "../constants";
import { getTransactionsForInvoice, isInvoiceAssigned } from "../services/assignmentHelpers";

interface InvoicesProps {
  invoices: Invoice[];
  onAddInvoice: (invoice: Invoice) => void;
  onDeleteInvoice: (id: string) => void;
  onUpdateStatus: (id: string, status: InvoiceStatus) => void;
  onApproveInvoice: (id: string, approvalData: ApprovalData) => void;
  onUpdateInvoice?: (invoice: Invoice) => void;
  onUpdatePayment?: (id: string, date: string, amount: number) => void;
  onAddComment?: (id: string, text: string) => void;
  onAddContact?: (contact: Contact) => void;  // NEU: Kontakt direkt aus Rechnung anlegen
  costCenters: CostCenter[];
  categories: string[];
  projects?: Project[];
  contacts?: Contact[];
  userRole?: UserRole;
  currentUser?: User | null;
  companySettings?: CompanySettings;
  transactions?: BankTransaction[];  // NEU: für Zahlungshistorie aus Banking
  prefix?: string;  // Multi-Tenant Support
}

const Invoices: React.FC<InvoicesProps> = ({
  invoices,
  onAddInvoice,
  onDeleteInvoice,
  onUpdateStatus,
  onApproveInvoice,
  onUpdateInvoice,
  onUpdatePayment,
  onAddComment,
  onAddContact,
  costCenters,
  categories,
  projects = [],
  contacts = [],
  userRole = "admin",
  currentUser,
  companySettings,
  transactions = [],
  prefix = 'nexgen_',
}) => {
  const effectiveSettings = companySettings || INITIAL_COMPANY_SETTINGS;

  // Helper für API URLs mit Prefix
  const appendPrefix = (url: string) => {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
  };

  // Helper: Finde alle Bank-Transaktionen die zu einer Rechnung zugewiesen sind
  // Nutzt den shared Helper aus assignmentHelpers.ts
  const getLinkedTransactions = (invoiceId: string) => {
    return getTransactionsForInvoice(invoiceId, transactions);
  };

  // TABS
  const [activeTab, setActiveTab] = useState<
    "all" | "draft" | "approval" | "open" | "paid" | "assigned" | "unassigned"
  >("all");

  // --- FILTER STATE ---
  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterEntity, setFilterEntity] = useState("all"); // CostCenter or Project ID
  const [filterDueDateStart, setFilterDueDateStart] = useState("");
  const [filterDueDateEnd, setFilterDueDateEnd] = useState("");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showDuplicatesOnly, setShowDuplicatesOnly] = useState(false);
  const [focusDuplicateIds, setFocusDuplicateIds] = useState<string[] | null>(null);

  // MODALS
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  // Approval Mode State
  const [isApprovingMode, setIsApprovingMode] = useState(false);
  const [approvalAmount, setApprovalAmount] = useState<number>(0);

  // PAYMENTS
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<"full" | "partial">("full");

  // Helper für Zahlenformatierung (deutsches Format: 1.234,56)
  const formatNumber = (value: number | undefined | null): string => {
    if (value === undefined || value === null || isNaN(value)) return '';
    return value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  
  const parseFormattedNumber = (str: string): number => {
    if (!str) return 0;
    // Entferne Tausendertrennzeichen (.) und ersetze Dezimalkomma (,) durch Punkt
    const cleaned = str.replace(/\./g, '').replace(',', '.');
    return parseFloat(cleaned) || 0;
  };

  // NEW / EDIT INVOICE STATE
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [newInv, setNewInv] = useState<Partial<Invoice>>({
    status: InvoiceStatus.DRAFT,
    category: categories[0] || "Sonstiges",
    date: new Date().toISOString().split("T")[0],
    amount: 0,
    netAmount: 0,
    taxAmount: 0,
    vatRate: 20,
  });
  
  // Multi-MwSt State
  const [isMultiVat, setIsMultiVat] = useState(false);
  const [netKey, setNetKey] = useState(0);
  const [grossKey, setGrossKey] = useState(0);
  const [vatLines, setVatLines] = useState<Array<{id: string; rate: number; netAmount: number; taxAmount: number; grossAmount: number; inputValue: string}>>([
    { id: '1', rate: 20, netAmount: 0, taxAmount: 0, grossAmount: 0, inputValue: '' }
  ]);
  const [originalNetForMultiVat, setOriginalNetForMultiVat] = useState<number>(0); // Speichert den ursprünglichen Netto-Betrag
  
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [fileType, setFileType] = useState<string>("");
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [allocations, setAllocations] = useState<InvoiceAllocation[]>([]);
  const [selectedEntityId, setSelectedEntityId] = useState<string>("");

  // Upload & AI State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  
  // Extrahierte Lieferantendaten für "Als Kontakt anlegen"
  const [extractedSupplierData, setExtractedSupplierData] = useState<{
    name: string;
    address: string;
    street: string;
    zip: string;
    city: string;
    country: string;
    uid: string;
    email: string;
    phone: string;
    iban: string;
    bic: string;
  } | null>(null);
  const [showCreateContactModal, setShowCreateContactModal] = useState(false);
  
  // Bulk Import State (Stapelimport)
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
  const [isDragging, setIsDragging] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [isCsvImporting, setIsCsvImporting] = useState(false);

  // Comments (Detail)
  const [newCommentText, setNewCommentText] = useState("");

  // Entities (Projekt + Kostenstelle)
  const allEntities = useMemo(
    () => [
      ...projects.map((p) => ({
        id: p.id,
        code: p.costCenterCode,
        name: p.name,
        type: "project" as const,
      })),
      ...costCenters.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        type: "cost_center" as const,
      })),
    ],
    [projects, costCenters]
  );

  // Subcontractor Offers State
  const [subcontractorOffers, setSubcontractorOffers] = useState<SubcontractorOffer[]>([]);
  const [selectedSubOfferId, setSelectedSubOfferId] = useState<string>("");

  // Check if selected entity is a project - use allEntities which is always up to date
  const selectedIsProject = useMemo(() => {
    if (!selectedEntityId) return false;
    const entity = allEntities.find(e => e.id === selectedEntityId);
    const isProject = entity?.type === 'project';
    console.log('🏗️ selectedIsProject:', { selectedEntityId, entityType: entity?.type, isProject, allEntitiesCount: allEntities.length });
    return isProject;
  }, [selectedEntityId, allEntities]);

  // State für ALLE Subangebote (für Split-Modus)
  const [allSubcontractorOffers, setAllSubcontractorOffers] = useState<SubcontractorOffer[]>([]);

  // Load ALL subcontractor offers once (for split allocations)
  useEffect(() => {
    const loadAllSubOffers = async () => {
      try {
        const response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers`));
        if (response.ok) {
          const data = await response.json();
          console.log('📦 Alle SUB-Angebote geladen:', data.length);
          setAllSubcontractorOffers(data);
        }
      } catch (e) {
        console.error('Error loading all sub offers:', e);
      }
    };
    loadAllSubOffers();
  }, []);

  // Load subcontractor offers when project is selected (for main assignment)
  useEffect(() => {
    const loadSubOffers = async () => {
      const entity = allEntities.find(e => e.id === selectedEntityId);
      const isProject = entity?.type === 'project';
      
      console.log('🔍 SUB-Angebote Effect:', { selectedEntityId, entityType: entity?.type, isProject });
      
      if (selectedEntityId && isProject) {
        try {
          console.log('📥 Lade SUB-Angebote für Projekt:', selectedEntityId);
          const response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers/project/${selectedEntityId}`));
          if (response.ok) {
            const data = await response.json();
            console.log('✅ SUB-Angebote geladen:', data.length, data);
            setSubcontractorOffers(data);
          } else {
            console.error('❌ SUB-Angebote Fehler:', response.status);
            setSubcontractorOffers([]);
          }
        } catch (e) {
          console.error('Error loading sub offers:', e);
          setSubcontractorOffers([]);
        }
      } else {
        console.log('⏭️ Kein Projekt ausgewählt, leere SUB-Angebote');
        setSubcontractorOffers([]);
        setSelectedSubOfferId("");
      }
    };
    loadSubOffers();
  }, [selectedEntityId, allEntities]);

  const hasApprovalRights =
    userRole === "admin" ||
    currentUser?.role === "admin" ||
    currentUser?.canApprove === true;

  const isAdmin = userRole === "admin" || currentUser?.role === "admin";

  // === DUPLIKAT-ERKENNUNG ===
  const duplicateMap = useMemo(() => {
    const map = new Map<string, { isDuplicate: boolean; duplicateOf: string[]; reason: string }>();
    
    // Nur Eingangsrechnungen prüfen (type === 'incoming' oder kein type gesetzt)
    const incomingInvoices = invoices.filter(inv => !inv.type || inv.type === 'incoming');
    
    incomingInvoices.forEach((inv, index) => {
      const duplicates: string[] = [];
      let reason = '';
      
      // Vergleiche mit allen anderen Rechnungen
      incomingInvoices.forEach((other, otherIndex) => {
        if (index === otherIndex) return; // Nicht mit sich selbst vergleichen
        
        const sameNumber = inv.number && other.number && 
          inv.number.toLowerCase().trim() === other.number.toLowerCase().trim();
        const sameSupplier = inv.supplier && other.supplier && 
          inv.supplier.toLowerCase().trim() === other.supplier.toLowerCase().trim();
        const sameAmount = Math.abs(Number(inv.amount) - Number(other.amount)) < 0.01;
        
        // Datumsdifferenz in Tagen
        let dateDiff = Infinity;
        if (inv.date && other.date) {
          const date1 = new Date(inv.date);
          const date2 = new Date(other.date);
          dateDiff = Math.abs((date1.getTime() - date2.getTime()) / (1000 * 60 * 60 * 24));
        }
        
        // Duplikat: Gleiche Rechnungsnummer UND gleicher Lieferant UND gleicher Betrag
        if (sameNumber && sameSupplier && sameAmount) {
          duplicates.push(other.id);
          reason = `Gleiche RE-Nr "${inv.number}", Lieferant "${inv.supplier}", Betrag €${Number(inv.amount).toFixed(2)}`;
        }
      });
      
      if (duplicates.length > 0) {
        map.set(inv.id, { isDuplicate: true, duplicateOf: duplicates, reason });
      }
    });
    
    return map;
  }, [invoices]);

  // Prüfen ob eine Rechnung ein Duplikat ist
  const isDuplicate = (invoiceId: string): { isDuplicate: boolean; reason: string } => {
    const info = duplicateMap.get(invoiceId);
    return info ? { isDuplicate: true, reason: info.reason } : { isDuplicate: false, reason: '' };
  };

  // Duplikat-Gruppe anzeigen: diese Rechnung + alle ihre Duplikate
  const showDuplicateGroup = (invoiceId: string, e?: React.MouseEvent) => {
    if (e) { e.stopPropagation(); e.preventDefault(); }
    const info = duplicateMap.get(invoiceId);
    if (info) {
      const groupIds = [invoiceId, ...info.duplicateOf];
      setFocusDuplicateIds(groupIds);
      setShowDuplicatesOnly(true);
      setCurrentPage(1);
    }
  };

  const clearDuplicateFocus = () => {
    setFocusDuplicateIds(null);
  };


  // Zuweisung zwischen Transaktion und Rechnung aufloesen
  const handleUnassign = async (transactionId: string, invoiceId: string) => {
    if (!confirm('Zuweisung wirklich aufheben? Die Rechnung wird wieder als "Offen" markiert.')) return;
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(appendPrefix(`${getApiUrl()}/banking/unassign`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ transactionId, invoiceId, invoiceType: 'incoming' })
      });
      if (!response.ok) throw new Error('Fehler beim Aufheben');
      // Seite neu laden um alle Daten zu aktualisieren
      window.location.reload();
    } catch (err) {
      alert('Fehler: ' + (err as Error).message);
    }
  };


  // Lieferantenliste (aus Kontakten + bestehenden Rechnungen)
  const suppliers = useMemo(() => {
    const contactSuppliers = contacts
      .filter((c) => c.type === "supplier")
      .map(
        (c) =>
          c.companyName ||
          [c.firstName, c.lastName].filter(Boolean).join(" ")
      )
      .filter(Boolean) as string[];
    const invoiceSuppliers = invoices
      .map((i) => i.supplier)
      .filter(Boolean) as string[];

    return Array.from(new Set([...contactSuppliers, ...invoiceSuppliers])).sort();
  }, [contacts, invoices]);

  // --- FILTERING LOGIC ---
  const filteredInvoices = invoices.filter((inv) => {
    // 1. Tab Filter
    if (activeTab === "draft" && inv.status !== InvoiceStatus.DRAFT) return false;
    if (activeTab === "approval" && inv.status !== InvoiceStatus.PENDING_APPROVAL && inv.status !== InvoiceStatus.CAPTURED) return false;
    if (activeTab === "open" && !(inv.status === InvoiceStatus.APPROVED || inv.status === InvoiceStatus.PARTIALLY_PAID)) return false;
    if (activeTab === "paid" && inv.status !== InvoiceStatus.PAID) return false;
    if (activeTab === "assigned" && getLinkedTransactions(inv.id).length === 0) return false;
    if (activeTab === "unassigned" && (getLinkedTransactions(inv.id).length > 0 || inv.status === InvoiceStatus.DRAFT)) return false;

    // 2. Search Filter (Number, Supplier)
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchNumber = inv.number.toLowerCase().includes(term);
      const matchSupplier = inv.supplier?.toLowerCase().includes(term);
      if (!matchNumber && !matchSupplier) return false;
    }

    // 3. Category Filter
    if (filterCategory !== "all" && inv.category !== filterCategory) return false;

    // 4. Entity (Cost Center / Project) Filter
    if (filterEntity !== "all") {
        // Direct assignment
        const directMatch = inv.projectId === filterEntity || inv.costCenterId === filterEntity;
        // Split assignment
        const splitMatch = inv.allocations?.some(a => a.entityId === filterEntity);
        
        if (!directMatch && !splitMatch) return false;
    }

    // 5. Due Date Filter
    if (filterDueDateStart && (!inv.dueDate || inv.dueDate < filterDueDateStart)) return false;
    if (filterDueDateEnd && (!inv.dueDate || inv.dueDate > filterDueDateEnd)) return false;

    // 6. Duplikat Filter
    if (showDuplicatesOnly && focusDuplicateIds) {
      if (!focusDuplicateIds.includes(inv.id)) return false;
    } else if (showDuplicatesOnly && !duplicateMap.has(inv.id)) return false;

    return true;
  });

  // Anzahl der Duplikate
  const totalPages = Math.ceil(filteredInvoices.length / pageSize);
  const paginatedInvoices = filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const duplicateCount = duplicateMap.size;

  // Zähler für Zuweisungen
  const assignedCount = invoices.filter(inv => getLinkedTransactions(inv.id).length > 0).length;
  const unassignedCount = invoices.filter(inv => getLinkedTransactions(inv.id).length === 0 && inv.status !== InvoiceStatus.DRAFT && inv.status !== InvoiceStatus.CANCELLED).length;

  const resetFilters = () => {
      setSearchTerm("");
      setFilterCategory("all");
      setFilterEntity("all");
      setFilterDueDateStart("");
      setFilterDueDateEnd("");
      setShowDuplicatesOnly(false);
  };

  const activeFiltersCount = [
      searchTerm,
      filterCategory !== "all",
      filterEntity !== "all",
      filterDueDateStart,
      filterDueDateEnd,
      showDuplicatesOnly
  ].filter(Boolean).length;

  // EXPORT CSV
  const handleExportCSV = () => {
    const headers = [
      "Datum",
      "Referenz",
      "Lieferant",
      "Kategorie",
      "Fälligkeit",
      "Betrag (Brutto)",
      "Bereits Bezahlt",
      "Status",
      "Erstellt von",
    ];
    const csvContent = [
      headers.join(";"),
      ...filteredInvoices.map((inv) => {
        const gross = Number(inv.amount)
          .toFixed(2)
          .replace(".", ",");
        const paid = Number(inv.paidAmount || 0)
          .toFixed(2)
          .replace(".", ",");
        return [
          inv.date,
          inv.number,
          (inv.supplier || "").replace(/;/g, ","),
          inv.category || "",
          inv.dueDate || "",
          gross,
          paid,
          inv.status,
          getCreatedByName(inv.createdBy),
        ].join(";");
      }),
    ].join("\n");

    const blob = new Blob(["\ufeff" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `Eingangsrechnungen_${activeTab}_${new Date()
        .toISOString()
        .slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // EXPORT PDF
  const handleExportPDF = () => {
    const filterName =
      activeTab === "all"
        ? "Alle"
        : activeTab === "draft"
        ? "Entwürfe"
        : activeTab === "approval"
        ? "Zur Freigabe"
        : activeTab === "open"
        ? "Offen"
        : "Bezahlt";

    generateIncomingInvoicesListPDF(
      filteredInvoices,
      effectiveSettings,
      filterName,
      [...costCenters, ...projects]
    );
  };

  // CSV IMPORT LOGIC
  const handleCSVImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files[0]) {
          const file = e.target.files[0];
          setIsCsvImporting(true);
          try {
              const text = await file.text();
              // Call AI to parse and structure
              const results = await processInvoiceCSV(text, categories, effectiveSettings);
              
              if (results && results.length > 0) {
                  let count = 0;
                  results.forEach(raw => {
                      // Create Draft Invoice
                      const invoice: Invoice = {
                          id: `csv-imp-${Date.now()}-${Math.random()}`,
                          type: 'incoming',
                          number: raw.number || `IMP-${Date.now()}`,
                          supplier: raw.supplier || 'Unbekannt',
                          amount: Number(raw.amount) || 0,
                          date: raw.date || new Date().toISOString().split('T')[0],
                          dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
                          status: InvoiceStatus.DRAFT,
                          category: raw.category || 'Sonstiges',
                          aiSuggestion: raw['description'] ? `Import: ${raw['description']}` : 'CSV Import',
                          createdBy: currentUser?.name || 'System Import'
                      };
                      onAddInvoice(invoice);
                      count++;
                  });
                  alert(`${count} Entwürfe erfolgreich aus CSV erstellt!`);
                  setActiveTab('draft'); // Switch to drafts to see them
              } else {
                  alert("Konnte keine gültigen Daten extrahieren. Bitte CSV Format prüfen.");
              }
          } catch (error) {
              console.error("CSV Import Failed", error);
              alert("Fehler beim Importieren der Datei.");
          } finally {
              setIsCsvImporting(false);
              // Reset input
              if (csvInputRef.current) csvInputRef.current.value = "";
          }
      }
  };

  // === BULK IMPORT (Stapelimport mit KI-Vision) ===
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
    const collectedInvoices: Invoice[] = []; // Sammeln statt einzeln syncen
    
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

        // KI-Analyse aufrufen
        const res = await fetch(appendPrefix('/api/analyze/invoice-vision'), {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });

        if (!res.ok) {
          throw new Error('Analyse fehlgeschlagen');
        }

        const data = await res.json();
        
        if (data.invoice) {
          // Rechnung als Entwurf anlegen - alle KI-extrahierten Daten übernehmen
          const invoice: Invoice = {
            id: `bulk-${Date.now()}-${i}`,
            type: 'incoming',
            number: data.invoice.number || `BULK-${Date.now()}-${i}`,
            supplier: data.invoice.supplier || data.invoice.vendorName || 'Unbekannt',
            amount: parseFloat(data.invoice.amount || data.invoice.totalAmount) || 0,
            netAmount: parseFloat(data.invoice.netAmount) || 0,
            taxAmount: parseFloat(data.invoice.taxAmount || data.invoice.vatAmount) || 0,
            vatRate: parseFloat(data.invoice.vatRate) || 20,
            date: data.invoice.date || data.invoice.invoiceDate || new Date().toISOString().split('T')[0],
            dueDate: data.invoice.dueDate || new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
            status: InvoiceStatus.DRAFT,
            category: data.invoice.category || 'Sonstiges',
            // Bankdaten aus KI-Analyse
            iban: data.invoice.iban || '',
            bic: data.invoice.bic || '',
            // Lieferanten-Details für späteren Kontakt-Import
            supplierAddress: data.invoice.supplierAddress || '',
            supplierStreet: data.invoice.supplierStreet || '',
            supplierZip: data.invoice.supplierZip || '',
            supplierCity: data.invoice.supplierCity || '',
            supplierCountry: data.invoice.supplierCountry || '',
            supplierUid: data.invoice.supplierUid || '',
            supplierEmail: data.invoice.supplierEmail || '',
            supplierPhone: data.invoice.supplierPhone || '',
            aiSuggestion: `Stapelimport: ${file.name}${data.invoice.iban ? ' | IBAN erkannt' : ''}`,
            fileUrl: data.fileUrl,  // WICHTIG: Die Datei-URL!
            fileName: data.savedFileName || file.name,
            createdBy: currentUser?.name || 'Stapelimport'
          };
          
          // Nur sammeln, NICHT einzeln syncen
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

      // Kleine Pause zwischen Dateien (Rate Limiting)
      if (i < bulkFiles.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    // BATCH: Alle gesammelten Rechnungen gestaffelt hinzufügen
    if (collectedInvoices.length > 0) {
      console.log(`📦 Stapelimport: ${collectedInvoices.length} Rechnungen syncen...`);
      for (let j = 0; j < collectedInvoices.length; j++) {
        onAddInvoice(collectedInvoices[j]);
        // Kurze Pause alle 5 Rechnungen damit Server nicht überlastet wird
        if (j > 0 && j % 5 === 0) {
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }
    }

    setIsBulkProcessing(false);
    
    // Nach Abschluss: Zur Entwurf-Tab wechseln
    if (bulkProgress?.completed.length) {
      setActiveTab('draft');
    }
  };

  const closeBulkImport = () => {
    setIsBulkImportOpen(false);
    setBulkFiles([]);
    setBulkProgress(null);
    setIsBulkProcessing(false);
  };

  // --- Helper: Due Date Logic ---
  const getDueStatus = (inv: Invoice) => {
      if (inv.status === InvoiceStatus.PAID || !inv.dueDate) return null;
      
      const today = new Date();
      today.setHours(0,0,0,0);
      const due = new Date(inv.dueDate);
      due.setHours(0,0,0,0);
      
      const diffTime = due.getTime() - today.getTime();
      const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (days <= 3) {
          return {
              color: 'bg-red-500',
              text: 'text-red-600',
              label: days < 0 ? `Überfällig (${Math.abs(days)} T)` : (days === 0 ? 'Heute fällig' : `${days} Tage restl.`)
          };
      }
      
      if (days <= 7) {
          return {
              color: 'bg-orange-500',
              text: 'text-orange-600',
              label: `${days} Tage restl.`
          };
      }
      return null;
  };

  // --- Actions ---

  const handleMoveToApproval = (e: React.MouseEvent, inv: Invoice) => {
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    onUpdateStatus(inv.id, InvoiceStatus.PENDING_APPROVAL);
  };

  const handleApproveClick = (e: React.MouseEvent, inv: Invoice) => {
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();

    if (!hasApprovalRights) {
      alert("Keine Berechtigung zur Freigabe.");
      return;
    }

    setSelectedInvoice(inv);
    setApprovalAmount(inv.amount);
    setIsApprovingMode(true);
    setIsViewModalOpen(true);
  };

  const [approving, setApproving] = useState(false);
  
  const executeApproval = async () => {
    if (!selectedInvoice || approving) return;
    setApproving(true);

    try {
      // Ein einziger Backend-Call: Status + Stempel + Audit
      const response = await authFetch(appendPrefix(`${getApiUrl()}/invoices/incoming/${selectedInvoice.id}/approve`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approvedBy: currentUser?.name || 'Admin',
          approvedAmount: approvalAmount,
          originalAmount: approvalAmount !== selectedInvoice.amount ? selectedInvoice.amount : undefined
        })
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Freigabe fehlgeschlagen');
      }

      const result = await response.json();
      console.log(`✅ Freigabe-Stempel auf PDF gesetzt`);

      // Lokalen State mit Server-Daten aktualisieren (kein Full-Save nötig)
      if (result.invoice && onUpdateInvoice) {
        onUpdateInvoice(result.invoice);
      }

    } catch (err) {
      console.error('Freigabe-Fehler:', err);
      alert('Fehler bei der Freigabe: ' + (err as Error).message);
    } finally {
      setApproving(false);
      setIsViewModalOpen(false);
      setIsApprovingMode(false);
    }
  };

  const handleViewClick = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setIsApprovingMode(false);
    setIsViewModalOpen(true);
  };

  const handleDelete = (e: React.MouseEvent, inv: Invoice) => {
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();

    if (inv.status !== InvoiceStatus.DRAFT && !hasApprovalRights) {
      alert("Nur Administratoren dürfen aktive Rechnungen löschen.");
      return;
    }
    if (window.confirm("Wirklich löschen?")) {
      onDeleteInvoice(inv.id);
    }
  };

  const handleAddCommentWrapper = () => {
    if (!selectedInvoice || !newCommentText.trim()) return;
    if (onAddComment) {
      onAddComment(selectedInvoice.id, newCommentText);
    }

    const newComment = {
      id: `c-${Date.now()}`,
      text: newCommentText,
      author: currentUser?.name || "Admin",
      date: new Date().toISOString().split("T")[0],
    };

    setSelectedInvoice({
      ...selectedInvoice,
      comments: [...(selectedInvoice.comments || []), newComment],
    });
    setNewCommentText("");
  };

  const handleDownloadStamped = async () => {
      if (selectedInvoice && effectiveSettings) {
          // Use new function that adds stamp to original PDF
          await addStampToOriginalPDF(selectedInvoice, effectiveSettings);
      }
  };

  // --- PAYMENTS ---

  const openPaymentModal = (e: React.MouseEvent, inv: Invoice) => {
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();

    setSelectedInvoice(inv);
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentMode("full");
    const openAmount = inv.amount - (inv.paidAmount || 0);
    setPaymentAmount(Number(openAmount.toFixed(2)));
    setIsPaymentModalOpen(true);
  };

  const handleExecutePayment = async () => {
    if (!selectedInvoice) return;

    const openAmount =
      selectedInvoice.amount - (selectedInvoice.paidAmount || 0);

    const amountToPay =
      paymentMode === "full"
        ? openAmount
        : Number(paymentAmount || 0);

    if (amountToPay <= 0) {
      alert("Betrag muss positiv sein.");
      return;
    }

    const newPaidAmount = (selectedInvoice.paidAmount || 0) + amountToPay;
    let newStatus = selectedInvoice.status;

    if (newPaidAmount >= selectedInvoice.amount - 0.02) {
      newStatus = InvoiceStatus.PAID;
    } else {
      newStatus = InvoiceStatus.PARTIALLY_PAID;
    }

    const newPaymentRecord: PaymentRecord = {
      id: `pay-${Date.now()}`,
      date: paymentDate,
      amount: amountToPay,
      type: paymentMode,
      recordedBy: currentUser?.name || "System",
    };

    const updatedInvoice: Invoice = {
      ...selectedInvoice,
      status: newStatus,
      paidAmount: newPaidAmount,
      paidDate:
        newStatus === InvoiceStatus.PAID ? paymentDate : undefined,
      paymentHistory: [
        ...(selectedInvoice.paymentHistory || []),
        newPaymentRecord,
      ],
    };

    if (onUpdateInvoice) {
      onUpdateInvoice(updatedInvoice);
    }
    if (onUpdatePayment) {
      // WICHTIG: newPaidAmount (Gesamtsumme) übergeben, nicht nur amountToPay (einzelne Zahlung)
      onUpdatePayment(selectedInvoice.id, paymentDate, newPaidAmount);
    }

    // Bei vollständiger Bezahlung: Stempel permanent auf PDF setzen
    if (newStatus === InvoiceStatus.PAID && selectedInvoice.fileUrl?.toLowerCase().endsWith('.pdf')) {
      try {
        // Kurz warten damit das Invoice-Update im Backend gespeichert ist
        setTimeout(async () => {
          await authFetch(appendPrefix(`${getApiUrl()}/invoices/incoming/${selectedInvoice.id}/stamp`), {
            method: 'POST'
          });
          console.log('✅ Bezahlt-Stempel auf PDF gesetzt');
        }, 500);
      } catch (err) {
        console.error('Fehler beim Setzen des Bezahlt-Stempels:', err);
      }
    }

    setIsPaymentModalOpen(false);
  };

  // --- EDIT HANDLERS ---

  const handleEditClick = (e: React.MouseEvent, inv: Invoice) => {
    e.preventDefault();
    e.stopPropagation();
    
    setEditingInvoiceId(inv.id);
    
    setNewInv({
        ...inv,
        date: inv.date,
        dueDate: inv.dueDate,
        category: inv.category || categories[0],
    });

    if (inv.fileUrl) {
        const fullUrl = getUploadUrl(inv.fileUrl);
        setFilePreviewUrl(fullUrl);
        setFileType(inv.fileUrl.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    } else {
        setFilePreviewUrl(null);
        setFileType("");
    }

    // FIX: Lieferantendaten in extractedSupplierData laden für Formular-Anzeige
    // (wichtig für Stapelimport-Rechnungen - Adresse, Ort, UID werden sonst nicht angezeigt)
    if (inv.supplierAddress || inv.supplierCity || inv.supplierUid || inv.supplierStreet || inv.supplierZip) {
        setExtractedSupplierData({
            name: inv.supplier || '',
            address: inv.supplierAddress || '',
            street: inv.supplierStreet || '',
            zip: inv.supplierZip || '',
            city: inv.supplierCity || '',
            country: inv.supplierCountry || 'Österreich',
            uid: inv.supplierUid || '',
            email: inv.supplierEmail || '',
            phone: inv.supplierPhone || '',
            iban: inv.iban || '',
            bic: inv.bic || ''
        });
    } else {
        setExtractedSupplierData(null);
    }

    if (inv.allocations && inv.allocations.length > 0) {
        setIsSplitMode(true);
        setAllocations(inv.allocations);
        setSelectedEntityId("");
        setSelectedSubOfferId("");
    } else {
        setIsSplitMode(false);
        setAllocations([]);
        if (inv.projectId) setSelectedEntityId(inv.projectId);
        else if (inv.costCenterId) setSelectedEntityId(inv.costCenterId);
        else setSelectedEntityId("");
        // Set SUB offer if exists
        setSelectedSubOfferId(inv.subcontractorOfferId || "");
    }

    setIsCreateModalOpen(true);
  };

  const handleOpenCreateModal = () => {
      setEditingInvoiceId(null);
      setNewInv({
        status: InvoiceStatus.DRAFT,
        category: categories[0] || "Sonstiges",
        date: new Date().toISOString().split("T")[0],
        amount: 0,
        netAmount: 0,
        taxAmount: 0,
        vatRate: 20,
        // Skonto zurücksetzen
        discountType: undefined,
        discountValue: undefined,
        discountAmount: undefined,
        discountReason: undefined,
      });
      setFilePreviewUrl(null);
      setFileType("");
      setAllocations([]);
      setSelectedEntityId("");
      setSelectedSubOfferId("");
      setIsSplitMode(false);
      // Multi-MwSt zurücksetzen
      setIsMultiVat(false);
      setOriginalNetForMultiVat(0);
      setVatLines([{ id: '1', rate: 20, netAmount: 0, taxAmount: 0, grossAmount: 0, inputValue: '' }]);
      // FIX: extractedSupplierData zurücksetzen (sonst bleiben alte Daten von vorheriger Rechnung)
      setExtractedSupplierData(null);
      
      setIsCreateModalOpen(true);
  };

  // --- CREATION / DRAG & DROP / AI / UPLOAD ---

  const processFile = async (file: File) => {
    try {
      setFilePreviewUrl(URL.createObjectURL(file));
      setFileType(file.type);
      setUploadStatus("Analysiere mit KI...");
      setIsAnalyzing(true);

      // KI-Analyse durchführen - speichert auch die Datei auf dem Server
      try {
        const aiResult = await analyzeFileOnBackend(file, 'eingangsrechnungen', prefix);
        if (aiResult) {
          setNewInv((prev) => ({
            ...prev,
            supplier: aiResult.supplier || prev.supplier,
            number: aiResult.number || prev.number,
            amount: aiResult.amount ?? prev.amount,
            netAmount: aiResult.netAmount ?? prev.netAmount,
            taxAmount: aiResult.taxAmount ?? prev.taxAmount,
            vatRate: aiResult.taxRate ?? prev.vatRate ?? 20,
            date: aiResult.date || prev.date,
            dueDate: aiResult.dueDate || prev.dueDate,
            category: aiResult.category || prev.category,
            fileUrl: aiResult.fileUrl || prev.fileUrl,
            // Bankdaten aus KI-Analyse
            iban: aiResult.iban || prev.iban,
            bic: aiResult.bic || prev.bic,
            aiSuggestion: `KI-Analyse: ${aiResult.supplier || 'Rechnung'} - Netto €${aiResult.netAmount?.toFixed(2) || '0'} + ${aiResult.taxRate || 20}% USt = €${aiResult.amount?.toFixed(2) || '0'}${aiResult.iban ? ' | IBAN erkannt' : ''}`,
          }));
          
          // Speichere extrahierte Lieferantendaten für "Als Kontakt anlegen"
          if (aiResult.supplier) {
            setExtractedSupplierData({
              name: aiResult.supplier || '',
              address: aiResult.supplierAddress || '',
              street: aiResult.supplierStreet || '',
              zip: aiResult.supplierZip || '',
              city: aiResult.supplierCity || '',
              country: aiResult.supplierCountry || 'Österreich',
              uid: aiResult.supplierUid || '',
              email: aiResult.supplierEmail || '',
              phone: aiResult.supplierPhone || '',
              iban: aiResult.iban || '',
              bic: aiResult.bic || ''
            });
          }
          
          // fileUrl von der Analyse verwenden - aber Vorschau bleibt lokal (Blob-URL)
          // Server-URL wird nur für die Rechnung selbst gespeichert
          if (aiResult.fileUrl) {
            // Behalte die lokale Blob-URL für die Vorschau - sie funktioniert zuverlässiger
            // Die fileUrl wird in newInv gespeichert (Zeile 1040)
            console.log('📄 Server fileUrl:', aiResult.fileUrl);
          }
          
          setUploadStatus("Analysiert & Gespeichert ✓");
          setTimeout(() => setUploadStatus(""), 3000);
          setIsAnalyzing(false);
          return;
        }
      } catch (err) {
        console.error("KI-Analyse Fehler:", err);
        setUploadStatus("KI-Fehler, lade hoch...");
      }

      // Fallback: Nur Upload ohne KI-Analyse
      const serverUrlData: any = await uploadFileToServer(file, 'eingangsrechnungen', undefined, prefix);

      if (serverUrlData && serverUrlData.fileUrl) {
        const fullUrl = getUploadUrl(serverUrlData.fileUrl);
        setFilePreviewUrl(fullUrl);
        setNewInv((prev) => ({ ...prev, fileUrl: serverUrlData.fileUrl }));
        setUploadStatus("Gespeichert ✓");
        setTimeout(() => setUploadStatus(""), 3000);
      } else {
        setUploadStatus("Upload Fehler");
      }

      setIsAnalyzing(false);
    } catch (err) {
      console.error("processFile Fehler:", err);
      setUploadStatus("Fehler");
      setIsAnalyzing(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleSaveNew = () => {
    if (!newInv.amount && !newInv.netAmount) {
      alert("Bitte Netto- oder Bruttobetrag eingeben.");
      return;
    }
    
    // Split-Validierung: Gegenprobe
    if (isSplitMode) {
      if (allocations.length === 0) {
        alert("Bitte mindestens eine Split-Zuordnung hinzufügen oder Split-Modus deaktivieren.");
        return;
      }
      
      const hasEmptyEntity = allocations.some(a => !a.entityId);
      if (hasEmptyEntity) {
        alert("Bitte alle Split-Zeilen einer Kostenstelle oder einem Projekt zuordnen.");
        return;
      }
      
      // Berücksichtige Skonto/Nachlass bei der Gegenprobe
      const totalAmount = (newInv.amount || 0) - (newInv.discountAmount || 0);
      
      // Berechne finale Beträge für alle Split-Zeilen basierend auf Modus
      const finalAllocations = allocations.map((a, idx) => {
        let finalAmount = a.amount || 0;
        
        if (a.amountMode === 'percent') {
          finalAmount = Math.round(totalAmount * (a.percentValue || 0) / 100 * 100) / 100;
        } else if (a.amountMode === 'rest') {
          const usedByOthers = allocations.reduce((sum, other, i) => {
            if (i === idx) return sum;
            if (other.amountMode === 'rest') return sum;
            if (other.amountMode === 'percent') return sum + (totalAmount * (other.percentValue || 0) / 100);
            return sum + (other.amount || 0);
          }, 0);
          finalAmount = Math.round((totalAmount - usedByOthers) * 100) / 100;
        }
        
        return { ...a, amount: finalAmount };
      });
      
      const splitSum = finalAllocations.reduce((sum, a) => sum + (a.amount || 0), 0);
      const difference = Math.abs(totalAmount - splitSum);
      
      if (difference >= 0.01) {
        alert(`Gegenprobe fehlgeschlagen!\n\nSumme Split-Beträge: € ${splitSum.toFixed(2)}\nRechnungsbetrag (nach Skonto): € ${totalAmount.toFixed(2)}\nDifferenz: € ${(totalAmount - splitSum).toFixed(2)}\n\nBitte korrigieren Sie die Split-Beträge.`);
        return;
      }
      
      // Setze finale Allocations
      setAllocations(finalAllocations);
    }
    
    // Falls nur Netto eingegeben wurde, Brutto berechnen
    let finalAmount = newInv.amount || 0;
    let finalNetAmount = newInv.netAmount || 0;
    let finalTaxAmount = newInv.taxAmount || 0;
    const rate = newInv.vatRate ?? 20;
    
    if (finalNetAmount > 0 && finalAmount === 0) {
      finalTaxAmount = finalNetAmount * (rate / 100);
      finalAmount = finalNetAmount + finalTaxAmount;
    } else if (finalAmount > 0 && finalNetAmount === 0) {
      finalNetAmount = finalAmount / (1 + rate / 100);
      finalTaxAmount = finalAmount - finalNetAmount;
    }

    const baseDate = newInv.date || new Date().toISOString().split("T")[0];

    // Finale Allocations mit berechneten Beträgen
    const totalAmountForSplit = (newInv.amount || 0) - (newInv.discountAmount || 0);
    const finalAllocsForSave = isSplitMode ? allocations.map((a, idx) => {
      let amt = a.amount || 0;
      if (a.amountMode === 'percent') {
        amt = Math.round(totalAmountForSplit * (a.percentValue || 0) / 100 * 100) / 100;
      } else if (a.amountMode === 'rest') {
        const used = allocations.reduce((sum, other, i) => {
          if (i === idx) return sum;
          if (other.amountMode === 'rest') return sum;
          if (other.amountMode === 'percent') return sum + (totalAmountForSplit * (other.percentValue || 0) / 100);
          return sum + (other.amount || 0);
        }, 0);
        amt = Math.round((totalAmountForSplit - used) * 100) / 100;
      }
      return { ...a, amount: amt };
    }) : undefined;

    const now = new Date().toISOString();
    const invoiceData: Invoice = {
      id: editingInvoiceId || `inv-${Date.now()}`,
      type: "incoming",
      number: newInv.number || "NEU",
      supplier: newInv.supplier || "Unbekannt",
      amount: Math.round(finalAmount * 100) / 100,
      netAmount: Math.round(finalNetAmount * 100) / 100,
      taxAmount: Math.round(finalTaxAmount * 100) / 100,
      vatRate: rate,
      vatLines: isMultiVat ? vatLines.map(v => ({ id: v.id, rate: v.rate, netAmount: v.netAmount, taxAmount: v.taxAmount, grossAmount: v.grossAmount })) : undefined,
      // Bankdaten
      iban: newInv.iban || undefined,
      bic: newInv.bic || undefined,
      // Skonto/Nachlass
      discountType: newInv.discountType,
      discountValue: newInv.discountValue,
      discountAmount: newInv.discountAmount,
      discountReason: newInv.discountReason,
      date: baseDate,
      dueDate:
        newInv.dueDate ||
        new Date().toISOString().split("T")[0],
      status: newInv.status || InvoiceStatus.DRAFT,
      category: newInv.category,
      createdBy: editingInvoiceId ? (newInv.createdBy || currentUser?.name) : currentUser?.name,
      createdAt: editingInvoiceId ? (newInv.createdAt || now) : now,
      updatedAt: now,
      fileUrl: newInv.fileUrl || undefined,
      allocations: finalAllocsForSave,
      projectId:
        !isSplitMode &&
        allEntities.find((e) => e.id === selectedEntityId)?.type ===
          "project"
          ? selectedEntityId
          : undefined,
      costCenterId:
        !isSplitMode &&
        allEntities.find((e) => e.id === selectedEntityId)?.type ===
          "cost_center"
          ? selectedEntityId
          : undefined,
      subcontractorOfferId: selectedSubOfferId || undefined,
      comments: editingInvoiceId && newInv.comments ? newInv.comments : undefined,
      paymentHistory: editingInvoiceId && newInv.paymentHistory ? newInv.paymentHistory : undefined,
      paidAmount: editingInvoiceId ? newInv.paidAmount : 0,
      approvalData: editingInvoiceId ? newInv.approvalData : undefined
    };

    if (editingInvoiceId && onUpdateInvoice) {
        onUpdateInvoice(invoiceData);
    } else {
        onAddInvoice(invoiceData);
    }

    setIsCreateModalOpen(false);
    setEditingInvoiceId(null);
    setNewInv({
      amount: 0,
      netAmount: 0,
      taxAmount: 0,
      vatRate: 20,
      category: categories[0],
      date: new Date().toISOString().split("T")[0],
      status: InvoiceStatus.DRAFT,
    });
    setFilePreviewUrl(null);
    setFileType("");
    setAllocations([]);
    setUploadStatus("");
    setSelectedSubOfferId("");
  };

  // --- Rendering helpers ---

  const renderProgressBar = (inv: Invoice) => {
    const paid = inv.paidAmount || 0;
    const total = inv.amount;
    const percent = Math.min(100, (paid / total) * 100);

    if (percent <= 0) return null;

    return (
      <div className="mt-2 w-full">
        <div className="flex justify-between text-[10px] text-slate-500 mb-0.5">
          <span>Bezahlt: € {paid.toFixed(2)}</span>
          <span>{Math.round(percent)}%</span>
        </div>
        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
          <div
            className={`h-full ${
              percent >= 99 ? "bg-green-500" : "bg-yellow-500"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  };

  const renderStamp = (invoice: Invoice) => {
    const isEditable =
      isApprovingMode && selectedInvoice?.id === invoice.id;
    const showStamp = invoice.approvalData || isEditable;

    if (!showStamp) return null;

    const approver =
      invoice.approvalData?.approvedBy ||
      currentUser?.name ||
      "Admin";
    const date = invoice.approvalData?.approvedAt
      ? new Date(invoice.approvalData.approvedAt).toLocaleDateString()
      : new Date().toLocaleDateString();
    const amount = isEditable
      ? approvalAmount
      : invoice.approvalData?.approvedAmount ?? invoice.amount;

    return (
      <div className="absolute top-10 left-1/2 transform -translate-x-1/2 border-2 border-green-600 text-green-600 px-3 py-1 rounded-lg font-bold text-sm uppercase opacity-90 z-30 bg-white/80 backdrop-blur-sm rotate-[-6deg] shadow-md select-none">
        <div className="flex flex-col items-center">
          <div className="flex items-center mb-0.5">
            <Stamp className="w-4 h-4 mr-1" />
            FREIGEGEBEN
          </div>
          <div className="w-full h-px bg-green-600 my-0.5" />
          <div className="text-[10px] font-bold text-center leading-tight space-y-0.5">
            <div>AM: {date}</div>
            <div>VON: {approver}</div>
            <div className="flex items-center justify-center bg-green-50/50 px-1 rounded">
              <span className="mr-1">BETRAG: €</span>
              {isEditable ? (
                <input
                  type="number"
                  value={approvalAmount}
                  onChange={(e) =>
                    setApprovalAmount(parseFloat(e.target.value))
                  }
                  className="bg-transparent border-b border-green-600 text-center font-bold w-16 focus:outline-none text-green-800 h-4 text-xs"
                  autoFocus
                />
              ) : (
                <span>{amount.toFixed(2)}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // --- JSX ---

  return (
    <div className="space-y-6 animate-fade-in">
      {/* HEADER */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-800">
            Eingangsrechnungen
          </h1>
          <span className="px-2.5 py-0.5 bg-slate-100 text-slate-600 text-sm font-medium rounded-full">
            {invoices.filter(i => i.type === 'incoming' || !i.type).length}
          </span>
        </div>
        <div className="flex space-x-3">
          <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
            <button
              onClick={handleExportCSV}
              className="flex items-center px-3 py-2 text-green-700 hover:bg-green-50 rounded text-sm font-medium transition-colors"
              title="Als Excel/CSV"
            >
              <FileText className="w-4 h-4 mr-2" /> CSV
            </button>
            <div className="w-px bg-slate-200 mx-1" />
            <button
              onClick={handleExportPDF}
              className="flex items-center px-3 py-2 text-red-700 hover:bg-red-50 rounded text-sm font-medium transition-colors"
              title="Als PDF Liste"
            >
              <FileText className="w-4 h-4 mr-2" /> PDF
            </button>
          </div>

          <button
            onClick={() => csvInputRef.current?.click()}
            disabled={isCsvImporting}
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg flex items-center hover:bg-emerald-700 shadow-sm font-medium text-sm disabled:opacity-50"
          >
            {isCsvImporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileSpreadsheet className="w-4 h-4 mr-2" />}
            CSV Import
          </button>
          <input 
            type="file" 
            ref={csvInputRef} 
            accept=".csv" 
            className="hidden" 
            onChange={handleCSVImport} 
          />

          <button
            onClick={() => setIsBulkImportOpen(true)}
            className="bg-purple-600 text-white px-4 py-2 rounded-lg flex items-center hover:bg-purple-700 shadow-sm font-medium text-sm"
          >
            <Upload className="w-4 h-4 mr-2" /> Stapelimport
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
            onClick={handleOpenCreateModal}
            className="bg-brand-600 text-white px-4 py-2 rounded-lg flex items-center hover:bg-brand-700 shadow-sm font-medium text-sm"
          >
            <Plus className="w-4 h-4 mr-2" /> Beleg erfassen
          </button>
        </div>
      </div>

      {/* TABS */}
      <div className="flex border-b border-slate-200 space-x-1">
        <button
          onClick={() => { setActiveTab("all"); setCurrentPage(1); }}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg ${
            activeTab === "all"
              ? "bg-slate-800 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Alle <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'all' ? 'bg-slate-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{invoices.length}</span>
        </button>
        <button
          onClick={() => { setActiveTab("draft"); setCurrentPage(1); }}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg ${
            activeTab === "draft"
              ? "bg-slate-800 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Entwurf
        </button>
        <button
          onClick={() => { setActiveTab("approval"); setCurrentPage(1); }}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg ${
            activeTab === "approval"
              ? "bg-slate-800 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Zur Freigabe
        </button>
        <button
          onClick={() => { setActiveTab("open"); setCurrentPage(1); }}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg ${
            activeTab === "open"
              ? "bg-slate-800 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Offen / Freigegeben
        </button>
        <button
          onClick={() => { setActiveTab("paid"); setCurrentPage(1); }}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg ${
            activeTab === "paid"
              ? "bg-slate-800 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Bezahlt
        </button>
        <button
          onClick={() => { setActiveTab("assigned"); setCurrentPage(1); }}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg flex items-center ${
            activeTab === "assigned"
              ? "bg-green-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Zugewiesen {assignedCount > 0 && <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'assigned' ? 'bg-green-500 text-white' : 'bg-green-100 text-green-700'}`}>{assignedCount}</span>}
        </button>
        <button
          onClick={() => { setActiveTab("unassigned"); setCurrentPage(1); }}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg flex items-center ${
            activeTab === "unassigned"
              ? "bg-amber-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Nicht zugewiesen {unassignedCount > 0 && <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'unassigned' ? 'bg-amber-500 text-white' : 'bg-amber-100 text-amber-700'}`}>{unassignedCount}</span>}
        </button>
      </div>

      {/* FILTER BAR */}
      <div className="bg-white p-4 border border-slate-200 border-t-0 shadow-sm mb-4 rounded-b-xl space-y-4">
          <div className="flex flex-col md:flex-row gap-4 items-center">
              {/* Main Search */}
              <div className="relative flex-1 w-full">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400"/>
                  <input 
                      type="text" 
                      placeholder="Suche nach Rechnungsnummer oder Lieferant..." 
                      className="w-full pl-10 pr-10 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                      value={searchTerm}
                      onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                  />
                  {searchTerm && (
                      <button onClick={() => setSearchTerm("")} className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600">
                          <X className="w-4 h-4" />
                      </button>
                  )}
              </div>

              {/* Advanced Toggle & Reset */}
              <div className="flex space-x-2 w-full md:w-auto">
                  {/* Duplikat-Warnung */}
                  {duplicateCount > 0 && (
                      <button 
                          onClick={() => { setShowDuplicatesOnly(!showDuplicatesOnly); setFocusDuplicateIds(null); setCurrentPage(1); }}
                          className={`px-4 py-2 rounded-lg text-sm font-medium border flex items-center transition-colors ${
                            showDuplicatesOnly 
                              ? 'bg-orange-100 border-orange-300 text-orange-800' 
                              : 'bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100'
                          }`}
                          title="Mögliche Duplikate anzeigen"
                      >
                          <AlertCircle className="w-4 h-4 mr-2" />
                          {duplicateCount} Duplikat{duplicateCount !== 1 ? 'e' : ''}
                      </button>
                  )}
                  
                  <button 
                      onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium border flex items-center transition-colors ${showAdvancedFilters ? 'bg-brand-50 border-brand-200 text-brand-700' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                  >
                      <Filter className="w-4 h-4 mr-2" /> Filter
                      {activeFiltersCount > 0 && <span className="ml-2 bg-brand-600 text-white text-[10px] px-1.5 rounded-full">{activeFiltersCount}</span>}
                  </button>
                  {activeFiltersCount > 0 && (
                      <button 
                          onClick={resetFilters}
                          className="px-4 py-2 rounded-lg text-sm font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors flex items-center"
                      >
                          <RefreshCw className="w-3 h-3 mr-2" /> Reset
                      </button>
                  )}
              </div>
          </div>

          {/* Advanced Filters */}
          {showAdvancedFilters && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 animate-slide-up border-t border-slate-100">
                  <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center"><Building2 className="w-3 h-3 mr-1"/> Kostenstelle / Projekt</label>
                      <select 
                          className="w-full border border-slate-300 rounded-lg p-2 text-sm"
                          value={filterEntity}
                          onChange={(e) => setFilterEntity(e.target.value)}
                      >
                          <option value="all">Alle anzeigen</option>
                          {allEntities.map(e => (
                              <option key={e.id} value={e.id}>{e.type === 'project' ? '🏗️' : '🏢'} {e.code} - {e.name}</option>
                          ))}
                      </select>
                  </div>
                  <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center"><Tag className="w-3 h-3 mr-1"/> Kategorie</label>
                      <select 
                          className="w-full border border-slate-300 rounded-lg p-2 text-sm"
                          value={filterCategory}
                          onChange={(e) => setFilterCategory(e.target.value)}
                      >
                          <option value="all">Alle Kategorien</option>
                          {categories.map(c => (
                              <option key={c} value={c}>{c}</option>
                          ))}
                      </select>
                  </div>
                  <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center"><Calendar className="w-3 h-3 mr-1"/> Fällig (Zeitraum)</label>
                      <div className="flex gap-2">
                          <input 
                              type="date" 
                              className="w-full border border-slate-300 rounded-lg p-2 text-xs"
                              value={filterDueDateStart}
                              onChange={(e) => setFilterDueDateStart(e.target.value)}
                          />
                          <span className="self-center text-slate-400">-</span>
                          <input 
                              type="date" 
                              className="w-full border border-slate-300 rounded-lg p-2 text-xs"
                              value={filterDueDateEnd}
                              onChange={(e) => setFilterDueDateEnd(e.target.value)}
                          />
                      </div>
                  </div>
              </div>
          )}
      </div>

      {/* LISTE */}
      {/* Mobile Card List */}
      <div className="mobile-card-list space-y-3">
        {filteredInvoices.length === 0 ? (
          <div className="bg-white rounded-xl p-8 text-center text-slate-400 border border-slate-200">
            Keine Rechnungen gefunden
          </div>
        ) : (
          paginatedInvoices.map((inv) => {
            const dueStatus = getDueStatus(inv);
            return (
              <div
                key={inv.id}
                onClick={() => handleViewClick(inv)}
                className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm active:bg-slate-50"
              >
                <div className="flex justify-between items-start mb-2">
                  <span className={`px-2 py-1 rounded text-xs font-bold ${
                    inv.status === InvoiceStatus.DRAFT ? "bg-slate-100 text-slate-600" :
                    inv.status === InvoiceStatus.PENDING_APPROVAL ? "bg-orange-100 text-orange-700" :
                    inv.status === InvoiceStatus.CAPTURED ? "bg-purple-100 text-purple-700" :
                    inv.status === InvoiceStatus.APPROVED ? "bg-blue-100 text-blue-700" :
                    inv.status === InvoiceStatus.PAID ? "bg-green-100 text-green-700" :
                    "bg-yellow-100 text-yellow-800"
                  }`}>
                    {inv.status}{isCreatedByApi(inv.createdBy) ? " 🤖" : ""}
                  </span>
                  <div className="text-right">
                    <span className="text-lg font-bold text-slate-900">€ {inv.amount?.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                    {inv.discountAmount && inv.discountAmount > 0 && (
                      <div className="text-xs text-orange-600 font-medium">
                        - € {inv.discountAmount.toLocaleString('de-DE', {minimumFractionDigits: 2})} {inv.discountReason || 'Nachlass'}
                        <span className="ml-1 font-bold text-green-600">
                          = € {(inv.amount - inv.discountAmount).toLocaleString('de-DE', {minimumFractionDigits: 2})}
                        </span>
                      </div>
                    )}
                    <div className="text-xs text-slate-500">
                      {/* Netto-Betrag angepasst an Skonto */}
                      {(() => {
                        const originalNet = inv.netAmount ?? (inv.amount / (1 + (inv.vatRate ?? 20) / 100));
                        const discountRatio = inv.discountAmount && inv.amount > 0 ? (inv.amount - inv.discountAmount) / inv.amount : 1;
                        const adjustedNet = originalNet * discountRatio;
                        return (
                          <>
                            Netto €{adjustedNet.toLocaleString('de-DE', {minimumFractionDigits: 2})}
                            {inv.discountAmount && inv.discountAmount > 0 && (
                              <span className="text-orange-500 ml-1">(- €{(originalNet - adjustedNet).toLocaleString('de-DE', {minimumFractionDigits: 2})})</span>
                            )}
                          </>
                        );
                      })()}
                      <span className="ml-1 px-1 bg-slate-100 rounded">{inv.vatRate ?? 20}%</span>
                    </div>
                  </div>
                </div>
                <p className="font-medium text-slate-900 mb-1">{inv.supplier}</p>
                <p className="text-xs text-slate-500 font-mono">{inv.number}</p>
                {/* Duplikat-Warnung */}
                {isDuplicate(inv.id).isDuplicate && (
                  <div className="mt-2 flex items-center gap-1 px-2 py-1 bg-orange-50 border border-orange-200 rounded-lg">
                    <AlertCircle className="w-4 h-4 text-orange-500 flex-shrink-0" />
                    <span className="text-xs text-orange-700 font-medium">Mögliches Duplikat</span>
                  </div>
                )}
                <div className="flex justify-between items-center mt-3 pt-3 border-t border-slate-100">
                  <span className="text-xs text-slate-400">{inv.category || 'Keine Kategorie'}</span>
                  <span className="text-xs text-slate-500">
                    Fällig: {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('de-DE') : '-'}
                  </span>
                </div>
                {dueStatus && (
                  <div className={`mt-2 text-xs font-bold ${dueStatus.text}`}>
                    {dueStatus.label}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      
      {/* Desktop Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden desktop-table">
        <div className="table-wrapper">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-500 font-medium border-b">
            <tr>
              <th className="p-4 w-32">Status</th>
              <th className="p-4">Referenz</th>
              <th className="p-4">Lieferant</th>
              <th className="p-4">Betrag / Zahlung</th>
              <th className="p-4 hide-mobile">Kategorie</th>
              <th className="p-4 hide-mobile">Fälligkeit</th>
              <th className="p-4 text-right">Aktion</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredInvoices.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="p-8 text-center text-slate-400"
                >
                  Keine Rechnungen gefunden, die den Filtern entsprechen.
                </td>
              </tr>
            ) : (
              paginatedInvoices.map((inv) => {
                const hasComments =
                  !!inv.comments && inv.comments.length > 0;
                
                // Urgency Check
                const dueStatus = getDueStatus(inv);

                return (
                  <tr
                    key={inv.id}
                    className="hover:bg-slate-50 transition-colors group cursor-pointer"
                    onClick={() => handleViewClick(inv)}
                  >
                    <td className="p-4">
                      <span
                        className={`px-2 py-1 rounded text-xs font-bold whitespace-nowrap ${
                          inv.status === InvoiceStatus.DRAFT
                            ? "bg-slate-100 text-slate-600"
                            : inv.status ===
                              InvoiceStatus.PENDING_APPROVAL
                            ? "bg-orange-100 text-orange-700"
                            : inv.status === InvoiceStatus.APPROVED
                            ? "bg-blue-100 text-blue-700"
                            : inv.status === InvoiceStatus.PAID
                            ? "bg-green-100 text-green-700"
                            : "bg-yellow-100 text-yellow-800"
                        }`}
                      >
                        {inv.status}
                      </span>
                      {inv.status === InvoiceStatus.PAID &&
                        inv.paidDate && (
                          <div className="text-[10px] text-green-700 font-bold mt-1 flex items-center">
                            <CheckCircle className="w-3 h-3 mr-1" />{" "}
                            Bezahlt{" "}
                            {new Date(
                              inv.paidDate
                            ).toLocaleDateString()}
                            {inv.statusBeforeAssignment && (
                              <Sparkles className="w-3 h-3 ml-1 text-purple-500" title="Automatisch zugewiesen (Banking)" />
                            )}
                          </div>
                        )}
                      
                      {/* DUE DATE INDICATOR BAR */}
                      {dueStatus && (
                          <div className="mt-2 w-full animate-fade-in">
                              <div className={`text-[10px] font-bold mb-0.5 ${dueStatus.text}`}>
                                  {dueStatus.label}
                              </div>
                              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                  <div className={`h-full ${dueStatus.color}`} style={{width: '100%'}}></div>
                              </div>
                          </div>
                      )}
                    </td>
                    <td className="p-4 font-mono text-slate-700 relative">
                      {inv.number}
                      {hasComments && (
                        <div
                          className="absolute top-2 left-0 -ml-2 bg-red-500 rounded-full p-0.5 border border-white"
                          title="Kommentare vorhanden"
                        >
                          <MessageSquare
                            size={8}
                            className="text-white fill-white"
                          />
                        </div>
                      )}
                    </td>
                    <td className="p-4 font-medium">
                      <div className="flex items-center gap-2">
                        {inv.supplier}
                        {isDuplicate(inv.id).isDuplicate && (
                          <span 
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded text-xs font-medium"
                            title={isDuplicate(inv.id).reason}
                          >
                            <AlertCircle className="w-3 h-3" />
                            Duplikat?
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="font-bold">
                        €{" "}
                        {inv.amount.toLocaleString("de-DE", {
                          minimumFractionDigits: 2,
                        })}
                      </div>
                      {inv.discountAmount && inv.discountAmount > 0 && (
                        <div className="text-xs text-orange-600">
                          - € {inv.discountAmount.toFixed(2)} → <span className="font-bold text-green-600">€ {(inv.amount - inv.discountAmount).toFixed(2)}</span>
                        </div>
                      )}
                      <div className="text-xs text-slate-500">
                        {/* Netto-Betrag angepasst an Skonto */}
                        {(() => {
                          const originalNet = inv.netAmount ?? (inv.amount / (1 + (inv.vatRate ?? 20) / 100));
                          const discountRatio = inv.discountAmount && inv.amount > 0 ? (inv.amount - inv.discountAmount) / inv.amount : 1;
                          const adjustedNet = originalNet * discountRatio;
                          return (
                            <>
                              Netto €{adjustedNet.toLocaleString("de-DE", {minimumFractionDigits: 2})}
                              {inv.discountAmount && inv.discountAmount > 0 && (
                                <span className="text-orange-500 ml-1">(↓)</span>
                              )}
                            </>
                          );
                        })()}
                        <span className="ml-1 text-slate-400">({inv.vatRate ?? 20}%)</span>
                      </div>
                      {renderProgressBar(inv)}
                    </td>
                    <td className="p-4 text-slate-600">
                      {inv.category}
                    </td>
                    <td className="p-4 text-slate-600 text-xs">
                        {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : '-'}
                    </td>
                    <td
                      className="p-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex justify-end space-x-2">
                        {inv.status === InvoiceStatus.DRAFT && (
                          <button
                            onClick={(e) =>
                              handleMoveToApproval(e, inv)
                            }
                            className="bg-purple-100 text-purple-700 px-3 py-1.5 rounded-md text-xs font-bold hover:bg-purple-200 border border-purple-200 flex items-center shadow-sm"
                            title="An Buchhaltung senden"
                          >
                            <Send className="w-3 h-3 mr-1.5" /> Zur
                            Freigabe
                          </button>
                        )}

                        {(inv.status === InvoiceStatus.PENDING_APPROVAL ||
                          inv.status === InvoiceStatus.CAPTURED) &&
                          (hasApprovalRights ? (
                            <button
                              onClick={(e) =>
                                handleApproveClick(e, inv)
                              }
                              className="bg-orange-100 text-orange-700 px-3 py-1.5 rounded-md text-xs font-bold hover:bg-orange-200 border border-orange-200 flex items-center shadow-sm"
                              title="Jetzt genehmigen"
                            >
                              <Check className="w-3 h-3 mr-1.5" />{" "}
                              Freigeben
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 italic px-2">
                              Wartet...
                            </span>
                          ))}

                        {(inv.status === InvoiceStatus.APPROVED ||
                          inv.status ===
                            InvoiceStatus.PARTIALLY_PAID) && (
                          <button
                            onClick={(e) =>
                              openPaymentModal(e, inv)
                            }
                            className="bg-green-100 text-green-700 px-3 py-1.5 rounded-md text-xs font-bold hover:bg-green-200 border border-green-200 flex items-center shadow-sm"
                          >
                            <Euro className="w-3 h-3 mr-1.5" /> Bezahlt
                            am
                          </button>
                        )}

                        {/* EDIT BUTTON (Only Admins) */}
                        {isAdmin && (
                            <button
                                onClick={(e) => handleEditClick(e, inv)}
                                className="p-1.5 text-slate-400 hover:text-brand-600 transition-colors hover:bg-brand-50 rounded"
                                title="Bearbeiten"
                            >
                                <Edit2 className="w-4 h-4" />
                            </button>
                        )}

                        <button
                          onClick={(e) => handleDelete(e, inv)}
                          className="p-1.5 text-slate-300 hover:text-red-500 transition-colors hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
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

      {/* PAYMENT MODAL */}
      {isPaymentModalOpen && selectedInvoice && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div
            className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-lg text-slate-800">
                Zahlung erfassen
              </h3>
              <button
                onClick={() => setIsPaymentModalOpen(false)}
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-lg mb-4 text-sm border border-slate-200">
              <div className="flex justify-between mb-1">
                <span>Gesamtbetrag:</span>
                <b>€ {selectedInvoice.amount.toFixed(2)}</b>
              </div>
              <div className="flex justify-between text-green-600 mb-1">
                <span>Bereits bezahlt:</span>
                <b>
                  € {(selectedInvoice.paidAmount || 0).toFixed(2)}
                </b>
              </div>
              <div className="border-t border-slate-200 mt-2 pt-2 flex justify-between text-red-600 font-bold">
                <span>Offen:</span>
                <span>
                  €{" "}
                  {(
                    selectedInvoice.amount -
                    (selectedInvoice.paidAmount || 0)
                  ).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">
                  Bezahlt am
                </label>
                <input
                  type="date"
                  className="w-full border border-slate-300 p-2.5 rounded-lg"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">
                  Art der Zahlung
                </label>
                <div className="flex space-x-2">
                  <button
                    onClick={() => {
                      setPaymentMode("full");
                      const openAmount =
                        selectedInvoice.amount -
                        (selectedInvoice.paidAmount || 0);
                      setPaymentAmount(
                        Number(openAmount.toFixed(2))
                      );
                    }}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-colors ${
                      paymentMode === "full"
                        ? "bg-slate-800 text-white border-slate-800"
                        : "bg-white text-slate-600 border-slate-300"
                    }`}
                  >
                    Vollzahlung
                  </button>
                  <button
                    onClick={() => setPaymentMode("partial")}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-colors ${
                      paymentMode === "partial"
                        ? "bg-slate-800 text-white border-slate-800"
                        : "bg-white text-slate-600 border-slate-300"
                    }`}
                  >
                    Teilzahlung
                  </button>
                </div>
              </div>

              {paymentMode === "partial" && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    Betrag (€)
                  </label>
                  <input
                    type="number"
                    className="w-full border border-slate-300 p-2.5 rounded-lg font-bold text-lg"
                    value={paymentAmount}
                    onChange={(e) =>
                      setPaymentAmount(parseFloat(e.target.value))
                    }
                  />
                </div>
              )}
            </div>
            <button
              onClick={handleExecutePayment}
              className="w-full mt-6 bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-lg shadow-lg flex justify-center items-center transition-transform active:scale-95"
            >
              <Check className="w-4 h-4 mr-2" /> Zahlung speichern
            </button>
          </div>
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 md:p-4">
          <div
            className="bg-white rounded-none md:rounded-xl shadow-2xl w-full md:max-w-[95vw] h-full md:h-[90vh] flex flex-col md:flex-row overflow-hidden modal-fullscreen"
            onClick={(e) => e.stopPropagation()}
          >
            {/* LEFT: Upload */}
            <div
              className={`w-full md:w-1/2 p-4 md:p-6 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col items-center justify-center relative transition-colors min-h-[200px] md:min-h-0 ${
                isDragging
                  ? "bg-brand-50 border-brand-400"
                  : "bg-slate-100"
              }`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {filePreviewUrl ? (
                <div className="relative w-full h-full flex items-center justify-center bg-slate-100">
                  {fileType === "application/pdf" ||
                  filePreviewUrl.endsWith(".pdf") ? (
                    <iframe
                      src={filePreviewUrl}
                      className="w-full h-full border-none shadow-md rounded-lg"
                      title="PDF Vorschau"
                    />
                  ) : (
                    <img
                      src={filePreviewUrl}
                      className="max-w-full max-h-full object-contain shadow-md rounded-lg"
                    />
                  )}
                  <div className="absolute bottom-4 left-0 right-0 text-center bg-white/80 p-2 rounded shadow">
                    <p className="text-xs font-bold text-green-600">
                      {uploadStatus || "Vorschau"}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer p-8 border-2 border-dashed rounded-xl flex flex-col items-center text-slate-400 transition-colors ${
                    isDragging
                      ? "border-brand-500 text-brand-600 bg-white"
                      : "border-slate-300 hover:border-slate-400 hover:bg-white"
                  }`}
                >
                  <UploadCloud
                    className={`w-12 h-12 mb-2 ${
                      isDragging ? "animate-bounce" : ""
                    }`}
                  />
                  <span className="text-sm font-bold">
                    {isDragging
                      ? "Datei hier loslassen"
                      : "Beleg hier ablegen"}
                  </span>
                  <span className="text-[10px] mt-1">
                    oder klicken zum Upload (PDF, JPG)
                  </span>
                  <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    accept="image/*,.pdf"
                    onChange={handleFileSelect}
                  />
                </div>
              )}

              {isAnalyzing && (
                <div className="absolute inset-0 bg-white/80 flex flex-col items-center justify-center z-10">
                  <Loader2 className="animate-spin text-brand-600 mb-2 w-8 h-8" />
                  <span className="font-bold text-brand-600 text-sm">
                    Beleg wird mit KI analysiert...
                  </span>
                </div>
              )}
            </div>

            {/* RIGHT: Form */}
            <div className="w-full md:w-1/2 p-4 md:p-8 overflow-y-auto bg-white relative flex flex-col flex-1">
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="absolute top-2 md:top-4 right-2 md:right-4 p-2 bg-slate-100 rounded-full hover:bg-slate-200 z-10"
              >
                <X className="w-5 h-5 text-slate-600" />
              </button>

              <h2 className="text-lg md:text-xl font-bold mb-4 md:mb-6 text-slate-800 flex items-center pr-10">
                <FileText className="w-5 h-5 mr-2 text-brand-600" />{" "}
                {editingInvoiceId ? 'Rechnung bearbeiten' : 'Belegdaten erfassen'}
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5 mb-4 md:mb-6">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    Lieferant
                  </label>
                  <div className="relative">
                    <input
                      list="suppliers-list"
                      className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                      value={newInv.supplier || ""}
                      onChange={(e) =>
                        setNewInv({
                          ...newInv,
                          supplier: e.target.value,
                        })
                      }
                      placeholder="Name eingeben oder auswählen"
                    />
                    <datalist id="suppliers-list">
                      {suppliers.map((s, idx) => (
                        <option key={idx} value={s} />
                      ))}
                    </datalist>
                  </div>
                  {/* "Als Kontakt anlegen" Button wenn Lieferant noch nicht existiert */}
                  {newInv.supplier && 
                   !contacts.some(c => 
                     c.companyName?.toLowerCase() === newInv.supplier?.toLowerCase() ||
                     c.name?.toLowerCase() === newInv.supplier?.toLowerCase()
                   ) && (
                    <button
                      type="button"
                      onClick={() => setShowCreateContactModal(true)}
                      className="mt-1 text-xs text-brand-600 hover:text-brand-800 flex items-center gap-1"
                    >
                      <UserPlus className="w-3 h-3" />
                      Als neuen Kontakt anlegen
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    Referenz / Nr.
                  </label>
                  <input
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                    value={newInv.number || ""}
                    onChange={(e) =>
                      setNewInv({
                        ...newInv,
                        number: e.target.value,
                      })
                    }
                    placeholder="Rechnungs-Nr."
                  />
                </div>

                {/* Bankdaten */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    IBAN
                  </label>
                  <input
                    className="w-full border border-slate-300 p-2.5 rounded-lg font-mono text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                    value={newInv.iban || ""}
                    onChange={(e) =>
                      setNewInv({
                        ...newInv,
                        iban: e.target.value.toUpperCase().replace(/\s/g, ''),
                      })
                    }
                    placeholder="AT12 3456 7890 1234 5678"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    BIC
                  </label>
                  <input
                    className="w-full border border-slate-300 p-2.5 rounded-lg font-mono text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                    value={newInv.bic || ""}
                    onChange={(e) =>
                      setNewInv({
                        ...newInv,
                        bic: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="BKAUATWW"
                  />
                </div>

                {/* Lieferanten-Adresse (aus KI-Analyse) */}
                <div className="col-span-2 border-t border-slate-200 pt-4 mt-2">
                  <p className="text-xs font-bold text-slate-400 mb-3 uppercase">Lieferanten-Details (optional)</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Adresse</label>
                      <input
                        className="w-full border border-slate-300 p-2 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                        value={extractedSupplierData?.street || ''}
                        onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, street: e.target.value} : {
                          name: newInv.supplier || '', address: '', street: e.target.value, zip: '', city: '', country: 'Österreich', uid: '', email: '', phone: '', iban: newInv.iban || '', bic: newInv.bic || ''
                        })}
                        placeholder="Straße, Hausnummer"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">UID-Nr.</label>
                      <input
                        className="w-full border border-slate-300 p-2 rounded-lg text-sm font-mono focus:ring-2 focus:ring-brand-500 outline-none"
                        value={extractedSupplierData?.uid || ''}
                        onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, uid: e.target.value} : {
                          name: newInv.supplier || '', address: '', street: '', zip: '', city: '', country: 'Österreich', uid: e.target.value, email: '', phone: '', iban: newInv.iban || '', bic: newInv.bic || ''
                        })}
                        placeholder="ATU12345678"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">PLZ</label>
                      <input
                        className="w-full border border-slate-300 p-2 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                        value={extractedSupplierData?.zip || ''}
                        onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, zip: e.target.value} : {
                          name: newInv.supplier || '', address: '', street: '', zip: e.target.value, city: '', country: 'Österreich', uid: '', email: '', phone: '', iban: newInv.iban || '', bic: newInv.bic || ''
                        })}
                        placeholder="1010"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Ort</label>
                      <input
                        className="w-full border border-slate-300 p-2 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                        value={extractedSupplierData?.city || ''}
                        onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, city: e.target.value} : {
                          name: newInv.supplier || '', address: '', street: '', zip: '', city: e.target.value, country: 'Österreich', uid: '', email: '', phone: '', iban: newInv.iban || '', bic: newInv.bic || ''
                        })}
                        placeholder="Wien"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Land</label>
                      <input
                        className="w-full border border-slate-300 p-2 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                        value={extractedSupplierData?.country || 'Österreich'}
                        onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, country: e.target.value} : {
                          name: newInv.supplier || '', address: '', street: '', zip: '', city: '', country: e.target.value, uid: '', email: '', phone: '', iban: newInv.iban || '', bic: newInv.bic || ''
                        })}
                        placeholder="Österreich"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    Netto (€)
                  </label>
                  <input
                    key={`net-${editingInvoiceId}-${isCreateModalOpen}-${netKey}`}
                    type="text"
                    inputMode="decimal"
                    className="w-full border border-slate-300 p-2.5 rounded-lg font-bold text-lg text-right"
                    defaultValue={newInv.netAmount ? formatNumber(newInv.netAmount) : ''}
                    placeholder="0,00"
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^\d,.-]/g, '');
                      const net = parseFormattedNumber(raw);
                      if (!isMultiVat) {
                        const rate = newInv.vatRate ?? 20;
                        const tax = net * (rate / 100);
                        setNewInv({
                          ...newInv,
                          netAmount: net,
                          taxAmount: Math.round(tax * 100) / 100,
                          amount: Math.round((net + tax) * 100) / 100,
                        });
                        setGrossKey(k => k + 1);
                      }
                    }}
                    onBlur={(e) => {
                      // Beim Verlassen: Feld formatieren
                      const raw = e.target.value.replace(/[^\d,.-]/g, '');
                      const net = parseFormattedNumber(raw);
                      if (net > 0) {
                        e.target.value = formatNumber(net);
                      }
                    }}
                    disabled={isMultiVat}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-500 uppercase">
                      USt-Satz
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isMultiVat) {
                          // Multi-MwSt aktivieren - speichere Original-Netto und starte mit leerer Zeile
                          const currentNet = newInv.netAmount || 0;
                          setOriginalNetForMultiVat(currentNet);
                          setVatLines([{ id: '1', rate: 20, netAmount: 0, taxAmount: 0, grossAmount: 0, inputValue: '' }]);
                        } else {
                          // Multi-MwSt deaktivieren - stelle Original wieder her
                          const rate = newInv.vatRate ?? 20;
                          const net = originalNetForMultiVat;
                          const tax = net * (rate / 100);
                          setNewInv({
                            ...newInv,
                            netAmount: net,
                            taxAmount: Math.round(tax * 100) / 100,
                            amount: Math.round((net + tax) * 100) / 100,
                          });
                        }
                        setIsMultiVat(!isMultiVat);
                      }}
                      className={`text-[10px] px-2 py-0.5 rounded ${isMultiVat ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                      {isMultiVat ? '✓ Multi-MwSt' : 'Multi-MwSt'}
                    </button>
                  </div>
                  <select
                    className="w-full border border-slate-300 p-2.5 rounded-lg bg-white font-medium"
                    value={newInv.vatRate ?? 20}
                    onChange={(e) => {
                      const rate = parseInt(e.target.value);
                      const net = newInv.netAmount ?? 0;
                      const tax = net * (rate / 100);
                      setNewInv({
                        ...newInv,
                        vatRate: rate,
                        taxAmount: Math.round(tax * 100) / 100,
                        amount: Math.round((net + tax) * 100) / 100,
                      });
                      setGrossKey(k => k + 1);
                    }}
                    disabled={isMultiVat}
                  >
                    <option value={20}>20%</option>
                    <option value={13}>13%</option>
                    <option value={10}>10%</option>
                    <option value={0}>0% (steuerfrei)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    USt (€)
                  </label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg bg-slate-50 text-slate-600 text-right"
                    value={formatNumber(newInv.taxAmount)}
                    placeholder="0,00"
                    readOnly
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    Brutto (€)
                  </label>
                  <input
                    key={`gross-${editingInvoiceId}-${isCreateModalOpen}-${grossKey}`}
                    type="text"
                    inputMode="decimal"
                    className="w-full border border-slate-300 p-2.5 rounded-lg font-bold text-lg bg-blue-50 text-blue-800 text-right"
                    defaultValue={newInv.amount ? formatNumber(newInv.amount) : ''}
                    placeholder="0,00"
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^\d,.-]/g, '');
                      const gross = parseFormattedNumber(raw);
                      if (!isMultiVat) {
                        const rate = newInv.vatRate ?? 20;
                        const net = gross / (1 + rate / 100);
                        const tax = gross - net;
                        setNewInv({
                          ...newInv,
                          amount: gross,
                          netAmount: Math.round(net * 100) / 100,
                          taxAmount: Math.round(tax * 100) / 100,
                        });
                        setNetKey(k => k + 1);
                      }
                    }}
                    onBlur={(e) => {
                      // Beim Verlassen: Feld formatieren
                      const raw = e.target.value.replace(/[^\d,.-]/g, '');
                      const gross = parseFormattedNumber(raw);
                      if (gross > 0) {
                        e.target.value = formatNumber(gross);
                      }
                    }}
                    disabled={isMultiVat}
                  />
                </div>

                {/* Multi-MwSt Bereich */}
                {isMultiVat && (
                  <div className="col-span-2 bg-orange-50 p-4 rounded-lg border border-orange-200">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold text-orange-700">🧾 Mehrere MwSt-Sätze</span>
                      <span className="text-xs text-orange-600">
                        Basis-Netto: € {formatNumber(originalNetForMultiVat)}
                      </span>
                    </div>
                    
                    {/* Berechne Rest */}
                    {(() => {
                      const usedNet = vatLines.reduce((s, v) => s + v.netAmount, 0);
                      const remainingNet = Math.max(0, originalNetForMultiVat - usedNet);
                      const isComplete = Math.abs(remainingNet) < 0.01;
                      
                      return (
                        <>
                          {vatLines.map((line, idx) => (
                            <div key={line.id} className="bg-white p-3 rounded-lg border border-orange-100 mb-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-500 w-6">#{idx + 1}</span>
                                <select
                                  className="w-20 border border-slate-300 p-2 text-sm rounded-md"
                                  value={line.rate}
                                  onChange={(e) => {
                                    const newLines = [...vatLines];
                                    const rate = parseInt(e.target.value);
                                    newLines[idx].rate = rate;
                                    newLines[idx].taxAmount = Math.round(newLines[idx].netAmount * rate / 100 * 100) / 100;
                                    newLines[idx].grossAmount = Math.round((newLines[idx].netAmount + newLines[idx].taxAmount) * 100) / 100;
                                    setVatLines(newLines);
                                    // Update Gesamtbeträge
                                    const totalNet = newLines.reduce((s, v) => s + v.netAmount, 0);
                                    const totalTax = newLines.reduce((s, v) => s + v.taxAmount, 0);
                                    const totalGross = newLines.reduce((s, v) => s + v.grossAmount, 0);
                                    setNewInv({ ...newInv, netAmount: totalNet, taxAmount: totalTax, amount: totalGross });
                                  }}
                                >
                                  <option value={20}>20%</option>
                                  <option value={13}>13%</option>
                                  <option value={10}>10%</option>
                                  <option value={0}>0%</option>
                                </select>
                                <div className="flex-1">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="Netto eingeben..."
                                    className="w-full border border-slate-300 p-2 text-sm rounded-md text-right"
                                    value={line.inputValue}
                                    onChange={(e) => {
                                      // Erlaube nur Zahlen, Komma, Punkt
                                      const raw = e.target.value.replace(/[^\d,.-]/g, '');
                                      const newLines = [...vatLines];
                                      newLines[idx].inputValue = raw;
                                      // Parse und berechne
                                      const net = parseFormattedNumber(raw);
                                      newLines[idx].netAmount = net;
                                      newLines[idx].taxAmount = Math.round(net * newLines[idx].rate / 100 * 100) / 100;
                                      newLines[idx].grossAmount = Math.round((net + newLines[idx].taxAmount) * 100) / 100;
                                      setVatLines(newLines);
                                      // Update Gesamtbeträge
                                      const totalNet = newLines.reduce((s, v) => s + v.netAmount, 0);
                                      const totalTax = newLines.reduce((s, v) => s + v.taxAmount, 0);
                                      const totalGross = newLines.reduce((s, v) => s + v.grossAmount, 0);
                                      setNewInv({ ...newInv, netAmount: totalNet, taxAmount: totalTax, amount: totalGross });
                                    }}
                                    onBlur={(e) => {
                                      // Formatiere bei Blur
                                      const newLines = [...vatLines];
                                      if (newLines[idx].netAmount > 0) {
                                        newLines[idx].inputValue = formatNumber(newLines[idx].netAmount);
                                        setVatLines(newLines);
                                      }
                                    }}
                                  />
                                </div>
                                <span className="text-xs text-slate-500 w-24 text-right">= € {formatNumber(line.grossAmount)}</span>
                                {vatLines.length > 1 && (
                                  <button
                                    onClick={() => {
                                      const newLines = vatLines.filter((_, i) => i !== idx);
                                      setVatLines(newLines);
                                      const totalNet = newLines.reduce((s, v) => s + v.netAmount, 0);
                                      const totalTax = newLines.reduce((s, v) => s + v.taxAmount, 0);
                                      const totalGross = newLines.reduce((s, v) => s + v.grossAmount, 0);
                                      setNewInv({ ...newInv, netAmount: totalNet, taxAmount: totalTax, amount: totalGross });
                                    }}
                                    className="p-1 text-red-400 hover:text-red-600"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                          
                          {/* Rest-Anzeige */}
                          <div className={`p-2 rounded-lg mb-2 ${isComplete ? 'bg-green-100 border border-green-300' : 'bg-yellow-100 border border-yellow-300'}`}>
                            <div className="flex justify-between items-center text-sm">
                              <span className={`font-medium ${isComplete ? 'text-green-700' : 'text-yellow-700'}`}>
                                {isComplete ? '✓ Vollständig zugewiesen' : `⚡ Noch zuzuweisen: € ${formatNumber(remainingNet)}`}
                              </span>
                              {!isComplete && remainingNet > 0 && (
                                <button
                                  onClick={() => {
                                    // Füge Rest als neue Zeile hinzu
                                    const newLine = {
                                      id: Date.now().toString(),
                                      rate: 20,
                                      netAmount: remainingNet,
                                      taxAmount: Math.round(remainingNet * 0.2 * 100) / 100,
                                      grossAmount: Math.round(remainingNet * 1.2 * 100) / 100,
                                      inputValue: formatNumber(remainingNet)
                                    };
                                    const newLines = [...vatLines, newLine];
                                    setVatLines(newLines);
                                    const totalNet = newLines.reduce((s, v) => s + v.netAmount, 0);
                                    const totalTax = newLines.reduce((s, v) => s + v.taxAmount, 0);
                                    const totalGross = newLines.reduce((s, v) => s + v.grossAmount, 0);
                                    setNewInv({ ...newInv, netAmount: totalNet, taxAmount: totalTax, amount: totalGross });
                                  }}
                                  className="text-xs bg-yellow-200 hover:bg-yellow-300 text-yellow-800 px-2 py-1 rounded font-bold"
                                >
                                  + Rest hinzufügen
                                </button>
                              )}
                            </div>
                          </div>
                          
                          <button
                            onClick={() => setVatLines([...vatLines, { id: Date.now().toString(), rate: 10, netAmount: 0, taxAmount: 0, grossAmount: 0, inputValue: '' }])}
                            className="w-full text-xs text-orange-600 font-bold flex items-center justify-center py-2 border-2 border-dashed border-orange-300 rounded-lg hover:bg-orange-100"
                          >
                            <Plus className="w-4 h-4 mr-1" /> MwSt-Zeile hinzufügen
                          </button>
                          
                          <div className="mt-3 pt-3 border-t border-orange-200 grid grid-cols-3 gap-2 text-xs">
                            <div><span className="text-slate-500">Netto:</span> <span className="font-bold">€ {formatNumber(vatLines.reduce((s, v) => s + v.netAmount, 0))}</span></div>
                            <div><span className="text-slate-500">USt:</span> <span className="font-bold">€ {formatNumber(vatLines.reduce((s, v) => s + v.taxAmount, 0))}</span></div>
                            <div><span className="text-slate-500">Brutto:</span> <span className="font-bold text-blue-700">€ {formatNumber(vatLines.reduce((s, v) => s + v.grossAmount, 0))}</span></div>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}

                {/* Skonto/Nachlass Bereich */}
                <div className="col-span-2">
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-bold text-slate-500 uppercase">
                      Skonto / Nachlass
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (newInv.discountType) {
                          // Deaktivieren
                          setNewInv({
                            ...newInv,
                            discountType: undefined,
                            discountValue: undefined,
                            discountAmount: undefined,
                            discountReason: undefined,
                          });
                        } else {
                          // Aktivieren mit Standardwerten
                          setNewInv({
                            ...newInv,
                            discountType: 'percent',
                            discountValue: 2,
                            discountReason: 'Skonto',
                          });
                        }
                      }}
                      className={`text-xs px-3 py-1.5 rounded-lg border font-bold flex items-center transition-colors ${
                        newInv.discountType
                          ? "bg-orange-100 text-orange-700 border-orange-300"
                          : "bg-white text-slate-600 border-slate-300"
                      }`}
                    >
                      {newInv.discountType ? "✓ Aktiv" : "+ Hinzufügen"}
                    </button>
                  </div>
                  
                  {newInv.discountType && (
                    <div className="bg-orange-50 p-3 rounded-lg border border-orange-200 space-y-3">
                      <div className="flex gap-3">
                        {/* Typ-Auswahl */}
                        <div className="flex rounded-lg border border-orange-300 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setNewInv({ ...newInv, discountType: 'percent' })}
                            className={`px-3 py-2 text-sm font-bold ${
                              newInv.discountType === 'percent'
                                ? 'bg-orange-500 text-white'
                                : 'bg-white text-orange-700 hover:bg-orange-100'
                            }`}
                          >
                            %
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewInv({ ...newInv, discountType: 'amount' })}
                            className={`px-3 py-2 text-sm font-bold ${
                              newInv.discountType === 'amount'
                                ? 'bg-orange-500 text-white'
                                : 'bg-white text-orange-700 hover:bg-orange-100'
                            }`}
                          >
                            €
                          </button>
                        </div>
                        
                        {/* Wert-Eingabe */}
                        <div className="flex-1 relative">
                          <input
                            type="number"
                            step="0.01"
                            className="w-full border border-orange-300 p-2 rounded-lg text-right font-bold pr-8"
                            value={newInv.discountValue ?? ''}
                            placeholder={newInv.discountType === 'percent' ? '2' : '50'}
                            onChange={(e) => {
                              const value = parseFloat(e.target.value) || 0;
                              const gross = newInv.amount || 0;
                              const discountAmt = newInv.discountType === 'percent'
                                ? gross * (value / 100)
                                : value;
                              setNewInv({
                                ...newInv,
                                discountValue: value,
                                discountAmount: Math.round(discountAmt * 100) / 100,
                              });
                            }}
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-orange-500 font-bold">
                            {newInv.discountType === 'percent' ? '%' : '€'}
                          </span>
                        </div>
                        
                        {/* Grund */}
                        <select
                          className="border border-orange-300 p-2 rounded-lg text-sm"
                          value={newInv.discountReason || 'Skonto'}
                          onChange={(e) => setNewInv({ ...newInv, discountReason: e.target.value })}
                        >
                          <option value="Skonto">Skonto</option>
                          <option value="Mängelabzug">Mängelabzug</option>
                          <option value="Kulanz">Kulanz</option>
                          <option value="Vereinbarung">Vereinbarung</option>
                          <option value="Sonstiges">Sonstiges</option>
                        </select>
                      </div>
                      
                      {/* Berechnung anzeigen */}
                      {(newInv.amount || 0) > 0 && (newInv.discountValue || 0) > 0 && (
                        <div className="bg-white p-2 rounded-lg border border-orange-200">
                          <div className="flex justify-between text-sm">
                            <span className="text-slate-600">Rechnungsbetrag:</span>
                            <span className="font-medium">€ {(newInv.amount || 0).toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-sm text-orange-600">
                            <span>- {newInv.discountReason} ({newInv.discountType === 'percent' ? `${newInv.discountValue}%` : `€ ${newInv.discountValue}`}):</span>
                            <span className="font-medium">- € {(newInv.discountAmount || 0).toFixed(2)}</span>
                          </div>
                          <hr className="my-1 border-orange-200" />
                          <div className="flex justify-between text-sm font-bold text-green-700">
                            <span>Zahlbetrag:</span>
                            <span>€ {((newInv.amount || 0) - (newInv.discountAmount || 0)).toFixed(2)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    Datum
                  </label>
                  <input
                    type="date"
                    className="w-full border border-slate-300 p-2.5 rounded-lg"
                    value={newInv.date || ""}
                    onChange={(e) =>
                      setNewInv({
                        ...newInv,
                        date: e.target.value,
                      })
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    Fälligkeit
                  </label>
                  <input
                    type="date"
                    className="w-full border border-slate-300 p-2.5 rounded-lg"
                    value={newInv.dueDate || ""}
                    onChange={(e) =>
                      setNewInv({
                        ...newInv,
                        dueDate: e.target.value,
                      })
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">
                    Kategorie
                  </label>
                  <select
                    className="w-full border border-slate-300 p-2.5 rounded-lg bg-white"
                    value={newInv.category}
                    onChange={(e) =>
                      setNewInv({
                        ...newInv,
                        category: e.target.value,
                      })
                    }
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* SPLIT */}
              <div className="mt-auto pt-6 border-t border-slate-100">
                <div className="flex justify-between items-center mb-3">
                  <label className="block text-xs font-bold text-slate-500 uppercase">
                    Kostenzuordnung
                  </label>
                  <button
                    onClick={() => setIsSplitMode(!isSplitMode)}
                    className={`text-xs px-3 py-1.5 rounded-lg border font-bold flex items-center transition-colors ${
                      isSplitMode
                        ? "bg-purple-100 text-purple-700 border-purple-300"
                        : "bg-white text-slate-600 border-slate-300"
                    }`}
                  >
                    <Split className="w-3 h-3 mr-1.5" />{" "}
                    {isSplitMode ? "Split aktiv" : "Split aktivieren"}
                  </button>
                </div>

                {!isSplitMode ? (
                  <>
                  <select
                    className="w-full border border-slate-300 p-2.5 rounded-lg bg-white text-sm"
                    value={selectedEntityId}
                    onChange={(e) =>
                      setSelectedEntityId(e.target.value)
                    }
                  >
                    <option value="">
                      -- Keine Zuordnung --
                    </option>
                    {allEntities.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.type === "project"
                          ? "🏗️"
                          : "🏢"}{" "}
                        {e.code} - {e.name}
                      </option>
                    ))}
                  </select>

                  {/* SUB-Angebot Dropdown (nur bei Projekt-Auswahl) */}
                  {selectedIsProject && (
                    <div className="mt-3 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                      <label className="block text-xs font-bold text-purple-700 mb-2">
                        🔧 SUB-Angebot zuordnen (Projekt erkannt)
                      </label>
                      {subcontractorOffers.length > 0 ? (
                        <select
                          className="w-full border border-purple-300 p-2.5 rounded-lg bg-white text-sm"
                          value={selectedSubOfferId}
                          onChange={(e) => setSelectedSubOfferId(e.target.value)}
                        >
                          <option value="">-- Kein SUB-Angebot --</option>
                          {subcontractorOffers.map((so) => (
                            <option key={so.id} value={so.id}>
                              {so.subcontractorName} - {so.description} (Netto: € {(so.netAmount || so.offerAmount)?.toLocaleString('de-DE')})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-xs text-purple-600 italic p-2 bg-white rounded-lg border border-dashed border-purple-300">
                          Keine SUB-Angebote für dieses Projekt vorhanden. 
                          Erstellen Sie SUB-Angebote unter Projekte → SUB-Angebote.
                        </p>
                      )}
                    </div>
                  )}
                </>
                ) : (
                  <div className="bg-purple-50 p-4 rounded-lg border border-purple-200 space-y-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-purple-700">Split-Buchungen</span>
                      <span className="text-xs text-purple-600">Gesamtbetrag: € {formatNumber(newInv.amount || 0)}</span>
                    </div>
                    
                    {allocations.map((alloc, idx) => {
                      const selectedEntity = allEntities.find(e => e.id === alloc.entityId);
                      const entityProjects = selectedEntity?.type === 'project' ? allSubcontractorOffers.filter(so => so.projectId === selectedEntity.id) : [];
                      const totalAmount = (newInv.amount || 0) - (newInv.discountAmount || 0);
                      
                      // Berechne "Rest" für diesen Index
                      const usedByOthers = allocations.reduce((sum, a, i) => {
                        if (i === idx) return sum;
                        if (a.amountMode === 'rest') return sum; // Rest ignorieren
                        if (a.amountMode === 'percent') return sum + (totalAmount * (a.percentValue || 0) / 100);
                        return sum + (a.amount || 0);
                      }, 0);
                      const restAmount = Math.max(0, totalAmount - usedByOthers);
                      
                      // Aktuellen Betrag basierend auf Modus berechnen
                      const currentAmount = alloc.amountMode === 'rest' 
                        ? restAmount 
                        : alloc.amountMode === 'percent' 
                          ? Math.round(totalAmount * (alloc.percentValue || 0) / 100 * 100) / 100
                          : alloc.amount || 0;
                      
                      return (
                        <div
                          key={alloc.id || idx}
                          className="bg-white p-3 rounded-lg border border-purple-100 shadow-sm"
                        >
                          <div className="flex items-center gap-2 mb-2">
                            <span className="text-xs font-bold text-slate-500 w-6">#{idx + 1}</span>
                            <select
                              className="flex-1 border border-slate-300 p-2 text-sm rounded-md font-medium"
                              value={alloc.entityId}
                              onChange={(e) => {
                                const newAlloc = [...allocations];
                                const entity = allEntities.find(ent => ent.id === e.target.value);
                                newAlloc[idx].entityId = e.target.value;
                                newAlloc[idx].type = entity?.type === 'project' ? 'project' : 'cost_center';
                                newAlloc[idx].subcontractorOfferId = undefined;
                                setAllocations(newAlloc);
                              }}
                            >
                              <option value="">-- Zuordnung wählen --</option>
                              <optgroup label="🏗️ Projekte">
                                {allEntities.filter(e => e.type === 'project').map((e) => (
                                  <option key={e.id} value={e.id}>
                                    {e.code} - {e.name}
                                  </option>
                                ))}
                              </optgroup>
                              <optgroup label="🏢 Kostenstellen">
                                {allEntities.filter(e => e.type === 'cost_center').map((e) => (
                                  <option key={e.id} value={e.id}>
                                    {e.code} - {e.name}
                                  </option>
                                ))}
                              </optgroup>
                            </select>
                            
                            {/* Modus-Auswahl */}
                            <select
                              className="w-20 border border-purple-300 p-2 text-xs rounded-md bg-purple-50"
                              value={alloc.amountMode || 'amount'}
                              onChange={(e) => {
                                const newAlloc = [...allocations];
                                const mode = e.target.value as 'amount' | 'percent' | 'rest';
                                newAlloc[idx].amountMode = mode;
                                if (mode === 'rest') {
                                  newAlloc[idx].amount = restAmount;
                                } else if (mode === 'percent') {
                                  newAlloc[idx].percentValue = newAlloc[idx].percentValue || 50;
                                  newAlloc[idx].amount = Math.round(totalAmount * (newAlloc[idx].percentValue || 50) / 100 * 100) / 100;
                                }
                                setAllocations(newAlloc);
                              }}
                            >
                              <option value="amount">€ Betrag</option>
                              <option value="percent">% Prozent</option>
                              <option value="rest">⟳ Rest</option>
                            </select>
                            
                            {/* Eingabefeld je nach Modus */}
                            {alloc.amountMode === 'percent' ? (
                              <div className="relative">
                                <input
                                  type="number"
                                  step="0.1"
                                  className="w-20 border border-purple-300 p-2 pr-6 text-sm rounded-md text-right font-bold bg-purple-50"
                                  placeholder="50"
                                  value={alloc.percentValue || ''}
                                  onChange={(e) => {
                                    const newAlloc = [...allocations];
                                    const pct = parseFloat(e.target.value) || 0;
                                    newAlloc[idx].percentValue = pct;
                                    newAlloc[idx].amount = Math.round(totalAmount * pct / 100 * 100) / 100;
                                    setAllocations(newAlloc);
                                  }}
                                />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-purple-500 text-sm">%</span>
                              </div>
                            ) : alloc.amountMode === 'rest' ? (
                              <div className="w-28 border border-green-300 p-2 text-sm rounded-md text-right font-bold bg-green-50 text-green-700">
                                € {formatNumber(restAmount)}
                              </div>
                            ) : (
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 text-sm">€</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  className="w-28 border border-slate-300 p-2 pl-6 text-sm rounded-md text-right font-bold"
                                  placeholder="0,00"
                                  value={formatNumber(alloc.amount)}
                                  onChange={(e) => {
                                    const newAlloc = [...allocations];
                                    const raw = e.target.value.replace(/[^\d,.-]/g, '');
                                    newAlloc[idx].amount = parseFormattedNumber(raw);
                                    setAllocations(newAlloc);
                                  }}
                                />
                              </div>
                            )}
                            
                            {/* Berechneter Betrag bei Prozent */}
                            {alloc.amountMode === 'percent' && (
                              <span className="text-xs text-purple-600 w-24">= € {formatNumber(currentAmount)}</span>
                            )}
                            
                            <button
                              onClick={() => {
                                const newAlloc = allocations.filter((_, i) => i !== idx);
                                setAllocations(newAlloc);
                              }}
                              className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                              title="Zeile entfernen"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          
                          {/* Kostenart für diesen Split */}
                          <div className="mt-2 pl-8">
                            <select
                              className="w-full border border-slate-200 p-2 text-xs rounded-md bg-slate-50"
                              value={alloc.category || ""}
                              onChange={(e) => {
                                const newAlloc = [...allocations];
                                newAlloc[idx].category = e.target.value || undefined;
                                setAllocations(newAlloc);
                              }}
                            >
                              <option value="">-- Kostenart wählen --</option>
                              {categories.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>
                          
                          {/* SUB-Angebot nur bei Projekten */}
                          {selectedEntity?.type === 'project' && entityProjects.length > 0 && (
                            <div className="mt-2 pl-8">
                              <select
                                className="w-full border border-purple-200 p-2 text-xs rounded-md bg-purple-50"
                                value={alloc.subcontractorOfferId || ""}
                                onChange={(e) => {
                                  const newAlloc = [...allocations];
                                  newAlloc[idx].subcontractorOfferId = e.target.value || undefined;
                                  setAllocations(newAlloc);
                                }}
                              >
                                <option value="">-- Kein SUB-Angebot --</option>
                                {entityProjects.map((so) => (
                                  <option key={so.id} value={so.id}>
                                    🔧 {so.subcontractorName} - € {(so.netAmount || so.offerAmount)?.toLocaleString('de-DE')}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <button
                      onClick={() =>
                        setAllocations([
                          ...allocations,
                          {
                            id: Date.now().toString(),
                            amount: 0,
                            type: "cost_center",
                            entityId: "",
                            category: categories[0] || "Sonstiges",
                          },
                        ])
                      }
                      className="w-full text-xs text-purple-600 font-bold flex items-center justify-center py-2 border-2 border-dashed border-purple-300 rounded-lg hover:bg-purple-100 transition-colors"
                    >
                      <Plus className="w-4 h-4 mr-1" /> Weitere Zuordnung hinzufügen
                    </button>
                    
                    {/* GEGENPROBE - Summenvalidierung */}
                    {(() => {
                      const originalAmount = newInv.amount || 0;
                      const discountAmount = newInv.discountAmount || 0;
                      const totalAmount = originalAmount - discountAmount;
                      
                      // Berechne Split-Summe unter Berücksichtigung der Modi
                      const splitSum = allocations.reduce((sum, a, idx) => {
                        if (a.amountMode === 'rest') {
                          // Rest = totalAmount - alle anderen
                          const usedByOthers = allocations.reduce((s, other, i) => {
                            if (i === idx) return s;
                            if (other.amountMode === 'rest') return s;
                            if (other.amountMode === 'percent') return s + (totalAmount * (other.percentValue || 0) / 100);
                            return s + (other.amount || 0);
                          }, 0);
                          return sum + Math.max(0, totalAmount - usedByOthers);
                        }
                        if (a.amountMode === 'percent') {
                          return sum + (totalAmount * (a.percentValue || 0) / 100);
                        }
                        return sum + (a.amount || 0);
                      }, 0);
                      
                      const difference = totalAmount - splitSum;
                      const isValid = Math.abs(difference) < 0.01;
                      
                      return (
                        <div className={`mt-3 p-3 rounded-lg border-2 ${isValid ? 'bg-green-50 border-green-300' : 'bg-red-50 border-red-300'}`}>
                          <div className="flex justify-between items-center text-sm">
                            <span className="font-medium text-slate-600">Summe Split-Beträge:</span>
                            <span className={`font-bold ${isValid ? 'text-green-700' : 'text-red-700'}`}>
                              € {formatNumber(splitSum)}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-sm mt-1">
                            <span className="font-medium text-slate-600">
                              {discountAmount > 0 ? 'Betrag nach Skonto:' : 'Rechnungsbetrag:'}
                            </span>
                            <span className="font-bold text-slate-700">
                              € {formatNumber(totalAmount)}
                              {discountAmount > 0 && (
                                <span className="text-xs text-slate-400 ml-1">
                                  (- € {formatNumber(discountAmount)})
                                </span>
                              )}
                            </span>
                          </div>
                          <hr className="my-2 border-slate-300" />
                          <div className="flex justify-between items-center">
                            <span className={`text-sm font-bold ${isValid ? 'text-green-700' : 'text-red-700'}`}>
                              {isValid ? '✓ Gegenprobe OK' : '✗ Differenz:'}
                            </span>
                            {!isValid && (
                              <span className="text-sm font-bold text-red-700">
                                € {difference.toFixed(2)} {difference > 0 ? '(fehlt noch)' : '(zu viel)'}
                              </span>
                            )}
                          </div>
                          {!isValid && (
                            <button
                              onClick={() => {
                                // Rest automatisch auf die letzte Zeile verteilen
                                if (allocations.length > 0) {
                                  const newAlloc = [...allocations];
                                  newAlloc[newAlloc.length - 1].amount += difference;
                                  setAllocations(newAlloc);
                                }
                              }}
                              className="mt-2 w-full text-xs bg-red-100 hover:bg-red-200 text-red-700 font-bold py-1.5 rounded-md transition-colors"
                            >
                              Differenz automatisch ausgleichen
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div className="mt-8 flex justify-end space-x-3">
                <button
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-5 py-2.5 text-slate-500 hover:bg-slate-100 rounded-lg font-bold text-sm"
                >
                  Abbrechen
                </button>
                <button
                  onClick={handleSaveNew}
                  className="bg-slate-900 text-white px-8 py-2.5 rounded-lg font-bold shadow-lg hover:bg-slate-800 transition-transform active:scale-95 flex items-center"
                >
                  <Save className="w-4 h-4 mr-2" /> Speichern
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL / APPROVAL VIEW MODAL */}
      {isViewModalOpen && selectedInvoice && (
        <div className="fixed inset-0 z-[50] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-0 md:p-4">
          <div
            className="bg-white rounded-none md:rounded-xl shadow-2xl w-full md:max-w-[95vw] h-full md:h-[90vh] flex flex-col md:flex-row overflow-hidden relative modal-fullscreen"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-2 md:top-4 right-2 md:right-4 z-50 flex space-x-2">
                {/* Download stamped original PDF */}
                {selectedInvoice.fileUrl && (
                    <button
                        onClick={handleDownloadStamped}
                        className="bg-white p-2 rounded-full shadow hover:bg-green-50 text-green-700 flex items-center space-x-1 pr-3 border border-green-200"
                        title="Original-Rechnung mit Stempel herunterladen"
                    >
                        <Printer className="w-5 h-5" />
                        <span className="text-xs font-bold hidden md:inline">Mit Stempel</span>
                    </button>
                )}
                {/* Download cover page only */}
                <button
                    onClick={() => generateInvoicePDF(selectedInvoice, effectiveSettings)}
                    className="bg-white p-2 rounded-full shadow hover:bg-slate-100 text-slate-600 flex items-center space-x-1 pr-3 border border-slate-200"
                    title="Deckblatt mit Rechnungsdaten herunterladen"
                >
                    <FileText className="w-5 h-5" />
                    <span className="text-xs font-bold">Deckblatt</span>
                </button>
                <button
                  onClick={() => setIsViewModalOpen(false)}
                  className="bg-white p-2 rounded-full shadow hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
            </div>

            {/* LEFT: DOC */}
            <div className="w-full md:w-1/2 h-[35vh] md:h-full bg-slate-800 flex items-center justify-center border-b md:border-b-0 md:border-r border-slate-700 relative overflow-hidden">
              {renderStamp(selectedInvoice)}

              {selectedInvoice.fileUrl ? (
                selectedInvoice.fileUrl.endsWith(".pdf") ? (
                  <iframe
                    src={getUploadUrl(selectedInvoice.fileUrl)}
                    className="w-full h-full border-none"
                    title="Rechnung"
                  />
                ) : (
                  <img
                    src={getUploadUrl(selectedInvoice.fileUrl)}
                    className="max-w-full max-h-full object-contain"
                  />
                )
              ) : (
                <div className="text-white/30 flex flex-col items-center">
                  <FileText className="w-16 h-16 mb-2" />
                  <p>Kein Belegbild</p>
                </div>
              )}
            </div>

            {/* RIGHT: DATA */}
            <div className="w-full md:w-1/2 flex flex-col h-auto md:h-full flex-1">
              <div className="p-4 md:p-8 overflow-y-auto flex-1 bg-slate-50">
                <div className="mb-4 md:mb-6">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    Lieferant
                  </span>
                  <h2 className="text-xl md:text-3xl font-bold text-slate-900">
                    {selectedInvoice.supplier}
                  </h2>
                  <p className="text-slate-500 font-mono mt-1 flex items-center text-sm">
                    <span className="bg-slate-200 px-2 py-0.5 rounded text-xs mr-2">
                      REF
                    </span>{" "}
                    {selectedInvoice.number}
                  </p>
                </div>

                <div className="bg-white p-4 md:p-6 rounded-xl shadow-sm border border-slate-200 mb-4 md:mb-6">
                  <div className="grid grid-cols-2 gap-4 md:gap-6 text-sm">
                    <div>
                      <span className="block text-slate-400 text-xs uppercase font-bold mb-1">
                        Betrag
                      </span>
                      <span className="font-bold text-2xl text-slate-900">
                        € {selectedInvoice.amount.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400 text-xs uppercase font-bold mb-1">
                        Status
                      </span>
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                          selectedInvoice.status ===
                          InvoiceStatus.PAID
                            ? "bg-green-100 text-green-800"
                            : "bg-yellow-100 text-yellow-800"
                        }`}
                      >
                        {selectedInvoice.status}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400 text-xs uppercase font-bold mb-1">
                        Rechnungsdatum
                      </span>
                      <span className="font-medium">
                        {selectedInvoice.date}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400 text-xs uppercase font-bold mb-1">
                        Fällig am
                      </span>
                      <span className="font-medium text-orange-600">
                        {selectedInvoice.dueDate}
                      </span>
                    </div>
                  </div>
                  {renderProgressBar(selectedInvoice)}
                </div>

                <h3 className="font-bold text-slate-900 mb-3 text-sm uppercase tracking-wider border-b pb-2">
                  Verlauf &amp; Protokoll
                </h3>
                <div className="space-y-3">
                  {selectedInvoice.comments?.map((c) => (
                    <div
                      key={c.id}
                      className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm flex items-start"
                    >
                      <div className="bg-slate-100 p-2 rounded-full mr-3">
                        <MessageSquare className="w-4 h-4 text-slate-600" />
                      </div>
                      <div>
                        <span className="font-bold text-slate-900 text-sm block">
                          {c.author}{" "}
                          <span className="font-normal text-xs text-slate-400 ml-1">
                            {c.date}
                          </span>
                        </span>
                        <span className="text-xs text-slate-700">
                          {c.text}
                        </span>
                      </div>
                    </div>
                  ))}

                  {/* New Comment */}
                  <div className="mt-2 flex space-x-2">
                    <input
                      type="text"
                      className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                      placeholder="Kommentar hinzufügen..."
                      value={newCommentText}
                      onChange={(e) =>
                        setNewCommentText(e.target.value)
                      }
                    />
                    <button
                      onClick={handleAddCommentWrapper}
                      className="bg-slate-800 text-white px-3 rounded-lg hover:bg-slate-700"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {selectedInvoice.approvalData && (
                    <div className="bg-white p-3 rounded-lg border border-green-100 shadow-sm flex items-start">
                      <div className="bg-green-100 p-2 rounded-full mr-3">
                        <Check className="w-4 h-4 text-green-600" />
                      </div>
                      <div>
                        <span className="font-bold text-green-900 text-sm block">
                          Freigegeben
                        </span>
                        <span className="text-xs text-green-700">
                          von {selectedInvoice.approvalData.approvedBy} am{" "}
                          {new Date(
                            selectedInvoice.approvalData.approvedAt
                          ).toLocaleDateString()}
                        </span>
                        {selectedInvoice.approvalData.originalAmount &&
                          selectedInvoice.approvalData
                            .originalAmount !==
                            selectedInvoice.amount && (
                            <div className="text-[10px] text-slate-500 mt-1">
                              Ursprungsbetrag: €{" "}
                              {selectedInvoice.approvalData.originalAmount.toFixed(
                                2
                              )}{" "}
                              (Gekürzt auf €{" "}
                              {selectedInvoice.amount.toFixed(2)})
                            </div>
                          )}
                      </div>
                    </div>
                  )}

                  {/* Bank-Transaktions-Zuweisungen */}
                  {getLinkedTransactions(selectedInvoice.id).map((linked, idx) => (
                    <div
                      key={`bank-${idx}`}
                      className="bg-white p-3 rounded-lg border border-green-200 shadow-sm flex items-start"
                    >
                      <div className="bg-green-100 p-2 rounded-full mr-3">
                        <CreditCard className="w-4 h-4 text-green-600" />
                      </div>
                      <div className="flex-1">
                        <span className="font-bold text-green-900 text-sm block">
                          Bankzahlung: € {linked.amount.toFixed(2)}
                        </span>
                        <span className="text-xs text-green-700 block">
                          {linked.transaction.counterparty}
                        </span>
                        <span className="text-xs text-slate-500">
                          {new Date(linked.date).toLocaleDateString('de-DE')} • {linked.transaction.description?.slice(0, 40)}...
                        </span>
                      </div>
                       <div className="flex items-center gap-1">
                         <div className="bg-green-50 px-2 py-1 rounded text-xs text-green-700 font-medium">
                           Zugewiesen
                         </div>
                         <button
                           onClick={(e) => { e.stopPropagation(); handleUnassign(linked.transaction.id, selectedInvoice.id); }}
                           className="p-1 rounded-full hover:bg-red-100 text-slate-400 hover:text-red-600 transition-colors"
                           title="Zuweisung aufheben"
                         >
                           <X className="w-4 h-4" />
                         </button>
                       </div>
                    </div>
                  ))}

                  {selectedInvoice.paymentHistory?.map((rec) => (
                    <div
                      key={rec.id}
                      className="bg-white p-3 rounded-lg border border-blue-100 shadow-sm flex items-start"
                    >
                      <div className="bg-blue-100 p-2 rounded-full mr-3">
                        <Euro className="w-4 h-4 text-blue-600" />
                      </div>
                      <div>
                        <span className="font-bold text-blue-900 text-sm block">
                          {rec.type === "full"
                            ? "Vollzahlung"
                            : "Teilzahlung"}
                          : € {rec.amount.toFixed(2)}
                        </span>
                        <span className="text-xs text-blue-700">
                          verbucht durch {rec.recordedBy} am{" "}
                          {new Date(rec.date).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}

                  <div className="bg-slate-100 p-3 rounded-lg border border-slate-200 flex items-start opacity-70">
                    <div className="bg-slate-200 p-2 rounded-full mr-3">
                      <Plus className="w-4 h-4 text-slate-500" />
                    </div>
                    <div>
                      <span className="font-bold text-slate-700 text-sm block">
                        Erstellt
                      </span>
                      <span className="text-xs text-slate-500">
                        von {getCreatedByName(selectedInvoice.createdBy)}{isCreatedByApi(selectedInvoice.createdBy) ? " 🤖" : ""}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* APPROVAL FOOTER */}
              {isApprovingMode && (
                <div className="p-6 bg-slate-100 border-t border-slate-200 flex justify-between items-center">
                  <div>
                    <p className="font-bold text-slate-800 text-sm">
                      Rechnung prüfen
                    </p>
                    <p className="text-xs text-slate-500">
                      Bitte prüfen Sie den Beleg links bevor Sie
                      freigeben.
                    </p>
                  </div>
                  <div className="flex space-x-3">
                    <button
                      onClick={() => setIsViewModalOpen(false)}
                      className="px-4 py-2 text-slate-600 bg-white border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50"
                    >
                      Abbrechen
                    </button>
                    <button
                      onClick={executeApproval}
                      disabled={approving}
                      className={`px-6 py-2 text-white rounded-lg text-sm font-bold shadow-lg flex items-center transform active:scale-95 transition-all ${approving ? 'bg-green-400 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700'}`}
                    >
                      {approving ? (
                        <><svg className="w-4 h-4 mr-2 animate-spin" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" /></svg>Wird freigegeben...</>
                      ) : (
                        <><Stamp className="w-4 h-4 mr-2" /> Stempel
                      aufdrücken &amp; Freigeben</>
                      )}
                    </button>
                  </div>
                </div>
              )}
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
                <Upload className="w-5 h-5 mr-2 text-purple-600" />
                Stapelimport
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
                  Lade mehrere Rechnungen (PDF/Bilder) hoch. Die KI analysiert jede automatisch und erstellt Entwürfe.
                </p>

                {/* Datei-Upload Zone mit Drag & Drop */}
                <div 
                  onClick={() => bulkInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.add('border-purple-500', 'bg-purple-50'); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove('border-purple-500', 'bg-purple-50'); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.classList.remove('border-purple-500', 'bg-purple-50');
                    const files = Array.from(e.dataTransfer.files).filter(f => 
                      f.type === 'application/pdf' || f.type.startsWith('image/')
                    );
                    if (files.length > 0) {
                      setBulkFiles(prev => [...prev, ...files]);
                    }
                  }}
                  className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center cursor-pointer hover:border-purple-400 hover:bg-purple-50 transition-all mb-4"
                >
                  <Upload className="w-10 h-10 text-purple-400 mx-auto mb-2" />
                  <span className="text-purple-600 font-medium block">Dateien auswählen oder hierher ziehen</span>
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
                    className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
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
                            stroke="#9333ea" strokeWidth="6" fill="none"
                            strokeDasharray={`${((bulkProgress?.current || 0) / (bulkProgress?.total || 1)) * 220} 220`}
                            strokeLinecap="round"
                          />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center font-bold text-purple-600 text-lg">
                          {bulkProgress?.current}/{bulkProgress?.total}
                        </span>
                      </div>
                      <p className="font-medium text-slate-800">KI analysiert...</p>
                      <p className="text-sm text-slate-500 mt-1 truncate px-4">
                        {bulkProgress?.currentFile}
                      </p>
                      <div className="mt-4 bg-slate-100 rounded-full h-2 w-full overflow-hidden">
                        <div 
                          className="bg-purple-500 h-full transition-all duration-300"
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

      {/* Modal: Lieferant als neuen Kontakt anlegen */}
      {showCreateContactModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-slate-200">
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-brand-600" />
                  Neuen Kontakt anlegen
                </h3>
                <button
                  onClick={() => setShowCreateContactModal(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-slate-500 mt-1">
                Daten aus der Rechnung wurden automatisch extrahiert
              </p>
            </div>
            
            <div className="p-6 space-y-4">
              {/* Firmenname */}
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Firmenname</label>
                <input
                  type="text"
                  className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                  value={extractedSupplierData?.name || newInv.supplier || ''}
                  onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, name: e.target.value} : {
                    name: e.target.value, address: '', street: '', zip: '', city: '', country: 'Österreich', uid: '', email: '', phone: '', iban: '', bic: ''
                  })}
                />
              </div>

              {/* Adresse */}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Straße & Hausnummer</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                    value={extractedSupplierData?.street || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, street: e.target.value} : null)}
                    placeholder="z.B. Musterstraße 123"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">PLZ</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                    value={extractedSupplierData?.zip || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, zip: e.target.value} : null)}
                    placeholder="1010"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Ort</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                    value={extractedSupplierData?.city || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, city: e.target.value} : null)}
                    placeholder="Wien"
                  />
                </div>
              </div>

              {/* Land & UID */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Land</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                    value={extractedSupplierData?.country || 'Österreich'}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, country: e.target.value} : null)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">UID-Nummer</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none font-mono"
                    value={extractedSupplierData?.uid || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, uid: e.target.value} : null)}
                    placeholder="ATU12345678"
                  />
                </div>
              </div>

              {/* Kontaktdaten */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">E-Mail</label>
                  <input
                    type="email"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                    value={extractedSupplierData?.email || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, email: e.target.value} : null)}
                    placeholder="office@firma.at"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Telefon</label>
                  <input
                    type="tel"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
                    value={extractedSupplierData?.phone || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, phone: e.target.value} : null)}
                    placeholder="+43 1 234 5678"
                  />
                </div>
              </div>

              {/* Bankdaten */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">IBAN</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none font-mono text-sm"
                    value={extractedSupplierData?.iban || newInv.iban || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, iban: e.target.value} : null)}
                    placeholder="AT12 1234 5678 9012 3456"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">BIC</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 p-2.5 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none font-mono"
                    value={extractedSupplierData?.bic || newInv.bic || ''}
                    onChange={(e) => setExtractedSupplierData(prev => prev ? {...prev, bic: e.target.value} : null)}
                    placeholder="BKAUATWW"
                  />
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-200 flex justify-end gap-3">
              <button
                onClick={() => setShowCreateContactModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Abbrechen
              </button>
              <button
                onClick={() => {
                  if (onAddContact && extractedSupplierData?.name) {
                    const newContact: Contact = {
                      id: `contact-${Date.now()}`,
                      type: 'supplier',
                      companyName: extractedSupplierData.name,
                      name: extractedSupplierData.name,
                      address: extractedSupplierData.street,
                      zip: extractedSupplierData.zip,
                      city: extractedSupplierData.city,
                      country: extractedSupplierData.country || 'Österreich',
                      uid: extractedSupplierData.uid,
                      email: extractedSupplierData.email,
                      phone: extractedSupplierData.phone,
                      iban: extractedSupplierData.iban,
                      bic: extractedSupplierData.bic,
                      createdAt: new Date().toISOString()
                    };
                    onAddContact(newContact);
                    setShowCreateContactModal(false);
                    setExtractedSupplierData(null);
                  }
                }}
                className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 flex items-center gap-2"
              >
                <Check className="w-4 h-4" />
                Kontakt anlegen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Invoices;
