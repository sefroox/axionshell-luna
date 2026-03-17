
import React, { useState, useEffect } from 'react';
import { Project, Invoice, Task, Status, ConstructionDiaryEntry, CompanySettings, SubcontractorOffer, SubcontractorOfferStatus, Contact, Offer } from '../types';
import { MapPin, DollarSign, FileText, Users, Briefcase, ArrowRight, Plus, CheckSquare, Calendar, Download, HardHat, X, Edit, AlertCircle, Save, Printer, Camera, Sun, CloudRain, Wind, Tag, Archive, FolderOpen, RotateCcw, AlertTriangle, Upload, Trash2, Eye, Link, ExternalLink, Building2, Receipt, ArrowDownLeft, ArrowUpRight, CheckCircle, Clock, Loader2 } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { generateProjectFilePDF } from '../services/pdfService';
import { INITIAL_COMPANY_SETTINGS } from '../constants';
import { getApiUrl, authFetch, getUploadUrl } from '../services/apiService';

interface ProjectsProps {
    invoices: Invoice[];
    projects: Project[];
    onAddProject: (project: Project) => void;
    onUpdateProject?: (project: Project) => void;
    onDeleteProject?: (projectId: string) => void;
    tasks: Task[];
    onAddTask: (task: Task) => void;
    onToggleTask: (taskId: string) => void;
    companySettings?: CompanySettings;
    categories?: string[];
    contacts?: Contact[];
    offers?: Offer[];
    prefix?: string;
}

interface ProjectDetailProps {
  project: Project;
  projectInvoices: Invoice[];
  projectTasks: Task[];
  onBack: () => void;
  onAddTask: (task: Task) => void;
  onToggleTask: (taskId: string) => void;
  onUpdateProject?: (project: Project) => void;
  companySettings?: CompanySettings;
  categories?: string[];
  contacts?: Contact[];
  allInvoices?: Invoice[];
  projectOffers?: Offer[];
  prefix?: string;
}

const ProjectDetail: React.FC<ProjectDetailProps> = ({ project, projectInvoices, projectTasks, onBack, onAddTask, onToggleTask, onUpdateProject, companySettings, categories = [], contacts = [], allInvoices = [], projectOffers = [], prefix = 'nexgen_' }) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'invoices' | 'budget' | 'files' | 'tasks' | 'diary' | 'subcontractors' | 'offers'>('overview');
  
  // Helper für API URLs mit Prefix
  const appendPrefix = (url: string) => {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
  };
  
  // Local contacts state
  const [localContacts, setLocalContacts] = useState<Contact[]>(contacts);
  
  // Budget Data from Backend (optional, for paid/open details)
  const [budgetData, setBudgetData] = useState<{
    totalInvoiced: number;
    totalPaid: number;
    totalOpen: number;
    remaining: number;
    usagePercent: number;
    isOverBudget: boolean;
    isNearLimit: boolean;
    invoiceCount: number;
  } | null>(null);
  
  // LIVE Budget-Berechnung aus Rechnungen (nicht aus project.budgetUsed!)
  const incomingInvoices = projectInvoices.filter(inv => inv.type === 'incoming');
  const calculatedBudgetUsed = incomingInvoices.reduce((sum, inv) => sum + (inv.amount || 0), 0);
  const budgetTotal = project.budgetTotal || 0;
  const calculatedRemaining = budgetTotal - calculatedBudgetUsed;
  const calculatedUsagePercent = budgetTotal > 0 ? Math.round((calculatedBudgetUsed / budgetTotal) * 100) : 0;
  
  // Verwende berechnete Werte, Backend-Daten nur für Details (bezahlt/offen)
  const usagePercent = calculatedUsagePercent;
  const isOverBudget = calculatedBudgetUsed > budgetTotal;
  const isNearLimit = calculatedUsagePercent >= 90 && !isOverBudget;
  
  // Tasks
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  // Budget Editing
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [newBudgetTotal, setNewBudgetTotal] = useState(project.budgetTotal);

  // Diary
  const [isDiaryModalOpen, setIsDiaryModalOpen] = useState(false);
  const [newDiaryEntry, setNewDiaryEntry] = useState<Partial<ConstructionDiaryEntry>>({
      date: new Date().toISOString().split('T')[0],
      weather: '',
      temperature: '',
      staffCount: 0,
      content: '',
      images: [],
      weatherData: undefined
  });
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [editingDiaryId, setEditingDiaryId] = useState<string | null>(null);
  const [diaryPdfLoading, setDiaryPdfLoading] = useState(false);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  
  // Wetter automatisch laden wenn Datum geändert wird
  const fetchWeather = async (date: string) => {
    // Versuche Stadt/PLZ aus verschiedenen Quellen zu ermitteln
    let city = project.city || '';
    let zipCode = project.zipCode || '';
    
    // Fallback: aus address-Feld parsen (z.B. "Langobardenstraße1, 1220, Wien")
    if (!city && !zipCode && project.address) {
      const parts = project.address.split(',').map(p => p.trim());
      for (const part of parts) {
        if (/^\d{4,5}$/.test(part)) zipCode = part;
        else if (/^\d{4,5}\s/.test(part)) { zipCode = part.split(/\s/)[0]; city = part.replace(/^\d{4,5}\s*/, ''); }
        else if (part.length > 1 && !/\d/.test(part.charAt(0))) city = city || part;
      }
    }
    
    // Fallback: aus street/zipCode/city Kombination
    if (!city && !zipCode && project.street) {
      city = project.city || 'Wien'; // Default
    }
    
    if (!city && !zipCode) {
      console.warn('⚠️ Wetter: Keine Stadt/PLZ für Projekt gefunden');
      return;
    }
    
    setWeatherLoading(true);
    try {
      const params = new URLSearchParams({ date });
      if (zipCode) params.set('zipCode', zipCode);
      if (city) params.set('city', city);
      
      const url = appendPrefix(`${getApiUrl()}/weather?${params.toString()}`);
      console.log('🌤️ Wetter laden:', url);
      
      const res = await authFetch(url);
      if (res.ok) {
        const data = await res.json();
        console.log('🌤️ Wetter-Antwort:', data);
        const wd = data.weather;
        if (wd) {
          setNewDiaryEntry(prev => ({
            ...prev,
            weatherData: wd,
            weather: `${wd.morning?.icon || ''} ${wd.morning?.temp ?? ''}° / ${wd.noon?.icon || ''} ${wd.noon?.temp ?? ''}° / ${wd.evening?.icon || ''} ${wd.evening?.temp ?? ''}°`,
            temperature: `${wd.morning?.temp ?? ''}° / ${wd.noon?.temp ?? ''}° / ${wd.evening?.temp ?? ''}°`
          }));
        }
      } else {
        console.warn('⚠️ Wetter-API Fehler:', res.status, await res.text());
      }
    } catch (err) {
      console.error('❌ Wetter-Fehler:', err);
    } finally {
      setWeatherLoading(false);
    }
  };
  
  // Projektakte Dialog
  const [isAkteDialogOpen, setIsAkteDialogOpen] = useState(false);
  const [akteLoading, setAkteLoading] = useState(false);
  const [akteSections, setAkteSections] = useState({
    cover: true, budget: true, incoming: true, outgoing: true,
    offers: true, subOffers: true, diary: true, tasks: true
  });
  
  // Archive Modal State in Detail View
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);

  // Subcontractor Offers State
  const [subOffers, setSubOffers] = useState<SubcontractorOffer[]>([]);
  const [subOffersSummary, setSubOffersSummary] = useState<any>(null);
  const [isSubOfferModalOpen, setIsSubOfferModalOpen] = useState(false);
  const [editingSubOffer, setEditingSubOffer] = useState<SubcontractorOffer | null>(null);
  const [newSubOffer, setNewSubOffer] = useState<Partial<SubcontractorOffer>>({
    projectId: project.id,
    status: SubcontractorOfferStatus.OFFER,
    offerDate: new Date().toISOString().split('T')[0],
    category: categories[0] || 'Sonstiges'
  });
  const [subOfferFile, setSubOfferFile] = useState<File | null>(null);
  const [selectedSubOffer, setSelectedSubOffer] = useState<SubcontractorOffer | null>(null);
  
  // Drag & Drop States
  const [isDraggingDoc, setIsDraggingDoc] = useState(false);
  const [isDraggingSubOffer, setIsDraggingSubOffer] = useState(false);
  const [pendingDocFile, setPendingDocFile] = useState<File | null>(null);
  const [showDocCategoryModal, setShowDocCategoryModal] = useState(false);
  const [selectedDocCategory, setSelectedDocCategory] = useState('sonstiges');
  const [customFolders, setCustomFolders] = useState<{key: string, label: string, color: string}[]>([]);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [currentFolder, setCurrentFolder] = useState<string | null>(null);
  const [newSubfolderName, setNewSubfolderName] = useState('');
  
  // Kostenarten Drill-Down State
  const [selectedCostCategory, setSelectedCostCategory] = useState<string | null>(null);

  // Load Budget Data from Backend
  const loadBudgetData = async () => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/projects/${project.id}/budget`));
      if (response.ok) {
        const data = await response.json();
        setBudgetData(data);
        console.log('💰 Budget geladen:', data);
        
        // Auto-check for budget warning
        if (data.isNearLimit || data.isOverBudget) {
          checkBudgetWarning();
        }
      }
    } catch (e) {
      console.error('Error loading budget:', e);
    }
  };

  // Check and send budget warning email if needed
  const checkBudgetWarning = async () => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/projects/${project.id}/check-budget`), {
        method: 'POST'
      });
      if (response.ok) {
        const result = await response.json();
        if (result.emailSent) {
          console.log('📧 Budget-Warnung gesendet!');
        }
      }
    } catch (e) {
      console.error('Error checking budget:', e);
    }
  };

  // Load budget data on mount and when tab changes to budget
  useEffect(() => {
    if (activeTab === 'budget' || activeTab === 'overview') {
      loadBudgetData();
    }
  }, [activeTab, project.id]);

  // Sync contacts from props
  useEffect(() => {
    if (contacts.length > 0) {
      setLocalContacts(contacts);
    }
  }, [contacts]);

  // Load contacts fresh when SUB modal opens
  useEffect(() => {
    if (isSubOfferModalOpen) {
      const loadContacts = async () => {
        try {
          const response = await authFetch(appendPrefix(`${getApiUrl()}/contacts`));
          if (response.ok) {
            const data = await response.json();
            console.log('📋 Kontakte für SUB-Modal geladen:', data.length);
            setLocalContacts(Array.isArray(data) ? data : []);
          }
        } catch (e) {
          console.error('Kontakte laden fehlgeschlagen:', e);
        }
      };
      loadContacts();
    }
  }, [isSubOfferModalOpen]);

  // Load SUB offers
  const loadSubOffers = async () => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers/project/${project.id}`));
      if (response.ok) {
        const data = await response.json();
        setSubOffers(data);
      }
    } catch (e) {
      console.error('Error loading sub offers:', e);
    }
  };

  // Load SUB offers summary
  const loadSubOffersSummary = async () => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers/project/${project.id}/summary`));
      if (response.ok) {
        const data = await response.json();
        setSubOffersSummary(data);
      }
    } catch (e) {
      console.error('Error loading sub offers summary:', e);
    }
  };

  // Load on mount and tab change
  useEffect(() => {
    if (activeTab === 'subcontractors' || activeTab === 'budget') {
      loadSubOffers();
      loadSubOffersSummary();
    }
  }, [activeTab, project.id]);

  // Custom Folders laden
  useEffect(() => {
    if (project.customFolders) {
      setCustomFolders(project.customFolders);
    }
  }, [project.id]);

  const defaultFolders = [
    { key: 'plaene', label: 'Pläne', icon: FileText, color: 'cyan' },
    { key: 'baugenehmigungen', label: 'Baugenehmigungen', icon: FileText, color: 'purple' },
    { key: 'kauf', label: 'Kauf', icon: ArrowDownLeft, color: 'emerald' },
    { key: 'verkauf', label: 'Verkauf', icon: ArrowUpRight, color: 'pink' },
    { key: 'sonstiges', label: 'Sonstiges', icon: FolderOpen, color: 'slate' }
  ];
  
  const allFolders = [
    ...defaultFolders,
    ...customFolders.map(f => ({ ...f, icon: FolderOpen }))
  ];

  const handleCreateFolder = async (name: string, parentFolder?: string) => {
    if (!name.trim()) return;
    const key = parentFolder 
      ? `${parentFolder}/${name.trim().toLowerCase().replace(/[^a-z0-9äöüß]/g, '-')}`
      : `custom-${name.trim().toLowerCase().replace(/[^a-z0-9äöüß]/g, '-')}`;
    const newFolder = { key, label: name.trim(), color: 'blue' };
    const updated = [...customFolders, newFolder];
    
    // 1. Backend: Physischen Ordner erstellen (in BEIDEN Locations)
    try {
      const projectFolderName = (project.costCenterCode || project.name || project.id)
        .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_')
        .substring(0, 50);
      const resp = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/projekte/${encodeURIComponent(projectFolderName)}/folder`), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          name: name.trim(),
          parentFolder: parentFolder ? parentFolder.replace(/^custom-/, '') : undefined
        })
      });
      if (resp.ok) {
        console.log(`📁 Ordner "${name}" erstellt in projekte/ + dokumentenarchiv/`);
      } else {
        console.warn('Backend-Ordner Fehler:', await resp.text());
      }
    } catch (err) {
      console.warn('Backend-Ordner konnte nicht erstellt werden:', err);
    }
    
    // 2. Frontend: State + Projekt-Update (triggert Socket-Sync an alle Clients)
    setCustomFolders(updated);
    if (onUpdateProject) {
      onUpdateProject({ ...project, customFolders: updated });
    }
    
    setNewFolderName('');
    setNewSubfolderName('');
    setShowNewFolderInput(false);
  };

  // Save SUB offer
  const handleSaveSubOffer = async () => {
    if (!newSubOffer.subcontractorName || !newSubOffer.offerAmount) return;

    try {
      let fileUrl = editingSubOffer?.fileUrl;
      
      // Upload file if selected
      if (subOfferFile) {
        const formData = new FormData();
        formData.append('file', subOfferFile);
        const safeName = (newSubOffer.subcontractorName || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß\-]/g, '_').substring(0, 30);
        const date = newSubOffer.date || new Date().toISOString().split('T')[0];
        const customName = `Subangebot_${safeName}_${date}`;
        const uploadResponse = await authFetch(appendPrefix(`${getApiUrl()}/upload/subunternehmer?customName=${encodeURIComponent(customName)}`), {
          method: 'POST',
          body: formData
        });
        if (uploadResponse.ok) {
          const uploadData = await uploadResponse.json();
          fileUrl = uploadData.fileUrl || uploadData.url;
        }
      }

      const offerData = {
        ...newSubOffer,
        projectId: project.id,
        fileUrl
      };

      let response;
      if (editingSubOffer) {
        response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers/${editingSubOffer.id}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(offerData)
        });
      } else {
        response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(offerData)
        });
      }

      if (response.ok) {
        loadSubOffers();
        loadSubOffersSummary();
        setIsSubOfferModalOpen(false);
        setEditingSubOffer(null);
        setNewSubOffer({
          projectId: project.id,
          status: SubcontractorOfferStatus.OFFER,
          offerDate: new Date().toISOString().split('T')[0],
          category: categories[0] || 'Sonstiges'
        });
        setSubOfferFile(null);
      }
    } catch (e) {
      console.error('Error saving sub offer:', e);
    }
  };

  // Delete SUB offer
  const handleDeleteSubOffer = async (id: string) => {
    if (!window.confirm('Möchten Sie dieses Angebot wirklich löschen?')) return;
    
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers/${id}`), {
        method: 'DELETE'
      });
      if (response.ok) {
        loadSubOffers();
        loadSubOffersSummary();
        setSelectedSubOffer(null);
      }
    } catch (e) {
      console.error('Error deleting sub offer:', e);
    }
  };

  // Check budget for offer
  const checkSubOfferBudget = async (offer: SubcontractorOffer) => {
    try {
      const response = await authFetch(appendPrefix(`${getApiUrl()}/subcontractor-offers/${offer.id}/check-budget`), {
        method: 'POST'
      });
      if (response.ok) {
        const result = await response.json();
        if (result.budgetExceeded && result.emailSent) {
          alert('⚠️ Budget überschritten! Eine Warn-E-Mail wurde gesendet.');
        }
        loadSubOffers();
      }
    } catch (e) {
      console.error('Error checking budget:', e);
    }
  };

  // Edit SUB offer
  const openEditSubOffer = (offer: SubcontractorOffer) => {
    setEditingSubOffer(offer);
    setNewSubOffer(offer);
    setIsSubOfferModalOpen(true);
  };

  // Get status color
  const getSubOfferStatusColor = (status: SubcontractorOfferStatus) => {
    switch (status) {
      case SubcontractorOfferStatus.OFFER: return 'bg-slate-100 text-slate-700';
      case SubcontractorOfferStatus.COMMISSIONED: return 'bg-blue-100 text-blue-700';
      case SubcontractorOfferStatus.IN_PROGRESS: return 'bg-yellow-100 text-yellow-700';
      case SubcontractorOfferStatus.COMPLETED: return 'bg-green-100 text-green-700';
      case SubcontractorOfferStatus.CANCELLED: return 'bg-red-100 text-red-700';
      default: return 'bg-slate-100 text-slate-700';
    }
  };

  // -- Handlers --

  const handleDownloadProjectFile = async () => {
      setAkteLoading(true);
      try {
          const response = await authFetch(appendPrefix(`${getApiUrl()}/reports/project-file`), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectId: project.id, sections: akteSections })
          });
          if (!response.ok) throw new Error('PDF generation failed');
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `Projektakte_${project.costCenterCode || project.name}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
          setIsAkteDialogOpen(false);
      } catch (err) {
          console.error('Projektakte Error:', err);
          alert('Fehler beim Erstellen der Projektakte');
      } finally {
          setAkteLoading(false);
      }
  };

  const requestArchive = () => {
      setShowArchiveConfirm(true);
  };

  const confirmArchive = () => {
      if (onUpdateProject) {
          onUpdateProject({ ...project, status: Status.ARCHIVED });
          onBack(); // Go back to list
      }
      setShowArchiveConfirm(false);
  };

  const handleRestoreProject = () => {
      if (onUpdateProject) {
          onUpdateProject({ ...project, status: Status.ACTIVE });
      }
  };

  const handleSaveTask = () => {
      if(!newTaskTitle) return;
      onAddTask({
          id: `t-${Date.now()}`,
          title: newTaskTitle,
          assignedTo: project.manager,
          dueDate: new Date(Date.now() + 7*86400000).toISOString().split('T')[0],
          priority: 'Medium',
          completed: false,
          relatedEntityId: project.id
      });
      setNewTaskTitle('');
      setIsTaskModalOpen(false);
  };

  const handleUpdateBudget = async () => {
      if (newBudgetTotal !== project.budgetTotal) {
          if (window.confirm(`Möchten Sie das Gesamtbudget wirklich von € ${project.budgetTotal.toLocaleString()} auf € ${newBudgetTotal.toLocaleString()} ändern?`)) {
              if (onUpdateProject) {
                  onUpdateProject({ ...project, budgetTotal: newBudgetTotal, budgetWarningNotified: false });
                  setIsEditingBudget(false);
                  
                  // Reset budget warning on backend
                  try {
                    await authFetch(appendPrefix(`${getApiUrl()}/projects/${project.id}/reset-budget-warning`), {
                      method: 'POST'
                    });
                  } catch (e) {
                    console.error('Error resetting budget warning:', e);
                  }
                  
                  // Reload budget data
                  setTimeout(() => loadBudgetData(), 500);
              }
          }
      } else {
          setIsEditingBudget(false);
      }
  };

  const handleAddDiaryEntry = () => {
      if (!newDiaryEntry.content) return alert("Bitte Berichtstext eingeben.");
      
      if (editingDiaryId) {
        // Edit existing entry
        const updatedEntries = (project.diaryEntries || []).map(e => 
          e.id === editingDiaryId ? {
            ...e,
            date: newDiaryEntry.date || e.date,
            weather: newDiaryEntry.weather || '',
            temperature: newDiaryEntry.temperature || '',
            weatherData: newDiaryEntry.weatherData,
            staffCount: newDiaryEntry.staffCount || 0,
            content: newDiaryEntry.content || '',
            images: newDiaryEntry.images || e.images
          } : e
        );
        if (onUpdateProject) onUpdateProject({ ...project, diaryEntries: updatedEntries });
      } else {
        // New entry
        const entry: ConstructionDiaryEntry = {
            id: `d-${Date.now()}`,
            date: newDiaryEntry.date || new Date().toISOString().split('T')[0],
            weather: newDiaryEntry.weather || '',
            temperature: newDiaryEntry.temperature || '',
            weatherData: newDiaryEntry.weatherData,
            staffCount: newDiaryEntry.staffCount || 0,
            content: newDiaryEntry.content || '',
            images: newDiaryEntry.images || [],
            author: project.manager || 'Admin'
        };
        const updatedEntries = [entry, ...(project.diaryEntries || [])];
        if (onUpdateProject) onUpdateProject({ ...project, diaryEntries: updatedEntries });
      }
      
      setIsDiaryModalOpen(false);
      setEditingDiaryId(null);
      setNewDiaryEntry({ date: new Date().toISOString().split('T')[0], weather: '', temperature: '', staffCount: 0, content: '', images: [], weatherData: undefined });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files[0]) {
          const file = e.target.files[0];
          const reader = new FileReader();
          reader.onload = () => {
              const base64 = reader.result as string;
              setNewDiaryEntry(prev => ({ ...prev, images: [...(prev.images || []), base64] }));
          };
          reader.readAsDataURL(file);
      }
  };

  // -- Chart Data Preparation --
  const costByCategory = projectInvoices.reduce((acc: any, inv) => {
      const cat = inv.category || 'Sonstiges';
      acc[cat] = (acc[cat] || 0) + inv.amount;
      return acc;
  }, {});
  const chartData = Object.keys(costByCategory).map(k => ({ name: k, value: costByCategory[k] }));
  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d', '#ffc658', '#ff7c43', '#665191', '#a05195'];

  // Drill-Down: Lieferanten pro Kategorie
  const getSuppliersByCategory = (category: string) => {
      const invInCategory = projectInvoices.filter(inv => (inv.category || 'Sonstiges') === category);
      const supplierMap = invInCategory.reduce((acc: any, inv) => {
          const supplier = inv.supplier || 'Unbekannt';
          if (!acc[supplier]) {
              acc[supplier] = { amount: 0, count: 0, invoices: [] };
          }
          acc[supplier].amount += inv.amount;
          acc[supplier].count += 1;
          acc[supplier].invoices.push(inv);
          return acc;
      }, {});
      return Object.keys(supplierMap)
          .map(s => ({ name: s, value: supplierMap[s].amount, count: supplierMap[s].count, invoices: supplierMap[s].invoices }))
          .sort((a, b) => b.value - a.value);
  };

  const drillDownData = selectedCostCategory ? getSuppliersByCategory(selectedCostCategory) : [];
  const totalForCategory = selectedCostCategory ? costByCategory[selectedCostCategory] || 0 : 0;

  // PDF Export für Budgetverfolgung
  const handleBudgetPDFExport = () => {
      if (!window.jspdf) {
          alert('PDF-Bibliothek wird geladen...');
          return;
      }
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF();
      const margin = 15;
      let y = 20;

      // Header
      doc.setFontSize(18);
      doc.setFont(undefined, 'bold');
      doc.text('Budgetverfolgung', margin, y);
      y += 8;
      doc.setFontSize(12);
      doc.setFont(undefined, 'normal');
      doc.text(project.name, margin, y);
      y += 5;
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text(`Kostenstelle: ${project.costCenterCode || '-'}`, margin, y);
      doc.text(`Stand: ${new Date().toLocaleDateString('de-DE')}`, 140, y);
      y += 10;

      // Budget-Übersicht Box
      doc.setFillColor(240, 249, 255);
      doc.rect(margin, y, 180, 25, 'F');
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(10);
      doc.setFont(undefined, 'bold');
      doc.text('Budget-Übersicht', margin + 5, y + 7);
      doc.setFont(undefined, 'normal');
      doc.text(`Gesamtbudget: € ${project.budgetTotal.toLocaleString('de-DE')}`, margin + 5, y + 14);
      doc.text(`Verbraucht: € ${project.budgetUsed.toLocaleString('de-DE')} (${Math.round((project.budgetUsed / project.budgetTotal) * 100)}%)`, margin + 5, y + 20);
      const remaining = project.budgetTotal - project.budgetUsed;
      doc.text(`Verbleibend: € ${remaining.toLocaleString('de-DE')}`, margin + 100, y + 14);
      y += 35;

      // Kostenarten-Tabelle
      doc.setFont(undefined, 'bold');
      doc.setFontSize(12);
      doc.text('Kosten nach Kategorien', margin, y);
      y += 8;

      // Tabellen-Header
      doc.setFillColor(51, 65, 85);
      doc.rect(margin, y - 5, 180, 8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(9);
      doc.text('Kategorie', margin + 3, y);
      doc.text('Betrag', margin + 100, y);
      doc.text('Anteil', margin + 140, y);
      doc.text('Rechnungen', margin + 165, y);
      y += 6;
      doc.setTextColor(0, 0, 0);
      doc.setFont(undefined, 'normal');

      const totalCost = chartData.reduce((sum, c) => sum + c.value, 0);
      chartData.sort((a, b) => b.value - a.value).forEach((cat, idx) => {
          if (idx % 2 === 1) {
              doc.setFillColor(248, 250, 252);
              doc.rect(margin, y - 4, 180, 6, 'F');
          }
          // Farbiger Punkt
          const color = COLORS[idx % COLORS.length];
          const rgb = [parseInt(color.slice(1,3),16), parseInt(color.slice(3,5),16), parseInt(color.slice(5,7),16)];
          doc.setFillColor(rgb[0], rgb[1], rgb[2]);
          doc.circle(margin + 5, y - 1, 2, 'F');
          
          doc.setTextColor(0, 0, 0);
          doc.text(cat.name.substring(0, 40), margin + 10, y);
          doc.text(`€ ${cat.value.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 100, y);
          doc.text(`${Math.round((cat.value / totalCost) * 100)}%`, margin + 145, y);
          const invCount = projectInvoices.filter(i => (i.category || 'Sonstiges') === cat.name).length;
          doc.text(`${invCount}`, margin + 172, y);
          y += 6;
      });

      // Summenzeile
      y += 2;
      doc.setFillColor(51, 65, 85);
      doc.rect(margin, y - 4, 180, 8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont(undefined, 'bold');
      doc.text('GESAMT', margin + 10, y);
      doc.text(`€ ${totalCost.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 100, y);
      doc.text('100%', margin + 145, y);
      doc.text(`${projectInvoices.length}`, margin + 172, y);
      y += 15;

      // Top 5 Lieferanten
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(12);
      doc.text('Top 5 Lieferanten', margin, y);
      y += 8;

      const supplierTotals = projectInvoices.reduce((acc: any, inv) => {
          const s = inv.supplier || 'Unbekannt';
          acc[s] = (acc[s] || 0) + inv.amount;
          return acc;
      }, {});
      const topSuppliers = Object.keys(supplierTotals)
          .map(s => ({ name: s, value: supplierTotals[s] }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 5);

      doc.setFillColor(51, 65, 85);
      doc.rect(margin, y - 5, 180, 8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(9);
      doc.text('Lieferant', margin + 3, y);
      doc.text('Gesamtbetrag', margin + 120, y);
      doc.text('Anteil', margin + 165, y);
      y += 6;
      doc.setTextColor(0, 0, 0);
      doc.setFont(undefined, 'normal');

      topSuppliers.forEach((sup, idx) => {
          if (idx % 2 === 1) {
              doc.setFillColor(248, 250, 252);
              doc.rect(margin, y - 4, 180, 6, 'F');
          }
          doc.text(`${idx + 1}. ${sup.name.substring(0, 50)}`, margin + 3, y);
          doc.text(`€ ${sup.value.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 120, y);
          doc.text(`${Math.round((sup.value / totalCost) * 100)}%`, margin + 168, y);
          y += 6;
      });

      doc.save(`Budgetverfolgung_${project.costCenterCode || project.name}_${new Date().toISOString().slice(0,10)}.pdf`);
  };

  // PDF Export für Drill-Down (einzelne Kategorie)
  const handleCategoryPDFExport = (category: string) => {
      if (!window.jspdf) return;
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF();
      const margin = 15;
      let y = 20;

      const suppliers = getSuppliersByCategory(category);
      const categoryTotal = costByCategory[category] || 0;

      // Header
      doc.setFontSize(16);
      doc.setFont(undefined, 'bold');
      doc.text(`Kostenaufstellung: ${category}`, margin, y);
      y += 7;
      doc.setFontSize(10);
      doc.setFont(undefined, 'normal');
      doc.text(`Projekt: ${project.name} (${project.costCenterCode || '-'})`, margin, y);
      y += 5;
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text(`Stand: ${new Date().toLocaleDateString('de-DE')}`, margin, y);
      y += 12;

      // Summe
      doc.setFillColor(254, 243, 199);
      doc.rect(margin, y - 5, 180, 12, 'F');
      doc.setTextColor(146, 64, 14);
      doc.setFontSize(11);
      doc.setFont(undefined, 'bold');
      doc.text(`Gesamtkosten ${category}: € ${categoryTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 5, y + 3);
      y += 18;

      // Lieferanten-Tabelle
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(11);
      doc.text('Aufschlüsselung nach Lieferanten', margin, y);
      y += 8;

      doc.setFillColor(51, 65, 85);
      doc.rect(margin, y - 5, 180, 8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(9);
      doc.text('Lieferant', margin + 3, y);
      doc.text('Rechnungen', margin + 100, y);
      doc.text('Betrag', margin + 130, y);
      doc.text('Anteil', margin + 168, y);
      y += 6;
      doc.setTextColor(0, 0, 0);
      doc.setFont(undefined, 'normal');

      suppliers.forEach((sup, idx) => {
          if (idx % 2 === 1) {
              doc.setFillColor(248, 250, 252);
              doc.rect(margin, y - 4, 180, 6, 'F');
          }
          const color = COLORS[idx % COLORS.length];
          const rgb = [parseInt(color.slice(1,3),16), parseInt(color.slice(3,5),16), parseInt(color.slice(5,7),16)];
          doc.setFillColor(rgb[0], rgb[1], rgb[2]);
          doc.circle(margin + 5, y - 1, 2, 'F');
          
          doc.setTextColor(0, 0, 0);
          doc.text(sup.name.substring(0, 40), margin + 10, y);
          doc.text(`${sup.count}`, margin + 108, y);
          doc.text(`€ ${sup.value.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 130, y);
          doc.text(`${Math.round((sup.value / categoryTotal) * 100)}%`, margin + 170, y);
          y += 6;
      });

      // Einzelne Rechnungen
      y += 10;
      doc.setFontSize(11);
      doc.setFont(undefined, 'bold');
      doc.text('Einzelne Rechnungen', margin, y);
      y += 8;

      doc.setFillColor(51, 65, 85);
      doc.rect(margin, y - 5, 180, 8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(8);
      doc.text('Datum', margin + 3, y);
      doc.text('Referenz', margin + 25, y);
      doc.text('Lieferant', margin + 55, y);
      doc.text('Betrag', margin + 130, y);
      doc.text('Status', margin + 165, y);
      y += 6;
      doc.setTextColor(0, 0, 0);
      doc.setFont(undefined, 'normal');

      const categoryInvoices = projectInvoices.filter(i => (i.category || 'Sonstiges') === category);
      categoryInvoices.forEach((inv, idx) => {
          if (y > 270) {
              doc.addPage();
              y = 20;
          }
          if (idx % 2 === 1) {
              doc.setFillColor(248, 250, 252);
              doc.rect(margin, y - 4, 180, 6, 'F');
          }
          doc.text(inv.date ? new Date(inv.date).toLocaleDateString('de-DE') : '-', margin + 3, y);
          doc.text((inv.number || '-').substring(0, 12), margin + 25, y);
          doc.text((inv.supplier || '-').substring(0, 30), margin + 55, y);
          doc.text(`€ ${inv.amount.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 130, y);
          doc.text(inv.status.substring(0, 10), margin + 165, y);
          y += 5;
      });

      doc.save(`Kosten_${category}_${project.costCenterCode || project.name}_${new Date().toISOString().slice(0,10)}.pdf`);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-100 min-h-[600px] flex flex-col animate-fade-in relative">
      {/* Header */}
      <div className="p-6 border-b border-slate-100 flex justify-between items-start">
        <div>
          <button onClick={onBack} className="text-sm text-slate-500 hover:text-brand-600 mb-2 flex items-center">
            &larr; Zurück zur Übersicht
          </button>
          <div className="flex items-center gap-3">
              <h2 className="text-2xl font-bold text-slate-900">{project.name}</h2>
              <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-xs rounded border border-slate-200 font-mono">
                  {project.costCenterCode}
              </span>
          </div>
          <div className="flex items-center text-slate-500 mt-1 space-x-4">
            <span className="flex items-center text-sm"><MapPin className="w-4 h-4 mr-1" /> {project.address}</span>
            <span className="flex items-center text-sm"><Users className="w-4 h-4 mr-1" /> {project.manager}</span>
          </div>
        </div>
        <div className="text-right flex flex-col items-end space-y-2">
           <div className="flex items-center space-x-2">
               <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${project.status === Status.ARCHIVED ? 'bg-slate-100 text-slate-600' : usagePercent > 90 ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
                 {project.status === Status.ARCHIVED ? 'Archiviert' : usagePercent > 100 ? 'Budget überschritten' : project.status}
               </span>
               {project.status !== Status.ARCHIVED ? (
                   <button 
                        onClick={requestArchive} 
                        className="text-slate-400 hover:text-slate-600 p-1 rounded-full border border-transparent hover:border-slate-200 transition-colors"
                        title="Projekt archivieren"
                   >
                       <Archive className="w-4 h-4" />
                   </button>
               ) : (
                   <button 
                        onClick={handleRestoreProject} 
                        className="text-green-600 hover:text-green-700 p-1 rounded-full border border-transparent hover:border-green-200 transition-colors"
                        title="Projekt wiederherstellen"
                   >
                       <RotateCcw className="w-4 h-4" />
                   </button>
               )}
           </div>
           
           <div className="flex space-x-2">
                <button 
                    onClick={() => setIsPrintPreviewOpen(true)}
                    className="text-xs text-slate-600 flex items-center hover:text-brand-600 border border-slate-200 px-3 py-1.5 rounded bg-slate-50"
                >
                    <Eye className="w-3 h-3 mr-1" />
                    Tagebuch drucken
                </button>
                <button 
                    onClick={async () => {
                      setDiaryPdfLoading(true);
                      try {
                        const response = await authFetch(appendPrefix(`${getApiUrl()}/reports/diary-pdf`), {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ projectId: project.id })
                        });
                        if (response.ok) {
                          const blob = await response.blob();
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a'); a.href = url;
                          a.download = `Bautagebuch_${project.name.replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, '_')}.pdf`;
                          a.click(); URL.revokeObjectURL(url);
                        } else { 
                          const err = await response.text();
                          console.error('PDF Fehler:', err);
                          alert('PDF-Erstellung fehlgeschlagen'); 
                        }
                      } catch (err) { console.error(err); alert('Fehler beim PDF-Export'); }
                      finally { setDiaryPdfLoading(false); }
                    }}
                    disabled={diaryPdfLoading}
                    className="text-xs text-slate-600 flex items-center hover:text-brand-600 border border-slate-200 px-3 py-1.5 rounded bg-slate-50 disabled:opacity-50"
                >
                    {diaryPdfLoading ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Download className="w-3 h-3 mr-1" />}
                    {diaryPdfLoading ? 'Wird erstellt...' : 'Tagebuch'}
                </button>
                <button onClick={() => setIsAkteDialogOpen(true)} className="text-xs text-slate-500 flex items-center hover:text-slate-800 border border-slate-200 px-2 py-1 rounded">
                    <Download className="w-3 h-3 mr-1" /> Projekt-Akte
                </button>
           </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-100 px-6 overflow-x-auto">
         {['overview', 'offers', 'invoices', 'budget', 'subcontractors', 'diary', 'tasks', 'files'].map((tab) => (
           <button
             key={tab}
             onClick={() => setActiveTab(tab as any)}
             className={`mr-8 py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${activeTab === tab ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
           >
             {tab === 'overview' ? 'Übersicht' : 
              tab === 'offers' ? 'Eigene Angebote' :
              tab === 'invoices' ? 'Rechnungen' : 
              tab === 'budget' ? 'Budget & Kosten' : 
              tab === 'subcontractors' ? 'SUB-Angebote' :
              tab === 'diary' ? 'Bautagebuch' :
              tab === 'tasks' ? 'Aufgaben' : 'Dokumente'}
           </button>
         ))}
      </div>

      {/* Content */}
      <div className="p-6 flex-1 overflow-y-auto">
        {activeTab === 'overview' && (
          <div className="space-y-8 animate-fade-in">
             <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                   <p className="text-sm text-slate-500">Budget Gesamt</p>
                   <p className="text-xl font-bold text-slate-900">€ {project.budgetTotal.toLocaleString('de-DE')}</p>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                   <p className="text-sm text-slate-500">Verbraucht (ER)</p>
                   <p className={`text-xl font-bold ${isOverBudget ? 'text-red-600' : isNearLimit ? 'text-orange-500' : 'text-slate-900'}`}>
                     € {calculatedBudgetUsed.toLocaleString('de-DE')}
                   </p>
                   <p className="text-xs text-slate-400 mt-1">{incomingInvoices.length} Rechnungen</p>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                   <p className="text-sm text-slate-500">Verbleibend</p>
                   <p className={`text-xl font-bold ${calculatedRemaining < 0 ? 'text-red-600' : 'text-green-600'}`}>
                     € {calculatedRemaining.toLocaleString('de-DE')}
                   </p>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                   <p className="text-sm text-slate-500">Auslastung</p>
                   <div className="flex items-center mt-1">
                     <div className="flex-1 h-3 bg-slate-200 rounded-full overflow-hidden mr-2">
                       <div className={`h-full transition-all ${isOverBudget ? 'bg-red-500' : isNearLimit ? 'bg-orange-500' : 'bg-blue-500'}`} style={{ width: `${Math.min(usagePercent, 100)}%` }}></div>
                     </div>
                     <span className={`text-sm font-bold ${isOverBudget ? 'text-red-600' : isNearLimit ? 'text-orange-500' : ''}`}>{usagePercent}%</span>
                   </div>
                   {isOverBudget && (
                     <p className="text-xs text-red-600 mt-1 flex items-center"><AlertTriangle className="w-3 h-3 mr-1" />Budget überschritten!</p>
                   )}
                   {isNearLimit && !isOverBudget && (
                     <p className="text-xs text-orange-500 mt-1 flex items-center"><AlertTriangle className="w-3 h-3 mr-1" />≥90% verbraucht</p>
                   )}
                </div>
             </div>

             <div>
                <h3 className="text-lg font-semibold mb-4">Timeline / Verlauf</h3>
                <div className="border-l-2 border-slate-200 pl-4 space-y-4 ml-2">
                   <div className="relative">
                     <div className="absolute -left-[21px] top-1 w-3 h-3 bg-blue-500 rounded-full ring-4 ring-white"></div>
                     <p className="text-sm text-slate-500">Heute</p>
                     <p className="text-slate-800 font-medium">Projektstatus: {project.status}</p>
                   </div>
                   
                   {/* Alle Rechnungen (Ein- und Ausgang) chronologisch sortiert */}
                   {[...projectInvoices]
                     .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                     .slice(0, 5)
                     .map(inv => {
                       const isIncoming = inv.type === 'incoming';
                       const isPaid = inv.status === 'Bezahlt';
                       const paidDate = inv.paidDate || inv.paymentHistory?.[inv.paymentHistory.length - 1]?.date;
                       
                       return (
                         <div key={inv.id} className="relative">
                            <div className={`absolute -left-[21px] top-1 w-3 h-3 rounded-full ring-4 ring-white ${
                              isIncoming ? 'bg-orange-400' : 'bg-green-400'
                            }`}></div>
                            <div className="flex items-start justify-between">
                              <div>
                                <p className="text-sm text-slate-500">{new Date(inv.date).toLocaleDateString('de-DE')}</p>
                                <p className="text-slate-800 font-medium flex items-center gap-2">
                                  {isIncoming ? (
                                    <span className="inline-flex items-center text-orange-600">
                                      <ArrowDownLeft className="w-3.5 h-3.5 mr-1" />
                                      <span className="text-xs bg-orange-100 px-1.5 py-0.5 rounded">ER</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center text-green-600">
                                      <ArrowUpRight className="w-3.5 h-3.5 mr-1" />
                                      <span className="text-xs bg-green-100 px-1.5 py-0.5 rounded">AR</span>
                                    </span>
                                  )}
                                  <span>{inv.number}</span>
                                  <span className="text-slate-500">-</span>
                                  <span>{isIncoming ? inv.supplier : inv.customer}</span>
                                </p>
                                <p className="text-sm text-slate-600">€ {inv.amount?.toLocaleString('de-DE')}</p>
                              </div>
                              <div className="text-right">
                                {isPaid ? (
                                  <span className="inline-flex items-center text-xs bg-green-100 text-green-700 px-2 py-1 rounded">
                                    <CheckCircle className="w-3 h-3 mr-1" />
                                    Bezahlt {paidDate ? new Date(paidDate).toLocaleDateString('de-DE') : ''}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded">
                                    <Clock className="w-3 h-3 mr-1" />
                                    Offen
                                  </span>
                                )}
                              </div>
                            </div>
                         </div>
                       );
                     })}
                   
                   <div className="relative">
                     <div className="absolute -left-[21px] top-1 w-3 h-3 bg-slate-300 rounded-full ring-4 ring-white"></div>
                     <p className="text-sm text-slate-500">{project.startDate ? new Date(project.startDate).toLocaleDateString('de-DE') : '01.01.2024'}</p>
                     <p className="text-slate-800 font-medium">Projektstart</p>
                   </div>
                </div>
             </div>
          </div>
        )}

        {/* ... (Other Tabs remain the same) ... */}
        {/* Simplified for brevity, assume other tabs content here as in original file */}
        {activeTab === 'tasks' && (
            <div className="animate-fade-in">
                <div className="flex justify-between mb-4">
                    <h3 className="text-lg font-semibold">Aufgaben für {project.name}</h3>
                    <button onClick={() => setIsTaskModalOpen(true)} className="text-sm bg-brand-600 text-white px-3 py-1.5 rounded-lg hover:bg-brand-700 flex items-center">
                        <Plus className="w-4 h-4 mr-1" /> Neue Aufgabe
                    </button>
                </div>
                {projectTasks.length === 0 ? (
                    <p className="text-slate-400 text-center py-8">Keine Aufgaben für dieses Projekt gefunden.</p>
                ) : (
                    <div className="space-y-3">
                        {projectTasks.map(task => (
                            <div key={task.id} className={`flex items-center p-4 rounded-lg border transition-all ${task.completed ? 'bg-slate-50 border-slate-100 opacity-75' : 'bg-white border-slate-200 shadow-sm'}`}>
                                <div className={`w-1 h-10 rounded-full mr-4 flex-shrink-0 ${task.priority === 'High' ? 'bg-red-500' : task.priority === 'Medium' ? 'bg-orange-500' : 'bg-blue-500'}`}></div>
                                <div className="flex-1">
                                    <h4 className={`font-semibold ${task.completed ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{task.title}</h4>
                                    <div className="flex text-xs text-slate-500 mt-1 space-x-3">
                                        <span className="flex items-center"><Users className="w-3 h-3 mr-1"/> {task.assignedTo}</span>
                                        <span className="flex items-center"><Calendar className="w-3 h-3 mr-1"/> {task.dueDate}</span>
                                    </div>
                                </div>
                                <button 
                                    onClick={() => onToggleTask(task.id)}
                                    className={`p-2 transition-colors rounded-full ${task.completed ? 'text-green-600 bg-green-50' : 'text-slate-300 hover:text-green-600 hover:bg-slate-50'}`}
                                >
                                    <CheckSquare className="w-6 h-6" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        )}

        {/* Eigene Angebote Tab */}
        {activeTab === 'offers' && (
          <div className="animate-fade-in">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-semibold">Eigene Angebote</h3>
                <p className="text-sm text-slate-500">Angebote die diesem Projekt zugewiesen sind (bestimmen das Budget)</p>
              </div>
              <div className="text-right">
                <div className="text-sm text-slate-500">Gesamt-Budget aus Angeboten</div>
                <div className="text-2xl font-bold text-brand-600">
                  € {projectOffers.reduce((sum, o) => sum + (o.grossAmount || 0), 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {projectOffers.length === 0 ? (
              <div className="py-12 text-center bg-slate-50 rounded-lg">
                <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500">Keine Angebote diesem Projekt zugewiesen</p>
                <p className="text-sm text-slate-400 mt-1">Gehe zu "Angebote" und weise ein Angebot diesem Projekt zu</p>
              </div>
            ) : (
              <div className="space-y-3">
                {projectOffers.map(offer => (
                  <div key={offer.id} className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-semibold text-lg">{offer.number}</span>
                          <span className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 ${
                            offer.status === 'Überschritten' ? 'bg-red-100 text-red-800' :
                            offer.status === 'Abgeschlossen' ? 'bg-green-100 text-green-800' :
                            offer.status === 'Teilabgerechnet' ? 'bg-yellow-100 text-yellow-800' :
                            offer.status === 'Angenommen' ? 'bg-green-100 text-green-800' :
                            offer.status === 'Beauftragt' ? 'bg-blue-100 text-blue-800' :
                            offer.status === 'Abgelehnt' ? 'bg-red-100 text-red-800' :
                            offer.status === 'Versendet' ? 'bg-orange-100 text-orange-800' :
                            'bg-slate-100 text-slate-800'
                          }`}>
                            {offer.status === 'Überschritten' && <span className="text-red-600 font-bold">!</span>}
                            {offer.status}
                          </span>
                        </div>
                        <p className="text-slate-700">{offer.customerName}</p>
                        <p className="text-sm text-slate-500">Datum: {new Date(offer.date).toLocaleDateString('de-DE')}</p>
                        {offer.validUntil && (
                          <p className="text-sm text-slate-500">Gültig bis: {new Date(offer.validUntil).toLocaleDateString('de-DE')}</p>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-sm text-slate-500">Netto</div>
                        <div className="font-medium">€ {(offer.netAmount || 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
                        <div className="text-sm text-slate-500 mt-1">Brutto</div>
                        <div className="text-xl font-bold text-brand-600">€ {(offer.grossAmount || 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
                      </div>
                    </div>
                    {offer.items && offer.items.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-100">
                        <p className="text-xs text-slate-500 mb-1">{offer.items.length} Position(en)</p>
                        <div className="text-sm text-slate-600 truncate">
                          {offer.items.slice(0, 2).map(item => item.description).join(', ')}
                          {offer.items.length > 2 && '...'}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'invoices' && (
          <div className="animate-fade-in">
             <div className="flex justify-between mb-4">
               <h3 className="text-lg font-semibold">Zugeordnete Rechnungen</h3>
             </div>
             
             {/* Mobile Cards */}
             <div className="md:hidden space-y-3">
               {projectInvoices.length === 0 ? (
                 <div className="py-8 text-center text-slate-400 bg-slate-50 rounded-lg">Keine Rechnungen gefunden.</div>
               ) : (
                 projectInvoices.map(inv => (
                   <div key={inv.id} className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm">
                     <div className="flex justify-between items-start mb-2">
                       <span className={`px-2 py-1 rounded-full text-xs ${inv.status === 'Überfällig' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
                         {inv.status}
                       </span>
                       <span className="font-bold text-lg">€ {inv.amount.toFixed(2)}</span>
                     </div>
                     <p className="font-medium text-slate-900">{inv.supplier}</p>
                     <p className="text-xs text-slate-500 font-mono">{inv.number}</p>
                     <p className="text-xs text-slate-400 mt-2">{inv.date}</p>
                   </div>
                 ))
               )}
             </div>
             
             {/* Desktop Table */}
             <div className="hidden md:block table-wrapper">
             <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                   <tr>
                     <th className="py-3 px-4">Nr.</th>
                     <th className="py-3 px-4">Lieferant</th>
                     <th className="py-3 px-4">Betrag</th>
                     <th className="py-3 px-4">Status</th>
                     <th className="py-3 px-4">Datum</th>
                   </tr>
                </thead>
                <tbody>
                   {projectInvoices.length === 0 ? (
                     <tr><td colSpan={5} className="py-8 text-center text-slate-400">Keine Rechnungen gefunden.</td></tr>
                   ) : (
                     projectInvoices.map(inv => (
                       <tr key={inv.id} className="border-b border-slate-100 hover:bg-slate-50">
                         <td className="py-3 px-4 font-mono text-slate-600">{inv.number}</td>
                         <td className="py-3 px-4">{inv.supplier}</td>
                         <td className="py-3 px-4 font-medium">€ {inv.amount.toFixed(2)}</td>
                         <td className="py-3 px-4">
                            <span className={`px-2 py-1 rounded-full text-xs ${inv.status === 'Überfällig' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
                              {inv.status}
                            </span>
                         </td>
                         <td className="py-3 px-4 text-slate-500">{inv.date}</td>
                       </tr>
                     ))
                   )}
                </tbody>
             </table>
             </div>
          </div>
        )}
        
        {activeTab === 'files' && (
             <div className="animate-fade-in space-y-6">
                {/* Ordner-Karten */}
                {!currentFolder ? (
                  <>
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
                      {allFolders.filter(f => !f.key.includes('/')).map(cat => {
                        const docs = (project.documents || []).filter((d: any) => d.category === cat.key);
                        const subFolders = allFolders.filter(f => f.key.startsWith(cat.key + '/'));
                        const IconComp = (cat as any).icon || FolderOpen;
                        const isCustom = !defaultFolders.find(df => df.key === cat.key);
                        return (
                          <div key={cat.key} 
                            onClick={() => setCurrentFolder(cat.key)}
                            className={`bg-${cat.color}-50 border border-${cat.color}-200 rounded-xl p-4 cursor-pointer hover:shadow-md hover:border-${cat.color}-400 transition-all relative group`}
                          >
                            {isCustom && (
                              <button onClick={(e) => {
                                e.stopPropagation();
                                if (!confirm(`Ordner "${cat.label}" löschen?`)) return;
                                const updated = customFolders.filter(f => f.key !== cat.key && !f.key.startsWith(cat.key + '/'));
                                setCustomFolders(updated);
                                if (onUpdateProject) onUpdateProject({ ...project, customFolders: updated });
                              }} className="absolute top-2 right-2 p-1 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" title="Ordner löschen">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <div className="flex items-center gap-2 mb-2">
                              <IconComp className={`w-5 h-5 text-${cat.color}-600`} />
                              <span className="font-medium text-slate-700 text-sm truncate">{cat.label}</span>
                            </div>
                            <p className="text-2xl font-bold text-slate-900">{docs.length}</p>
                            <p className="text-xs text-slate-500">
                              {docs.length === 1 ? 'Dokument' : 'Dokumente'}
                              {subFolders.length > 0 && ` · ${subFolders.length} Unterordner`}
                            </p>
                          </div>
                        );
                      })}
                      
                      {/* Neuer Ordner Button */}
                      {showNewFolderInput ? (
                        <div className="bg-white border-2 border-dashed border-blue-300 rounded-xl p-4">
                          <input 
                            type="text" autoFocus
                            className="w-full rounded-lg border-slate-300 text-sm mb-2" 
                            placeholder="Ordnername..."
                            value={newFolderName}
                            onChange={e => setNewFolderName(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') handleCreateFolder(newFolderName); if (e.key === 'Escape') setShowNewFolderInput(false); }}
                          />
                          <div className="flex gap-1">
                            <button onClick={() => handleCreateFolder(newFolderName)} className="flex-1 bg-blue-600 text-white text-xs py-1.5 rounded-lg hover:bg-blue-700">Erstellen</button>
                            <button onClick={() => setShowNewFolderInput(false)} className="px-2 text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
                          </div>
                        </div>
                      ) : (
                        <div 
                          onClick={() => setShowNewFolderInput(true)}
                          className="bg-white border-2 border-dashed border-slate-300 rounded-xl p-4 cursor-pointer hover:border-blue-400 hover:bg-blue-50/50 transition-all flex flex-col items-center justify-center"
                        >
                          <Plus className="w-8 h-8 text-slate-400 mb-1" />
                          <span className="text-xs text-slate-500 font-medium">Neuer Ordner</span>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* ── Ordner-Inhalt (geöffneter Ordner) ── */
                  <>
                    {/* Breadcrumb Navigation */}
                    <div className="flex items-center gap-2 mb-2 text-sm">
                      <button onClick={() => setCurrentFolder(null)} className="text-brand-600 hover:underline">Alle Ordner</button>
                      {currentFolder.includes('/') ? (
                        <>
                          <span className="text-slate-400">/</span>
                          <button onClick={() => setCurrentFolder(currentFolder.split('/')[0])} className="text-brand-600 hover:underline">
                            {allFolders.find(f => f.key === currentFolder.split('/')[0])?.label || currentFolder.split('/')[0]}
                          </button>
                          <span className="text-slate-400">/</span>
                          <span className="font-medium text-slate-800">{allFolders.find(f => f.key === currentFolder)?.label || currentFolder.split('/').pop()}</span>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-400">/</span>
                          <span className="font-medium text-slate-800">{allFolders.find(f => f.key === currentFolder)?.label || currentFolder}</span>
                        </>
                      )}
                    </div>

                    {/* Unterordner */}
                    {(() => {
                      const subFolders = allFolders.filter(f => {
                        if (!f.key.startsWith(currentFolder + '/')) return false;
                        const rest = f.key.slice(currentFolder.length + 1);
                        return !rest.includes('/');
                      });
                      return (
                        <div className="flex flex-wrap gap-2 mb-4">
                          {subFolders.map(sf => {
                            const subDocs = (project.documents || []).filter((d: any) => d.category === sf.key);
                            return (
                              <div key={sf.key} className="flex items-center gap-1 group">
                                <button onClick={() => setCurrentFolder(sf.key)} 
                                  className="flex items-center gap-1.5 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-all text-sm">
                                  <FolderOpen className="w-4 h-4 text-blue-500" />
                                  <span className="font-medium text-slate-700">{sf.label}</span>
                                  <span className="text-xs text-slate-400">({subDocs.length})</span>
                                </button>
                                <button onClick={() => {
                                  if (!confirm(`Unterordner "${sf.label}" löschen?`)) return;
                                  const updated = customFolders.filter(f => f.key !== sf.key);
                                  setCustomFolders(updated);
                                  if (onUpdateProject) onUpdateProject({ ...project, customFolders: updated });
                                }} className="p-1 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" title="Löschen">
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                          <div className="flex items-center gap-1">
                            <input 
                              type="text" className="rounded-lg border-slate-200 text-xs px-2 py-1.5 w-32" 
                              placeholder="+ Unterordner..." value={newSubfolderName}
                              onChange={e => setNewSubfolderName(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter' && newSubfolderName) handleCreateFolder(newSubfolderName, currentFolder!); }}
                            />
                            {newSubfolderName && (
                              <button onClick={() => handleCreateFolder(newSubfolderName, currentFolder!)} className="p-1 bg-blue-600 text-white rounded"><Plus className="w-3.5 h-3.5" /></button>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}

                {/* Dokumente Liste (gefiltert nach Ordner) */}
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold text-slate-900">
                      {currentFolder ? `Dokumente in "${allFolders.find(f => f.key === currentFolder)?.label || currentFolder}"` : 'Alle Projekt-Dokumente'}
                    </h3>
                    <label className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg cursor-pointer hover:bg-brand-700 transition-colors">
                      <Upload className="w-4 h-4" />
                      <span className="text-sm">Hochladen</span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            if (currentFolder) {
                              // Direkt in aktuellen Ordner hochladen
                              setSelectedDocCategory(currentFolder);
                              setPendingDocFile(file);
                              setShowDocCategoryModal(true);
                            } else {
                              setPendingDocFile(file);
                              setShowDocCategoryModal(true);
                            }
                          }
                        }}
                      />
                    </label>
                  </div>

                  {(() => {
                    const filteredDocs = currentFolder 
                      ? (project.documents || []).filter((d: any) => d.category === currentFolder)
                      : (project.documents || []);
                    return filteredDocs.length === 0 ? (
                    <div 
                      className={`flex flex-col items-center justify-center h-48 text-slate-400 border-2 border-dashed rounded-lg transition-all cursor-pointer ${isDraggingDoc ? 'border-brand-500 bg-brand-50 text-brand-600' : 'border-slate-200 bg-slate-50 hover:border-brand-300 hover:bg-slate-100'}`}
                      onDragOver={(e) => { e.preventDefault(); setIsDraggingDoc(true); }}
                      onDragEnter={(e) => { e.preventDefault(); setIsDraggingDoc(true); }}
                      onDragLeave={(e) => { e.preventDefault(); setIsDraggingDoc(false); }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingDoc(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) {
                          setPendingDocFile(file);
                          setShowDocCategoryModal(true);
                        }
                      }}
                      onClick={() => document.getElementById('doc-upload-input')?.click()}
                    >
                      <Upload className={`w-10 h-10 mb-2 ${isDraggingDoc ? 'text-brand-500' : 'opacity-50'}`} />
                      <p className="font-medium">{isDraggingDoc ? 'Datei hier ablegen!' : 'Dokumente hierher ziehen'}</p>
                      <p className="text-xs mt-1">oder klicken zum Hochladen</p>
                      <input id="doc-upload-input" type="file" className="hidden" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png" onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) { setPendingDocFile(file); setShowDocCategoryModal(true); }
                      }} />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredDocs.map((doc: any) => (
                        <div key={doc.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100">
                          <div className="flex items-center gap-3">
                            <FileText className="w-5 h-5 text-slate-500" />
                            <div>
                              <p className="font-medium text-slate-900 text-sm">{doc.name}</p>
                              <div className="flex items-center gap-2">
                                <span className={`px-2 py-0.5 rounded text-xs ${
                                  doc.category === 'plaene' ? 'bg-cyan-100 text-cyan-700' :
                                  doc.category === 'baugenehmigungen' ? 'bg-purple-100 text-purple-700' :
                                  doc.category === 'kauf' ? 'bg-emerald-100 text-emerald-700' :
                                  doc.category === 'verkauf' ? 'bg-pink-100 text-pink-700' :
                                  'bg-slate-100 text-slate-600'
                                }`}>
                                  {doc.category === 'plaene' ? 'Pläne' :
                                   doc.category === 'baugenehmigungen' ? 'Baugenehmigung' :
                                   doc.category === 'kauf' ? 'Kauf' :
                                   doc.category === 'verkauf' ? 'Verkauf' : 'Sonstiges'}
                                </span>
                                <span className="text-xs text-slate-400">
                                  {new Date(doc.uploadedAt).toLocaleDateString('de-DE')}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => window.open(getUploadUrl(doc.fileUrl), '_blank')}
                              className="p-2 text-brand-600 hover:bg-brand-50 rounded-lg"
                              title="Öffnen"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                if (!confirm(`"${doc.name}" wirklich löschen?`)) return;
                                const updatedDocs = (project.documents || []).filter((d: any) => d.id !== doc.id);
                                if (onUpdateProject) {
                                  onUpdateProject({ ...project, documents: updatedDocs });
                                }
                              }}
                              className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                              title="Löschen"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                  })()}
                </div>

                {/* Info-Box */}
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-700">
                  <p className="font-medium mb-1">💡 Automatische Synchronisation</p>
                  <p>Zugewiesene Eingangs- und Ausgangsrechnungen, Angebote und Subangebote werden automatisch ins Dokumentenarchiv unter "Projekt-Akten" synchronisiert.</p>
                </div>
             </div>
        )}
        
        {/* BUDGET & CHARTS */}
        {activeTab === 'budget' && (
             <div className="animate-fade-in space-y-6">
                 {/* Budget Warning Banner */}
                 {(isOverBudget || isNearLimit) && (
                   <div className={`p-4 rounded-lg border flex items-center ${isOverBudget ? 'bg-red-50 border-red-200' : 'bg-orange-50 border-orange-200'}`}>
                     <AlertTriangle className={`w-5 h-5 mr-3 ${isOverBudget ? 'text-red-600' : 'text-orange-500'}`} />
                     <div>
                       <p className={`font-medium ${isOverBudget ? 'text-red-700' : 'text-orange-700'}`}>
                         {isOverBudget ? '⚠️ Budget überschritten!' : '⚠️ Budget fast erschöpft (≥90%)'}
                       </p>
                       <p className={`text-sm ${isOverBudget ? 'text-red-600' : 'text-orange-600'}`}>
                         {isOverBudget 
                           ? `Das Budget wurde um € ${Math.abs(calculatedRemaining).toLocaleString('de-DE')} überschritten.`
                           : `Nur noch € ${calculatedRemaining.toLocaleString('de-DE')} verfügbar.`
                         }
                       </p>
                     </div>
                   </div>
                 )}
                 
                 {/* Budget Control */}
                 <div className="p-6 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="flex justify-between items-center mb-4">
                        <p className="text-slate-600 font-medium">Gesamtbudget Verwaltung</p>
                        {!isEditingBudget ? (
                             <button onClick={() => setIsEditingBudget(true)} className="text-brand-600 hover:bg-brand-50 p-2 rounded-full transition-colors">
                                 <Edit className="w-4 h-4" />
                             </button>
                        ) : (
                             <div className="flex space-x-2">
                                 <button onClick={() => setIsEditingBudget(false)} className="p-2 text-slate-500 hover:bg-slate-200 rounded"><X className="w-4 h-4" /></button>
                                 <button onClick={handleUpdateBudget} className="p-2 text-green-600 hover:bg-green-100 rounded"><Save className="w-4 h-4" /></button>
                             </div>
                        )}
                    </div>
                    
                    <div className="mt-2 grid grid-cols-1 md:grid-cols-4 gap-4 text-left">
                        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                            <span className="text-xs text-slate-500 block mb-1">Geplant (Soll)</span>
                            {isEditingBudget ? (
                                <input 
                                    type="number" 
                                    className="w-full font-bold border-slate-300 rounded focus:ring-brand-500" 
                                    value={newBudgetTotal}
                                    onChange={e => setNewBudgetTotal(parseFloat(e.target.value))}
                                />
                            ) : (
                                <p className="font-bold text-2xl">€ {project.budgetTotal.toLocaleString()}</p>
                            )}
                        </div>
                        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                            <span className="text-xs text-slate-500 block mb-1">Verbraucht (ER gesamt)</span>
                            <p className={`font-bold text-2xl ${isOverBudget ? 'text-red-600' : isNearLimit ? 'text-orange-500' : 'text-brand-600'}`}>
                              € {calculatedBudgetUsed.toLocaleString()}
                            </p>
                            <span className="text-xs text-slate-400">{incomingInvoices.length} Rechnungen</span>
                        </div>
                        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                            <span className="text-xs text-slate-500 block mb-1">Davon bezahlt</span>
                            <p className="font-bold text-2xl text-green-600">
                              € {incomingInvoices.filter(inv => inv.status === 'Bezahlt').reduce((sum, inv) => sum + (inv.amount || 0), 0).toLocaleString()}
                            </p>
                            {incomingInvoices.filter(inv => inv.status !== 'Bezahlt').length > 0 && (
                              <span className="text-xs text-orange-500">€ {incomingInvoices.filter(inv => inv.status !== 'Bezahlt').reduce((sum, inv) => sum + (inv.amount || 0), 0).toLocaleString()} offen</span>
                            )}
                        </div>
                         <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                            <span className="text-xs text-slate-500 block mb-1">Verfügbar</span>
                            <p className={`font-bold text-2xl ${calculatedRemaining < 0 ? 'text-red-600' : 'text-green-600'}`}>
                                € {calculatedRemaining.toLocaleString()}
                            </p>
                            <span className={`text-xs ${isOverBudget ? 'text-red-500' : isNearLimit ? 'text-orange-500' : 'text-slate-400'}`}>
                              {usagePercent}% verbraucht
                            </span>
                        </div>
                    </div>
                    
                    {/* Progress Bar */}
                    <div className="mt-4">
                      <div className="h-4 bg-slate-200 rounded-full overflow-hidden">
                        <div 
                          className={`h-full transition-all ${isOverBudget ? 'bg-red-500' : isNearLimit ? 'bg-orange-500' : 'bg-brand-500'}`} 
                          style={{ width: `${Math.min(usagePercent, 100)}%` }}
                        ></div>
                      </div>
                      <div className="flex justify-between text-xs text-slate-500 mt-1">
                        <span>0%</span>
                        <span className={isNearLimit || isOverBudget ? 'text-orange-600 font-medium' : ''}>90%</span>
                        <span>100%</span>
                      </div>
                    </div>
                 </div>

                 {/* Subcontractor Costs Summary */}
                 {subOffersSummary && subOffersSummary.totalOffers > 0 && (
                   <div className="p-6 bg-purple-50 rounded-lg border border-purple-200">
                     <div className="flex justify-between items-center mb-4">
                       <p className="text-purple-700 font-medium flex items-center">
                         <Building2 className="w-4 h-4 mr-2" /> Subunternehmer-Kosten
                       </p>
                       <button 
                         onClick={() => setActiveTab('subcontractors')}
                         className="text-xs text-purple-600 hover:underline"
                       >
                         Details anzeigen →
                       </button>
                     </div>
                     <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                       <div className="bg-white p-3 rounded-lg border border-purple-200">
                         <span className="text-xs text-slate-500 block mb-1">Geplant (Alle Angebote)</span>
                         <p className="font-bold text-lg text-purple-700">€ {subOffersSummary.plannedBudget?.toLocaleString('de-DE')}</p>
                       </div>
                       <div className="bg-white p-3 rounded-lg border border-purple-200">
                         <span className="text-xs text-slate-500 block mb-1">Beauftragt</span>
                         <p className="font-bold text-lg">€ {subOffersSummary.totalCommissioned?.toLocaleString('de-DE')}</p>
                       </div>
                       <div className="bg-white p-3 rounded-lg border border-purple-200">
                         <span className="text-xs text-slate-500 block mb-1">Bezahlt</span>
                         <p className="font-bold text-lg text-green-600">€ {subOffersSummary.totalPaid?.toLocaleString('de-DE')}</p>
                       </div>
                       <div className="bg-white p-3 rounded-lg border border-purple-200">
                         <span className="text-xs text-slate-500 block mb-1">Noch offen</span>
                         <p className="font-bold text-lg text-orange-600">€ {subOffersSummary.totalOpen?.toLocaleString('de-DE')}</p>
                       </div>
                     </div>
                   </div>
                 )}

                 {/* Charts mit Legende und Drill-Down */}
                 <div className="space-y-6">
                     {/* PDF Export Button */}
                     <div className="flex justify-end">
                         <button 
                             onClick={handleBudgetPDFExport}
                             className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors text-sm font-medium"
                         >
                             <Printer className="w-4 h-4" />
                             Budgetverfolgung drucken
                         </button>
                     </div>

                     {!selectedCostCategory ? (
                         /* Hauptansicht: Alle Kategorien */
                         <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                             {/* Pie Chart mit Legende */}
                             <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
                                 <h3 className="text-sm font-bold text-slate-700 mb-4">Kostenverteilung nach Art</h3>
                                 <p className="text-xs text-slate-500 mb-4">Klicken Sie auf eine Kategorie für Details</p>
                                 <div className="h-64">
                                     <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={chartData}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={50}
                                                outerRadius={80}
                                                paddingAngle={3}
                                                dataKey="value"
                                                onClick={(data) => setSelectedCostCategory(data.name)}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                {chartData.map((entry, index) => (
                                                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                ))}
                                            </Pie>
                                            <Tooltip formatter={(value: number) => `€ ${value.toLocaleString('de-DE', {minimumFractionDigits: 2})}`} />
                                        </PieChart>
                                     </ResponsiveContainer>
                                 </div>
                                 {/* Legende */}
                                 <div className="mt-4 grid grid-cols-2 gap-2">
                                     {chartData.sort((a, b) => b.value - a.value).map((entry, index) => (
                                         <button
                                             key={entry.name}
                                             onClick={() => setSelectedCostCategory(entry.name)}
                                             className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-50 transition-colors text-left"
                                         >
                                             <div 
                                                 className="w-3 h-3 rounded-full flex-shrink-0" 
                                                 style={{ backgroundColor: COLORS[index % COLORS.length] }}
                                             />
                                             <div className="min-w-0 flex-1">
                                                 <div className="text-xs font-medium text-slate-700 truncate">{entry.name}</div>
                                                 <div className="text-xs text-slate-500">€ {entry.value.toLocaleString('de-DE')}</div>
                                             </div>
                                         </button>
                                     ))}
                                 </div>
                             </div>
                             
                             {/* Bar Chart */}
                             <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
                                <h3 className="text-sm font-bold text-slate-700 mb-4">Ausgaben pro Kategorie</h3>
                                <p className="text-xs text-slate-500 mb-4">Klicken Sie auf einen Balken für Details</p>
                                <div className="h-64">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart 
                                            data={chartData.sort((a, b) => b.value - a.value)} 
                                            layout="vertical" 
                                            margin={{top: 5, right: 30, left: 10, bottom: 5}}
                                            onClick={(data) => data?.activePayload?.[0]?.payload && setSelectedCostCategory(data.activePayload[0].payload.name)}
                                        >
                                            <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                            <XAxis type="number" tickFormatter={(v) => `€${(v/1000).toFixed(0)}k`} />
                                            <YAxis type="category" dataKey="name" width={100} tick={{fontSize: 11}} />
                                            <Tooltip 
                                                cursor={{fill: 'rgba(0,0,0,0.05)'}} 
                                                formatter={(value: number) => [`€ ${value.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, 'Betrag']} 
                                            />
                                            <Bar 
                                                dataKey="value" 
                                                radius={[0, 4, 4, 0]} 
                                                barSize={24}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                {chartData.sort((a, b) => b.value - a.value).map((entry, index) => (
                                                    <Cell key={`bar-${index}`} fill={COLORS[index % COLORS.length]} />
                                                ))}
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                                {/* Summe */}
                                <div className="mt-4 pt-4 border-t border-slate-200 flex justify-between items-center">
                                    <span className="text-sm text-slate-600">Gesamtkosten:</span>
                                    <span className="text-lg font-bold text-slate-900">
                                        € {chartData.reduce((sum, c) => sum + c.value, 0).toLocaleString('de-DE', {minimumFractionDigits: 2})}
                                    </span>
                                </div>
                             </div>
                         </div>
                     ) : (
                         /* Drill-Down Ansicht: Lieferanten in einer Kategorie */
                         <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
                             {/* Header mit Zurück-Button */}
                             <div className="flex items-center justify-between mb-6">
                                 <div>
                                     <button 
                                         onClick={() => setSelectedCostCategory(null)}
                                         className="text-sm text-brand-600 hover:text-brand-800 flex items-center gap-1 mb-2"
                                     >
                                         ← Zurück zur Übersicht
                                     </button>
                                     <h3 className="text-lg font-bold text-slate-900">{selectedCostCategory}</h3>
                                     <p className="text-sm text-slate-500">
                                         Gesamtkosten: <span className="font-semibold text-slate-700">€ {totalForCategory.toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                                         {' • '}{drillDownData.length} Lieferanten
                                     </p>
                                 </div>
                                 <button 
                                     onClick={() => handleCategoryPDFExport(selectedCostCategory)}
                                     className="flex items-center gap-2 px-3 py-2 bg-amber-100 text-amber-800 rounded-lg hover:bg-amber-200 transition-colors text-sm font-medium"
                                 >
                                     <Download className="w-4 h-4" />
                                     PDF Export
                                 </button>
                             </div>

                             <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                 {/* Lieferanten Pie Chart */}
                                 <div>
                                     <h4 className="text-sm font-medium text-slate-700 mb-4">Verteilung nach Lieferanten</h4>
                                     <div className="h-64">
                                         <ResponsiveContainer width="100%" height="100%">
                                            <PieChart>
                                                <Pie
                                                    data={drillDownData}
                                                    cx="50%"
                                                    cy="50%"
                                                    innerRadius={40}
                                                    outerRadius={70}
                                                    paddingAngle={3}
                                                    dataKey="value"
                                                >
                                                    {drillDownData.map((entry, index) => (
                                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                    ))}
                                                </Pie>
                                                <Tooltip formatter={(value: number) => `€ ${value.toLocaleString('de-DE', {minimumFractionDigits: 2})}`} />
                                            </PieChart>
                                         </ResponsiveContainer>
                                     </div>
                                 </div>

                                 {/* Lieferanten Liste */}
                                 <div>
                                     <h4 className="text-sm font-medium text-slate-700 mb-4">Aufschlüsselung</h4>
                                     <div className="space-y-2 max-h-72 overflow-y-auto">
                                         {drillDownData.map((supplier, index) => (
                                             <div 
                                                 key={supplier.name}
                                                 className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors"
                                             >
                                                 <div 
                                                     className="w-4 h-4 rounded-full flex-shrink-0" 
                                                     style={{ backgroundColor: COLORS[index % COLORS.length] }}
                                                 />
                                                 <div className="flex-1 min-w-0">
                                                     <div className="font-medium text-slate-900 truncate">{supplier.name}</div>
                                                     <div className="text-xs text-slate-500">{supplier.count} Rechnung(en)</div>
                                                 </div>
                                                 <div className="text-right">
                                                     <div className="font-semibold text-slate-900">€ {supplier.value.toLocaleString('de-DE', {minimumFractionDigits: 2})}</div>
                                                     <div className="text-xs text-slate-500">{Math.round((supplier.value / totalForCategory) * 100)}%</div>
                                                 </div>
                                             </div>
                                         ))}
                                     </div>
                                 </div>
                             </div>

                             {/* Rechnungsliste */}
                             <div className="mt-6 pt-6 border-t border-slate-200">
                                 <h4 className="text-sm font-medium text-slate-700 mb-4">Einzelne Rechnungen in dieser Kategorie</h4>
                                 <div className="overflow-x-auto">
                                     <table className="w-full text-sm">
                                         <thead>
                                             <tr className="bg-slate-100 text-slate-600">
                                                 <th className="px-3 py-2 text-left font-medium">Datum</th>
                                                 <th className="px-3 py-2 text-left font-medium">Referenz</th>
                                                 <th className="px-3 py-2 text-left font-medium">Lieferant</th>
                                                 <th className="px-3 py-2 text-right font-medium">Betrag</th>
                                                 <th className="px-3 py-2 text-center font-medium">Status</th>
                                             </tr>
                                         </thead>
                                         <tbody>
                                             {projectInvoices
                                                 .filter(inv => (inv.category || 'Sonstiges') === selectedCostCategory)
                                                 .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                                 .map((inv, idx) => (
                                                     <tr key={inv.id} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                                                         <td className="px-3 py-2">{inv.date ? new Date(inv.date).toLocaleDateString('de-DE') : '-'}</td>
                                                         <td className="px-3 py-2 font-mono text-xs">{inv.number || '-'}</td>
                                                         <td className="px-3 py-2">{inv.supplier || '-'}</td>
                                                         <td className="px-3 py-2 text-right font-medium">€ {inv.amount.toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                                                         <td className="px-3 py-2 text-center">
                                                             <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                                                 inv.status === 'Bezahlt' ? 'bg-green-100 text-green-800' :
                                                                 inv.status === 'Offen' ? 'bg-red-100 text-red-800' :
                                                                 'bg-amber-100 text-amber-800'
                                                             }`}>
                                                                 {inv.status}
                                                             </span>
                                                         </td>
                                                     </tr>
                                                 ))}
                                         </tbody>
                                     </table>
                                 </div>
                             </div>
                         </div>
                     )}
                 </div>
             </div>
        )}

        {/* SUBCONTRACTOR OFFERS TAB */}
        {activeTab === 'subcontractors' && (
            <div className="animate-fade-in space-y-6">
                {/* Summary Cards */}
                {subOffersSummary && (
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                      <p className="text-xs text-slate-500">Angebote gesamt</p>
                      <p className="text-xl font-bold">{subOffersSummary.totalOffers}</p>
                    </div>
                    <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                      <p className="text-xs text-blue-600">Geplant (alle Angebote)</p>
                      <p className="text-xl font-bold text-blue-700">€ {subOffersSummary.plannedBudget?.toLocaleString('de-DE')}</p>
                    </div>
                    <div className="bg-purple-50 p-4 rounded-lg border border-purple-200">
                      <p className="text-xs text-purple-600">Beauftragt</p>
                      <p className="text-xl font-bold text-purple-700">€ {subOffersSummary.totalCommissioned?.toLocaleString('de-DE')}</p>
                    </div>
                    <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                      <p className="text-xs text-green-600">Bezahlt</p>
                      <p className="text-xl font-bold text-green-700">€ {subOffersSummary.totalPaid?.toLocaleString('de-DE')}</p>
                    </div>
                    <div className="bg-orange-50 p-4 rounded-lg border border-orange-200">
                      <p className="text-xs text-orange-600">Offen</p>
                      <p className="text-xl font-bold text-orange-700">€ {subOffersSummary.totalOpen?.toLocaleString('de-DE')}</p>
                    </div>
                  </div>
                )}

                {/* Header with Add Button */}
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-lg font-semibold">Subunternehmer-Angebote</h3>
                    <p className="text-xs text-slate-500">Angebote von Subunternehmern verwalten und mit Rechnungen verknüpfen</p>
                  </div>
                  <button 
                    onClick={() => {
                      setEditingSubOffer(null);
                      setNewSubOffer({
                        projectId: project.id,
                        status: SubcontractorOfferStatus.OFFER,
                        offerDate: new Date().toISOString().split('T')[0],
                        category: categories[0] || 'Sonstiges'
                      });
                      setIsSubOfferModalOpen(true);
                    }}
                    className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 flex items-center"
                  >
                    <Plus className="w-4 h-4 mr-2" /> Angebot hinzufügen
                  </button>
                </div>

                {/* Offers List */}
                {subOffers.length === 0 ? (
                  <div className="text-center py-12 bg-slate-50 rounded-lg border-2 border-dashed border-slate-200">
                    <Building2 className="w-12 h-12 mx-auto text-slate-300 mb-3" />
                    <p className="text-slate-500">Noch keine Subunternehmer-Angebote</p>
                    <p className="text-xs text-slate-400 mt-1">Fügen Sie ein Angebot hinzu um Subunternehmer-Kosten zu verfolgen</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {subOffers.map((offer) => {
                      const parentOffer = projectOffers.find(o => o.id === offer.parentOfferId);
                      return (
                      <div 
                        key={offer.id} 
                        className={`bg-white rounded-lg border shadow-sm p-4 hover:shadow-md transition-shadow cursor-pointer ${
                          offer.budgetExceeded ? 'border-red-300 bg-red-50' : 'border-slate-200'
                        }`}
                        onClick={() => setSelectedSubOffer(selectedSubOffer?.id === offer.id ? null : offer)}
                      >
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              <h4 className="font-semibold text-slate-900">{offer.subcontractorName}</h4>
                              <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSubOfferStatusColor(offer.status as SubcontractorOfferStatus)}`}>
                                {offer.status}
                              </span>
                              {offer.budgetExceeded && (
                                <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-700 flex items-center">
                                  <AlertTriangle className="w-3 h-3 mr-1" /> Budget überschritten
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-slate-600 mb-2">{offer.description}</p>
                            <div className="flex gap-4 text-xs text-slate-500">
                              <span>📄 {offer.offerNumber || '-'}</span>
                              <span>📅 {offer.offerDate ? new Date(offer.offerDate).toLocaleDateString('de-DE') : '-'}</span>
                              <span>🏷️ {offer.category}</span>
                              {parentOffer && (
                                <span className="text-brand-600">🔗 {parentOffer.number}</span>
                              )}
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-slate-500">Angebotssumme</p>
                            <p className="text-lg font-bold text-slate-900">€ {offer.offerAmount?.toLocaleString('de-DE')}</p>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="mt-4">
                          <div className="flex justify-between text-xs text-slate-500 mb-1">
                            <span>Bezahlt: € {(offer.paidAmount || 0).toLocaleString('de-DE')}</span>
                            <span>Offen: € {(offer.openAmount || 0).toLocaleString('de-DE')}</span>
                          </div>
                          <div className="w-full bg-slate-200 rounded-full h-2">
                            <div 
                              className={`h-2 rounded-full transition-all ${
                                (offer.totalInvoiced || 0) > offer.offerAmount ? 'bg-red-500' : 'bg-green-500'
                              }`}
                              style={{ width: `${Math.min(100, ((offer.paidAmount || 0) / offer.offerAmount) * 100)}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-xs mt-1">
                            <span className="text-slate-500">
                              {offer.invoiceCount || 0} Rechnungen ({offer.paidInvoiceCount || 0} bezahlt)
                            </span>
                            {(offer.totalInvoiced || 0) > offer.offerAmount && (
                              <span className="text-red-600 font-medium">
                                +€ {((offer.totalInvoiced || 0) - offer.offerAmount).toLocaleString('de-DE')} über Budget
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Expanded Details */}
                        {selectedSubOffer?.id === offer.id && (
                          <div className="mt-4 pt-4 border-t border-slate-200">
                            <div className="flex gap-2 mb-4">
                              <button 
                                onClick={(e) => { e.stopPropagation(); openEditSubOffer(offer); }}
                                className="px-3 py-1.5 text-xs bg-slate-100 text-slate-700 rounded hover:bg-slate-200 flex items-center"
                              >
                                <Edit className="w-3 h-3 mr-1" /> Bearbeiten
                              </button>
                              {offer.fileUrl && (
                                <a 
                                  href={getUploadUrl(offer.fileUrl)} 
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-3 py-1.5 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200 flex items-center"
                                >
                                  <Eye className="w-3 h-3 mr-1" /> Angebot ansehen
                                </a>
                              )}
                              <button 
                                onClick={(e) => { e.stopPropagation(); checkSubOfferBudget(offer); }}
                                className="px-3 py-1.5 text-xs bg-orange-100 text-orange-700 rounded hover:bg-orange-200 flex items-center"
                              >
                                <AlertCircle className="w-3 h-3 mr-1" /> Budget prüfen
                              </button>
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleDeleteSubOffer(offer.id); }}
                                className="px-3 py-1.5 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200 flex items-center"
                              >
                                <Trash2 className="w-3 h-3 mr-1" /> Löschen
                              </button>
                            </div>

                            {/* Linked Invoices */}
                            {offer.linkedInvoiceIds && offer.linkedInvoiceIds.length > 0 && (
                              <div className="mt-4">
                                <p className="text-xs font-medium text-slate-700 mb-2 flex items-center">
                                  <Receipt className="w-3.5 h-3.5 mr-1.5" />
                                  Verknüpfte Eingangsrechnungen ({offer.linkedInvoiceIds.length}):
                                </p>
                                <div className="space-y-2">
                                  {offer.linkedInvoiceIds.map(invId => {
                                    const inv = allInvoices.find(i => i.id === invId) || projectInvoices.find(i => i.id === invId);
                                    if (!inv) return null;
                                    const isPaid = inv.status === 'Bezahlt';
                                    const paidDate = inv.paidDate || inv.paymentHistory?.[inv.paymentHistory.length - 1]?.date;
                                    
                                    return (
                                      <div key={invId} className={`flex justify-between items-center text-xs p-3 rounded-lg border ${
                                        isPaid ? 'bg-green-50 border-green-200' : 'bg-orange-50 border-orange-200'
                                      }`}>
                                        <div>
                                          <p className="font-medium text-slate-800">{inv.number}</p>
                                          <p className="text-slate-600">{inv.supplier}</p>
                                          <p className="text-slate-500">{new Date(inv.date).toLocaleDateString('de-DE')}</p>
                                        </div>
                                        <div className="text-right">
                                          <p className="font-bold text-slate-900">€ {inv.amount?.toLocaleString('de-DE')}</p>
                                          {isPaid ? (
                                            <p className="text-green-600 flex items-center justify-end">
                                              <CheckCircle className="w-3 h-3 mr-1" />
                                              Bezahlt {paidDate ? new Date(paidDate).toLocaleDateString('de-DE') : ''}
                                            </p>
                                          ) : (
                                            <p className="text-orange-600 flex items-center justify-end">
                                              <Clock className="w-3 h-3 mr-1" />
                                              Offen
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                
                                {/* Summary */}
                                <div className="mt-3 p-2 bg-slate-100 rounded-lg text-xs flex justify-between">
                                  <span>
                                    <span className="text-green-600 font-medium">
                                      {offer.linkedInvoiceIds.filter(id => {
                                        const inv = allInvoices.find(i => i.id === id) || projectInvoices.find(i => i.id === id);
                                        return inv?.status === 'Bezahlt';
                                      }).length} bezahlt
                                    </span>
                                    {' / '}
                                    <span className="text-orange-600 font-medium">
                                      {offer.linkedInvoiceIds.filter(id => {
                                        const inv = allInvoices.find(i => i.id === id) || projectInvoices.find(i => i.id === id);
                                        return inv?.status !== 'Bezahlt';
                                      }).length} offen
                                    </span>
                                  </span>
                                  <span className="font-medium">
                                    Gesamt: € {offer.linkedInvoiceIds.reduce((sum, id) => {
                                      const inv = allInvoices.find(i => i.id === id) || projectInvoices.find(i => i.id === id);
                                      return sum + (inv?.amount || 0);
                                    }, 0).toLocaleString('de-DE')}
                                  </span>
                                </div>
                              </div>
                            )}

                            {(!offer.linkedInvoiceIds || offer.linkedInvoiceIds.length === 0) && (
                              <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-dashed border-slate-300 text-center">
                                <p className="text-xs text-slate-500">
                                  Noch keine Rechnungen zugeordnet.
                                </p>
                                <p className="text-xs text-slate-400 mt-1">
                                  Weisen Sie in Eingangsrechnungen diesem SUB-Angebot Rechnungen zu.
                                </p>
                              </div>
                            )}

                            {offer.notes && (
                              <div className="mt-3 p-3 bg-yellow-50 rounded text-xs text-yellow-800">
                                <strong>Notizen:</strong> {offer.notes}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                    })}
                  </div>
                )}

                {/* Add/Edit Modal */}
                {isSubOfferModalOpen && (
                  <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                      <div className="p-6 border-b border-slate-200">
                        <div className="flex justify-between items-center">
                          <h3 className="text-lg font-semibold">
                            {editingSubOffer ? 'Angebot bearbeiten' : 'Neues Subunternehmer-Angebot'}
                          </h3>
                          <button onClick={() => setIsSubOfferModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                            <X className="w-5 h-5" />
                          </button>
                        </div>
                      </div>

                      <div className="p-6 space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* Kontakt-Dropdown */}
                          <div className="col-span-2">
                            <label className="block text-sm font-medium text-slate-700 mb-1">
                              Aus Kontakten übernehmen 
                              <span className="text-xs text-slate-400 ml-2">({localContacts.length} Kontakte geladen)</span>
                            </label>
                            <select
                              className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                              value=""
                              onChange={e => {
                                const contact = localContacts.find(c => c.id === e.target.value);
                                if (contact) {
                                  setNewSubOffer({
                                    ...newSubOffer,
                                    subcontractorName: contact.companyName || contact.company || `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'Unbekannt',
                                    subcontractorEmail: contact.email || '',
                                    subcontractorPhone: contact.phone || '',
                                    subcontractorContactId: contact.id
                                  });
                                }
                              }}
                            >
                              <option value="">-- Lieferant auswählen --</option>
                              {/* Nur Lieferanten anzeigen */}
                              {localContacts
                                .filter(c => c.type === 'supplier' || c.type === 'both')
                                .map(contact => (
                                  <option key={contact.id} value={contact.id}>
                                    🏭 {contact.companyName || contact.company || `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || contact.id}
                                  </option>
                                ))
                              }
                              {/* Falls keine Lieferanten, alle Kontakte als Fallback */}
                              {localContacts.filter(c => c.type === 'supplier' || c.type === 'both').length === 0 && 
                                localContacts.length > 0 && (
                                  <>
                                    <option disabled>── Keine Lieferanten gefunden ──</option>
                                    {localContacts.map(contact => (
                                      <option key={contact.id} value={contact.id}>
                                        {contact.type === 'customer' ? '👤' : '🏭'} {contact.companyName || contact.company || `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || contact.id}
                                      </option>
                                    ))}
                                  </>
                                )
                              }
                            </select>
                          </div>

                          <div className="col-span-2">
                            <label className="block text-sm font-medium text-slate-700 mb-1">Subunternehmer Name *</label>
                            <input
                              type="text"
                              value={newSubOffer.subcontractorName || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, subcontractorName: e.target.value})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                              placeholder="z.B. Elektro Müller GmbH"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">E-Mail</label>
                            <input
                              type="email"
                              value={newSubOffer.subcontractorEmail || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, subcontractorEmail: e.target.value})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Telefon</label>
                            <input
                              type="text"
                              value={newSubOffer.subcontractorPhone || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, subcontractorPhone: e.target.value})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Angebotsnummer</label>
                            <input
                              type="text"
                              value={newSubOffer.offerNumber || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, offerNumber: e.target.value})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Angebotsdatum</label>
                            <input
                              type="date"
                              value={newSubOffer.offerDate || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, offerDate: e.target.value})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            />
                          </div>

                          <div className="col-span-2">
                            <label className="block text-sm font-medium text-slate-700 mb-1">Beschreibung *</label>
                            <input
                              type="text"
                              value={newSubOffer.description || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, description: e.target.value})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                              placeholder="z.B. Elektroinstallation Erdgeschoss"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Kategorie</label>
                            <select
                              value={newSubOffer.category || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, category: e.target.value})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            >
                              {categories.map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                              ))}
                            </select>
                          </div>

                          {/* Zuweisung zu einem Angebot des Projekts */}
                          {projectOffers.length > 0 && (
                            <div>
                              <label className="block text-sm font-medium text-slate-700 mb-1">Zugehöriges Angebot</label>
                              <select
                                value={newSubOffer.parentOfferId || ''}
                                onChange={e => setNewSubOffer({...newSubOffer, parentOfferId: e.target.value || undefined})}
                                className="w-full border border-slate-300 rounded-lg px-3 py-2"
                              >
                                <option value="">-- Kein Angebot zugewiesen --</option>
                                {projectOffers.map(offer => (
                                  <option key={offer.id} value={offer.id}>
                                    {offer.number} - {offer.customerName} (€ {(offer.grossAmount || 0).toLocaleString('de-DE')})
                                  </option>
                                ))}
                              </select>
                              <p className="text-xs text-slate-500 mt-1">Optional: Ordne dieses SUB-Angebot einem eigenen Angebot zu</p>
                            </div>
                          )}

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                            <select
                              value={newSubOffer.status || SubcontractorOfferStatus.OFFER}
                              onChange={e => setNewSubOffer({...newSubOffer, status: e.target.value as SubcontractorOfferStatus})}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            >
                              {Object.values(SubcontractorOfferStatus).map(s => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Angebotssumme (Netto) *</label>
                            <input
                              type="number"
                              step="0.01"
                              value={newSubOffer.netAmount || ''}
                              onChange={e => {
                                const netAmount = parseFloat(e.target.value) || 0;
                                const taxRate = newSubOffer.taxRate || 20;
                                const taxAmount = netAmount * (taxRate / 100);
                                const offerAmount = netAmount + taxAmount;
                                setNewSubOffer({...newSubOffer, netAmount, taxAmount, offerAmount});
                              }}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                              placeholder="0.00"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">MwSt-Satz (%)</label>
                            <input
                              type="number"
                              value={newSubOffer.taxRate || 20}
                              onChange={e => {
                                const taxRate = parseFloat(e.target.value) || 20;
                                const netAmount = newSubOffer.netAmount || 0;
                                const taxAmount = netAmount * (taxRate / 100);
                                const offerAmount = netAmount + taxAmount;
                                setNewSubOffer({...newSubOffer, taxRate, taxAmount, offerAmount});
                              }}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            />
                          </div>

                          {/* Berechnete Werte anzeigen */}
                          <div className="col-span-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                            <div className="grid grid-cols-3 gap-4 text-sm">
                              <div>
                                <span className="text-slate-500">Netto:</span>
                                <span className="ml-2 font-medium">€ {(newSubOffer.netAmount || 0).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                              </div>
                              <div>
                                <span className="text-slate-500">MwSt ({newSubOffer.taxRate || 20}%):</span>
                                <span className="ml-2 font-medium">€ {(newSubOffer.taxAmount || 0).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                              </div>
                              <div>
                                <span className="text-slate-500">Brutto:</span>
                                <span className="ml-2 font-bold text-brand-600">€ {(newSubOffer.offerAmount || 0).toLocaleString('de-DE', {minimumFractionDigits: 2})}</span>
                              </div>
                            </div>
                          </div>

                          <div className="col-span-2">
                            <label className="block text-sm font-medium text-slate-700 mb-1">Angebot PDF hochladen</label>
                            <div
                              className={`border-2 border-dashed rounded-lg p-4 text-center transition-all cursor-pointer ${isDraggingSubOffer ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-400 hover:bg-slate-50'}`}
                              onDragOver={(e) => { e.preventDefault(); setIsDraggingSubOffer(true); }}
                              onDragEnter={(e) => { e.preventDefault(); setIsDraggingSubOffer(true); }}
                              onDragLeave={(e) => { e.preventDefault(); setIsDraggingSubOffer(false); }}
                              onDrop={(e) => {
                                e.preventDefault();
                                setIsDraggingSubOffer(false);
                                const file = e.dataTransfer.files?.[0];
                                if (file) setSubOfferFile(file);
                              }}
                              onClick={() => document.getElementById('suboffer-file-input')?.click()}
                            >
                              {subOfferFile ? (
                                <div className="flex items-center justify-center gap-3">
                                  <FileText className="w-6 h-6 text-brand-600" />
                                  <span className="font-medium text-slate-900">{subOfferFile.name}</span>
                                  <button onClick={(e) => { e.stopPropagation(); setSubOfferFile(null); }} className="p-1 hover:bg-slate-200 rounded"><X className="w-4 h-4" /></button>
                                </div>
                              ) : (
                                <>
                                  <Upload className={`w-6 h-6 mx-auto mb-1 ${isDraggingSubOffer ? 'text-brand-500' : 'text-slate-400'}`} />
                                  <p className={`text-sm ${isDraggingSubOffer ? 'text-brand-600 font-medium' : 'text-slate-500'}`}>
                                    {isDraggingSubOffer ? 'Datei hier ablegen!' : 'PDF hierher ziehen oder klicken'}
                                  </p>
                                </>
                              )}
                              <input id="suboffer-file-input" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={e => setSubOfferFile(e.target.files?.[0] || null)} className="hidden" />
                            </div>
                            {editingSubOffer?.fileUrl && !subOfferFile && (
                              <p className="text-xs text-slate-500 mt-1">
                                Aktuell: <a href={getUploadUrl(editingSubOffer.fileUrl)} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline">Datei ansehen</a>
                              </p>
                            )}
                          </div>

                          <div className="col-span-2">
                            <label className="block text-sm font-medium text-slate-700 mb-1">Notizen</label>
                            <textarea
                              value={newSubOffer.notes || ''}
                              onChange={e => setNewSubOffer({...newSubOffer, notes: e.target.value})}
                              rows={3}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                              placeholder="Zusätzliche Informationen..."
                            />
                          </div>
                        </div>
                      </div>

                      <div className="p-6 border-t border-slate-200 flex justify-end gap-3">
                        <button
                          onClick={() => setIsSubOfferModalOpen(false)}
                          className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                        >
                          Abbrechen
                        </button>
                        <button
                          onClick={handleSaveSubOffer}
                          disabled={!newSubOffer.subcontractorName || !newSubOffer.offerAmount}
                          className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
                        >
                          {editingSubOffer ? 'Speichern' : 'Angebot erstellen'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
            </div>
        )}

        {/* BAUTAGEBUCH TAB */}
        {activeTab === 'diary' && (
            <div className="animate-fade-in">
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h3 className="text-lg font-semibold">Bautagebuch</h3>
                        <p className="text-xs text-slate-500">Tägliche Dokumentation des Baufortschritts</p>
                    </div>
                    <button onClick={() => { setIsDiaryModalOpen(true); fetchWeather(newDiaryEntry.date || new Date().toISOString().split('T')[0]); }} className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 shadow-sm flex items-center">
                        <Plus className="w-4 h-4 mr-2" /> Eintrag erstellen
                    </button>
                </div>

                <div className="space-y-5">
                    {(!project.diaryEntries || project.diaryEntries.length === 0) ? (
                        <div className="text-center py-12 bg-slate-50 rounded-lg border border-dashed border-slate-200 text-slate-400">
                            <FileText className="w-10 h-10 mx-auto mb-2 opacity-50" />
                            Keine Tagebucheinträge vorhanden.
                        </div>
                    ) : (
                        [...project.diaryEntries].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(entry => {
                          const weatherSvgIcon = (emojiOrCode?: string, weatherCode?: number) => {
                            const e = emojiOrCode || '';
                            const c = weatherCode ?? -1;
                            if (e.includes('\u2600') || e.includes('\uD83D\uDD06') || (c >= 0 && c <= 1)) return (
                              <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0"><circle cx="16" cy="16" r="6" fill="#475569"/><g stroke="#475569" strokeWidth="2.2" strokeLinecap="round"><line x1="16" y1="3" x2="16" y2="6"/><line x1="16" y1="26" x2="16" y2="29"/><line x1="3" y1="16" x2="6" y2="16"/><line x1="26" y1="16" x2="29" y2="16"/><line x1="6.8" y1="6.8" x2="8.9" y2="8.9"/><line x1="23.1" y1="23.1" x2="25.2" y2="25.2"/><line x1="6.8" y1="25.2" x2="8.9" y2="23.1"/><line x1="23.1" y1="8.9" x2="25.2" y2="6.8"/></g></svg>
                            );
                            if (e.includes('\uD83C\uDF24') || e.includes('\u26C5') || (c >= 2 && c <= 3)) return (
                              <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0"><circle cx="13" cy="11" r="5" fill="#475569"/><g stroke="#475569" strokeWidth="2" strokeLinecap="round"><line x1="13" y1="1.5" x2="13" y2="4"/><line x1="4.5" y1="11" x2="2" y2="11"/><line x1="7.3" y1="5.3" x2="5.5" y2="3.5"/><line x1="18.7" y1="5.3" x2="20.5" y2="3.5"/></g><path d="M10 26h15a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 10 19V26z" fill="#475569"/></svg>
                            );
                            if (e.includes('\uD83C\uDF2B') || (c >= 45 && c <= 48)) return (
                              <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0"><g stroke="#475569" strokeWidth="2.2" strokeLinecap="round"><line x1="5" y1="10" x2="27" y2="10"/><line x1="3" y1="15" x2="29" y2="15"/><line x1="6" y1="20" x2="26" y2="20"/><line x1="8" y1="25" x2="24" y2="25"/></g></svg>
                            );
                            if (e.includes('\u2744') || e.includes('\uD83C\uDF28') || (c >= 71 && c <= 77)) return (
                              <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0"><path d="M8 19h16a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 8 12V19z" fill="#475569"/><circle cx="11" cy="23.5" r="1.2" fill="#475569"/><circle cx="16" cy="23" r="1.2" fill="#475569"/><circle cx="21" cy="24" r="1.2" fill="#475569"/><circle cx="13.5" cy="26.5" r="1.2" fill="#475569"/><circle cx="18.5" cy="27" r="1.2" fill="#475569"/></svg>
                            );
                            if (e.includes('\uD83C\uDF27') || e.includes('\uD83C\uDF26') || (c >= 51 && c <= 82)) return (
                              <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0"><path d="M8 19h16a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 8 12V19z" fill="#475569"/><g stroke="#475569" strokeWidth="1.8" strokeLinecap="round"><line x1="11" y1="22" x2="10" y2="26"/><line x1="16" y1="22" x2="15" y2="26"/><line x1="21" y1="22" x2="20" y2="26"/></g></svg>
                            );
                            if (e.includes('\u26C8') || c >= 95) return (
                              <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0"><path d="M8 17h16a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 8 10V17z" fill="#475569"/><polygon points="17,18.5 13,24 15.5,24 14,28.5 20,22 17.5,22 19,18.5" fill="#475569"/></svg>
                            );
                            return (
                              <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0"><path d="M8 24h16a5 5 0 0 0 .5-9.97 6.5 6.5 0 0 0-12.38-1.5A4 4 0 0 0 8 16.5V24z" fill="#475569"/></svg>
                            );
                          };
                          
                          const d = new Date(entry.date + 'T12:00:00');
                          const dayNum = d.getDate();
                          const monthShort = d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '');
                          const weekday = d.toLocaleDateString('de-DE', { weekday: 'long' });
                          const fullDate = d.toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' });
                          
                          return (
                            <div key={entry.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden hover:shadow-lg transition-shadow">
                              {/* Frost Header: Datum-Chip + Personal */}
                              <div className="flex items-center justify-between px-5 py-4">
                                <div className="flex items-center gap-4">
                                  <div className="w-[52px] h-[52px] rounded-xl flex flex-col items-center justify-center flex-shrink-0" style={{background: 'linear-gradient(135deg, #1a2332, #263548)'}}>
                                    <span className="text-[20px] font-bold text-white leading-none">{dayNum}</span>
                                    <span className="text-[9px] font-semibold uppercase tracking-wider mt-0.5" style={{color: '#7ec8f0'}}>{monthShort}</span>
                                  </div>
                                  <div>
                                    <div className="text-sm font-semibold text-slate-800">{weekday}</div>
                                    <div className="text-[11px] text-slate-400 mt-0.5">{fullDate}</div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md bg-slate-50 border border-slate-100 text-slate-500">
                                    <svg width="13" height="13" viewBox="0 0 32 32"><circle cx="11" cy="9" r="4" fill="#64748b"/><path d="M3 27v-3a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v3" fill="#64748b"/><circle cx="22" cy="10" r="3" fill="#64748b"/><path d="M22 16c2.76 0 5 2.24 5 5v3h-6" fill="#64748b"/></svg>
                                    Personal: <strong className="text-slate-800">{entry.staffCount}</strong>
                                  </div>
                                  <button onClick={() => { setNewDiaryEntry({ ...entry }); setEditingDiaryId(entry.id); setIsDiaryModalOpen(true); if (!entry.weatherData) fetchWeather(entry.date); }} className="p-1.5 text-slate-300 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition-colors" title="Bearbeiten">
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                  <button onClick={() => { if (!confirm('Eintrag wirklich löschen?')) return; const updated = (project.diaryEntries || []).filter(e => e.id !== entry.id); if (onUpdateProject) onUpdateProject({ ...project, diaryEntries: updated }); }} className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="Löschen">
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Frost Wetter-Leiste — immer sichtbar */}
                              <div className="grid grid-cols-3 border-t border-b border-slate-100 relative" style={{background: 'linear-gradient(180deg, #f6f9fc, #f0f5fa)'}}>
                                <div className="absolute top-0 left-5 right-5 h-[2px] rounded-b-sm" style={{background: entry.weatherData ? 'linear-gradient(90deg, #4b8ce8, #7ec8f0, #a5e0f7)' : 'linear-gradient(90deg, #e2e8f0, #cbd5e1, #e2e8f0)'}}/>
                                {(['morning', 'noon', 'evening'] as const).map((slot, si) => {
                                  const wd = entry.weatherData?.[slot];
                                  const labels = { morning: 'Morgen', noon: 'Mittag', evening: 'Abend' };
                                  const times = { morning: '08:00', noon: '13:00', evening: '18:00' };
                                  return (
                                    <div key={slot} className={`flex items-center gap-3 px-5 py-3.5 relative ${si < 2 ? 'border-r border-slate-200/50' : ''}`}>
                                      <div className="min-w-[40px]">
                                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{labels[slot]}</div>
                                        <div className="text-[9px] text-slate-400 mt-px">{wd?.time || times[slot]}</div>
                                      </div>
                                      {wd ? weatherSvgIcon(wd?.icon, wd?.weatherCode) : (
                                        <svg width="28" height="28" viewBox="0 0 32 32" className="flex-shrink-0 opacity-20"><path d="M8 24h16a5 5 0 0 0 .5-9.97 6.5 6.5 0 0 0-12.38-1.5A4 4 0 0 0 8 16.5V24z" fill="#94a3b8"/></svg>
                                      )}
                                      <div>
                                        <div className="text-lg font-bold tracking-tight leading-none" style={{color: wd ? '#1e293b' : '#cbd5e1'}}>{wd?.temp != null ? wd.temp : '–'}<span className="text-[13px] font-medium" style={{color: wd ? '#94a3b8' : '#e2e8f0'}}>°C</span></div>
                                        <div className="text-[10px] mt-0.5" style={{color: wd ? '#64748b' : '#cbd5e1'}}>{wd?.code || 'Keine Daten'}</div>
                                      </div>
                                    </div>
                                  );
                                })}
                                {!entry.weatherData && (project.city || project.zipCode || project.address) && (
                                  <button 
                                    onClick={async (ev) => {
                                      ev.stopPropagation();
                                      const btn = ev.currentTarget;
                                      btn.disabled = true;
                                      btn.innerHTML = '⏳';
                                      try {
                                        let city = project.city || '';
                                        let zipCode = project.zipCode || '';
                                        if (!city && project.address) {
                                          const parts = project.address.split(',').map((p: string) => p.trim());
                                          for (const part of parts) {
                                            if (/^\d{4,5}$/.test(part)) zipCode = part;
                                            else if (part.length > 1 && !/\d/.test(part.charAt(0))) city = city || part;
                                          }
                                        }
                                        const params = new URLSearchParams({ date: entry.date });
                                        if (zipCode) params.set('zipCode', zipCode);
                                        if (city) params.set('city', city);
                                        const res = await authFetch(appendPrefix(`${getApiUrl()}/weather?${params.toString()}`));
                                        if (res.ok) {
                                          const data = await res.json();
                                          if (data.weather) {
                                            const updated = { ...entry, weatherData: data.weather };
                                            const updatedEntries = (project.diaryEntries || []).map((e: any) => e.id === entry.id ? updated : e);
                                            onUpdateProject({ ...project, diaryEntries: updatedEntries });
                                          }
                                        }
                                      } catch (err) { console.error(err); }
                                      btn.disabled = false;
                                      btn.innerHTML = '🌤️';
                                    }}
                                    className="absolute top-2 right-3 text-sm opacity-40 hover:opacity-100 transition-opacity"
                                    title="Wetter nachladen"
                                  >
                                    🌤️
                                  </button>
                                )}
                              </div>

                              {/* Inhalt */}
                              <div className="px-5 py-4">
                                <p className="text-[13.5px] leading-relaxed text-slate-600 whitespace-pre-line">{entry.content}</p>
                              </div>

                              {/* Bilder */}
                              {entry.images && entry.images.length > 0 && (
                                <div className="flex gap-2 px-5 pb-4 overflow-x-auto">
                                  {entry.images.map((img, idx) => (
                                    <img key={idx} src={img} alt="Doku" className="h-[72px] w-[110px] object-cover rounded-lg border border-slate-100 hover:scale-105 transition-transform" />
                                  ))}
                                </div>
                              )}

                              {/* Frost Footer */}
                              <div className="flex justify-between items-center px-5 py-2.5 bg-slate-50/50 border-t border-slate-100">
                                <span className="text-[11px] text-slate-400">Erstellt von <strong className="text-slate-500 font-medium">{entry.author}</strong></span>
                              </div>
                            </div>
                          );
                        })
                    )}
                </div>
            </div>
        )}
      </div>

      {/* Simple Task Modal */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm rounded-xl">
             <div className="bg-white p-6 rounded-lg shadow-xl w-96">
                 <h3 className="font-bold mb-4">Neue Aufgabe für {project.name}</h3>
                 <input 
                    autoFocus
                    type="text" 
                    placeholder="Was ist zu tun?" 
                    className="w-full border border-slate-300 rounded p-2 mb-4"
                    value={newTaskTitle}
                    onChange={e => setNewTaskTitle(e.target.value)}
                 />
                 <div className="flex justify-end space-x-2">
                     <button onClick={() => setIsTaskModalOpen(false)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Abbrechen</button>
                     <button onClick={handleSaveTask} className="px-4 py-2 text-sm bg-brand-600 text-white rounded hover:bg-brand-700">Speichern</button>
                 </div>
             </div>
        </div>
      )}

      {/* DIARY MODAL */}
      {isDiaryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden">
              {/* ... Same content ... */}
              <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                 <h3 className="font-bold text-slate-800">{editingDiaryId ? 'Eintrag bearbeiten' : 'Neuer Bautagebuch-Eintrag'}</h3>
                 <button onClick={() => { setIsDiaryModalOpen(false); setEditingDiaryId(null); }}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <div className="p-6 space-y-4">
                 {/* ... Form fields ... */}
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Datum</label>
                        <input type="date" className="w-full rounded-lg border-slate-300" value={newDiaryEntry.date} onChange={e => { setNewDiaryEntry({...newDiaryEntry, date: e.target.value}); fetchWeather(e.target.value); }} />
                    </div>
                    <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-500 mb-1">
                          Wetter {weatherLoading && <span className="text-brand-500 animate-pulse ml-1">wird geladen...</span>}
                        </label>
                        {newDiaryEntry.weatherData ? (
                          <div className="grid grid-cols-3 gap-2">
                            {(['morning', 'noon', 'evening'] as const).map((slot) => {
                              const wd = (newDiaryEntry.weatherData as any)?.[slot];
                              const labels = { morning: 'Morgen', noon: 'Mittag', evening: 'Abend' };
                              return (
                                <div key={slot} className="bg-slate-50 rounded-lg p-2.5 text-center border border-slate-200">
                                  <p className="text-[10px] text-slate-400 font-medium">{labels[slot]} ({wd?.time})</p>
                                  <p className="text-lg">{wd?.icon || '❓'}</p>
                                  <p className="text-sm font-bold text-slate-800">{wd?.temp != null ? `${wd.temp}°C` : '-'}</p>
                                  <p className="text-[10px] text-slate-500">{wd?.code || ''}</p>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <select className="w-full rounded-lg border-slate-300 text-sm" value={newDiaryEntry.weather} onChange={e => setNewDiaryEntry({...newDiaryEntry, weather: e.target.value})}>
                              <option value="">Wetter wählen...</option>
                              <option>Klar</option><option>Bewölkt</option><option>Regen</option><option>Schnee</option><option>Sturm</option><option>Nebel</option>
                            </select>
                            <input type="text" className="w-full rounded-lg border-slate-300 text-sm" placeholder="z.B. 5°C" value={newDiaryEntry.temperature} onChange={e => setNewDiaryEntry({...newDiaryEntry, temperature: e.target.value})} />
                          </div>
                        )}
                        {!newDiaryEntry.weatherData && (project.city || project.zipCode) && (
                          <button onClick={() => newDiaryEntry.date && fetchWeather(newDiaryEntry.date)} className="text-xs text-brand-600 hover:underline mt-1">
                            🌤️ Wetter automatisch laden
                          </button>
                        )}
                    </div>
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Personalstärke (Anzahl)</label>
                    <input type="number" className="w-full rounded-lg border-slate-300" value={newDiaryEntry.staffCount} onChange={e => setNewDiaryEntry({...newDiaryEntry, staffCount: parseInt(e.target.value)})} />
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Tagesbericht / Vorkommnisse</label>
                    <textarea className="w-full rounded-lg border-slate-300 h-32" placeholder="Was wurde heute erledigt? Gab es Probleme?" value={newDiaryEntry.content} onChange={e => setNewDiaryEntry({...newDiaryEntry, content: e.target.value})}></textarea>
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Fotos hinzufügen</label>
                    <div className="flex items-center space-x-2">
                        <label className="cursor-pointer bg-slate-100 border border-slate-200 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-200 flex items-center">
                            <Camera className="w-4 h-4 mr-2" /> Foto hochladen
                            <input type="file" className="hidden" accept="image/*" onChange={handleImageUpload} />
                        </label>
                        <span className="text-xs text-slate-400">{newDiaryEntry.images?.length || 0} Bilder ausgewählt</span>
                    </div>
                 </div>
                 <div className="flex justify-end pt-4 border-t">
                     <button onClick={handleAddDiaryEntry} className="bg-slate-900 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-slate-800">Eintrag Speichern</button>
                 </div>
              </div>
           </div>
        </div>
      )}

      {/* ARCHIVE CONFIRM MODAL DETAIL VIEW */}
      {showArchiveConfirm && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
                  <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Archive className="w-6 h-6 text-orange-600" />
                  </div>
                  <h3 className="font-bold text-lg text-slate-800 mb-2">Projekt archivieren?</h3>
                  <p className="text-sm text-slate-600 mb-6">
                      Möchten Sie das Projekt <strong>{project.name}</strong> wirklich ins Archiv verschieben? Es wird aus der aktiven Liste entfernt.
                  </p>
                  <div className="flex space-x-3 justify-center">
                      <button onClick={() => setShowArchiveConfirm(false)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium">Abbrechen</button>
                      <button onClick={confirmArchive} className="px-6 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-lg text-sm font-bold shadow-md">Archivieren</button>
                  </div>
              </div>
          </div>
      )}

      {/* PRINT PREVIEW MODAL */}
      {isPrintPreviewOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm animate-fade-in overflow-y-auto">
              <div className="relative w-full max-w-[210mm] bg-white shadow-2xl min-h-[297mm] flex flex-col print:shadow-none" style={{ fontFamily: "'Inter', 'Segoe UI', sans-serif" }}>
                  <button onClick={() => setIsPrintPreviewOpen(false)} className="absolute top-4 right-4 bg-slate-900 text-white p-2 rounded-full hover:bg-slate-700 print:hidden shadow-lg z-10"><X className="w-6 h-6" /></button>
                  <button onClick={() => window.print()} className="absolute top-4 right-16 bg-brand-600 text-white p-2 rounded-full hover:bg-brand-700 print:hidden shadow-lg z-10"><Printer className="w-6 h-6" /></button>
                  
                  {/* Frost Header */}
                  <div className="px-10 pt-8 pb-6" style={{ borderBottom: '3px solid #3b82f6' }}>
                    <div className="flex justify-between items-start">
                      <div>
                        <h1 className="text-2xl font-bold text-slate-800 tracking-tight">BAUTAGEBUCH</h1>
                        <p className="text-lg font-semibold text-blue-600 mt-1">{project.name}</p>
                        <p className="text-sm text-slate-500 mt-0.5">{project.street ? `${project.street}, ${project.zipCode} ${project.city}` : project.address}</p>
                      </div>
                      <div className="text-right text-xs text-slate-500 space-y-0.5">
                        <p className="font-semibold text-slate-700">KSt: {project.costCenterCode}</p>
                        <p>Projektleiter: {project.manager}</p>
                        <p>Druck: {new Date().toLocaleDateString('de-DE')}</p>
                      </div>
                    </div>
                  </div>

                  {/* Einträge */}
                  <div className="px-10 py-6 flex-1">
                    {(!project.diaryEntries || project.diaryEntries.length === 0) ? (
                      <p className="text-center text-slate-400 italic py-12">Keine Einträge vorhanden.</p>
                    ) : (
                      <div className="space-y-5">
                        {[...project.diaryEntries].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(entry => (
                          <div key={entry.id} className="break-inside-avoid" style={{ borderLeft: '3px solid #3b82f6', paddingLeft: '12px' }}>
                            {/* Datum-Zeile */}
                            <div className="flex justify-between items-center mb-2 pb-1.5" style={{ borderBottom: '1px solid #e2e8f0' }}>
                              <span className="font-bold text-sm text-slate-800">{new Date(entry.date).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</span>
                              <span className="text-xs text-slate-500">Personal: <strong>{entry.staffCount}</strong></span>
                            </div>
                            
                            {/* Wetter-Zeile */}
                            {entry.weatherData ? (
                              <div className="flex gap-4 mb-2">
                                {(['morning', 'noon', 'evening'] as const).map(slot => {
                                  const wd = entry.weatherData?.[slot];
                                  const labels = { morning: '08:00', noon: '13:00', evening: '18:00' };
                                  return (
                                    <span key={slot} className="text-xs text-slate-600">
                                      <span className="text-slate-400">{labels[slot]}:</span> {wd?.icon} {wd?.temp != null ? `${wd.temp}°C` : '-'} {wd?.code}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : entry.weather ? (
                              <p className="text-xs text-slate-500 mb-2">{entry.weather} {entry.temperature && `/ ${entry.temperature}`}</p>
                            ) : null}
                            
                            {/* Inhalt */}
                            <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{entry.content}</p>
                            
                            {/* Bilder */}
                            {entry.images && entry.images.length > 0 && (
                              <div className="grid grid-cols-4 gap-1.5 mt-2">
                                {entry.images.map((img, i) => (
                                  <img key={i} src={img} className="w-full h-20 object-cover rounded border border-slate-200" alt="" />
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="px-10 py-4 text-center text-[10px] text-slate-400" style={{ borderTop: '1px solid #e2e8f0' }}>
                    Bautagebuch — {project.name} — Erstellt mit AxionShell
                  </div>
              </div>
          </div>
      )}

      {/* Dokument-Kategorie-Auswahl Modal */}
      {showDocCategoryModal && pendingDocFile && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Dokument-Kategorie wählen</h3>
            <p className="text-sm text-slate-600 mb-4">Datei: <strong>{pendingDocFile.name}</strong></p>
            <div className="space-y-2 mb-6 max-h-60 overflow-y-auto">
              {allFolders.map(cat => (
                <button
                  key={cat.key}
                  onClick={() => setSelectedDocCategory(cat.key)}
                  className={`w-full p-3 rounded-lg border-2 text-left transition-all ${selectedDocCategory === cat.key ? `border-blue-500 bg-blue-50` : 'border-slate-200 hover:border-slate-300'}`}
                >
                  <span className={`font-medium ${selectedDocCategory === cat.key ? `text-blue-700` : 'text-slate-700'}`}>{cat.label}</span>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => { setShowDocCategoryModal(false); setPendingDocFile(null); }} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg">Abbrechen</button>
              <button
                onClick={async () => {
                  const formData = new FormData();
                  formData.append('file', pendingDocFile);
                  try {
                    const response = await authFetch(appendPrefix(`${getApiUrl()}/upload/projekte`), { method: 'POST', body: formData });
                    if (response.ok) {
                      const data = await response.json();
                      const newDoc = { id: Date.now().toString(), name: pendingDocFile.name, category: selectedDocCategory, fileUrl: data.fileUrl, uploadedAt: new Date().toISOString() };
                      const updatedDocs = [...(project.documents || []), newDoc];
                      if (onUpdateProject) onUpdateProject({ ...project, documents: updatedDocs });
                    }
                  } catch (err) { console.error('Upload-Fehler:', err); alert('Upload fehlgeschlagen'); }
                  setShowDocCategoryModal(false);
                  setPendingDocFile(null);
                }}
                className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700"
              >
                Hochladen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PROJEKTAKTE DIALOG ==================== */}
      {isAkteDialogOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-slate-800 text-lg">Projektakte erstellen</h3>
                  <p className="text-xs text-slate-500 mt-1">Wähle die Inhalte für die Projektmappe</p>
                </div>
                <button onClick={() => setIsAkteDialogOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 space-y-2">
              {[
                { key: 'cover', label: 'Deckblatt', desc: 'Projektname, Budget, Status', icon: '📄', always: false },
                { key: 'budget', label: 'Stammdaten & Budget', desc: 'Kennzahlen, Budget-Fortschritt', icon: '💰', always: false },
                { key: 'incoming', label: 'Eingangsrechnungen', desc: `${projectInvoices.filter(i => i.type === 'incoming').length} Rechnungen`, icon: '📥', always: false },
                { key: 'outgoing', label: 'Ausgangsrechnungen', desc: `${projectInvoices.filter(i => i.type === 'outgoing').length} Rechnungen`, icon: '📤', always: false },
                { key: 'offers', label: 'Eigene Angebote', desc: `${projectOffers.length} Angebote`, icon: '📋', always: false },
                { key: 'subOffers', label: 'Subunternehmer-Angebote', desc: `${subOffers.length} Angebote`, icon: '🏗️', always: false },
                { key: 'diary', label: 'Bautagebuch', desc: `${(project.diaryEntries || []).length} Einträge`, icon: '📖', always: false },
                { key: 'tasks', label: 'Aufgaben', desc: `${projectTasks.length} Aufgaben`, icon: '✅', always: false },
              ].map(item => (
                <label key={item.key} className={`flex items-center p-3 rounded-xl border cursor-pointer transition-all ${
                  (akteSections as any)[item.key]
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                }`}>
                  <input
                    type="checkbox"
                    checked={(akteSections as any)[item.key]}
                    onChange={e => setAkteSections({ ...akteSections, [item.key]: e.target.checked })}
                    className="sr-only"
                  />
                  <span className="text-lg mr-3 flex-shrink-0">{item.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-semibold ${(akteSections as any)[item.key] ? 'text-white' : 'text-slate-800'}`}>{item.label}</div>
                    <div className={`text-xs ${(akteSections as any)[item.key] ? 'text-slate-300' : 'text-slate-400'}`}>{item.desc}</div>
                  </div>
                  <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                    (akteSections as any)[item.key]
                      ? 'bg-white border-white'
                      : 'border-slate-300'
                  }`}>
                    {(akteSections as any)[item.key] && (
                      <svg className="w-3 h-3 text-slate-900" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </div>
                </label>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-between items-center">
              <button
                onClick={() => {
                  const allOn = Object.values(akteSections).every(v => v);
                  const newVal = !allOn;
                  setAkteSections({ cover: newVal, budget: newVal, incoming: newVal, outgoing: newVal, offers: newVal, subOffers: newVal, diary: newVal, tasks: newVal });
                }}
                className="text-xs text-slate-500 hover:text-slate-700 font-medium"
              >
                {Object.values(akteSections).every(v => v) ? 'Alle abwählen' : 'Alle auswählen'}
              </button>
              <button
                onClick={handleDownloadProjectFile}
                disabled={akteLoading || !Object.values(akteSections).some(v => v)}
                className="px-6 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center shadow-lg"
              >
                {akteLoading ? (
                  <><svg className="w-4 h-4 mr-2 animate-spin" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" /></svg>PDF wird erstellt...</>
                ) : (
                  <><Download className="w-4 h-4 mr-2" />Projektakte generieren</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

const Projects: React.FC<ProjectsProps> = ({ invoices, projects, onAddProject, onUpdateProject, onDeleteProject, tasks, onAddTask, onToggleTask, companySettings, categories = [], contacts = [], offers = [], prefix = 'nexgen_' }) => {
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'active' | 'archived'>('active');
  
  // Helper für API URLs mit Prefix
  const appendPrefix = (url: string) => {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
  };
  
  // Archive Modal State
  const [projectToArchive, setProjectToArchive] = useState<Project | null>(null);
  
  // Delete Modal State
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  
  // Form State for New Project
  const [newProj, setNewProj] = useState<Partial<Project>>({ status: Status.ACTIVE, budgetUsed: 0 });
  const [projectImageFile, setProjectImageFile] = useState<File | null>(null);
  const [projectImagePreview, setProjectImagePreview] = useState<string | null>(null);
  const [isDraggingProjectImage, setIsDraggingProjectImage] = useState(false);

  const handleProjectImageSelect = (file: File | null) => {
    setProjectImageFile(file);
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => setProjectImagePreview(e.target?.result as string);
      reader.readAsDataURL(file);
    } else {
      setProjectImagePreview(null);
    }
  };

  const handleCreate = async () => {
      if (!newProj.name || !newProj.budgetTotal || !newProj.costCenterCode) return alert("Bitte Name, Budget und KSt-Nummer angeben.");
      
      let formattedCode = newProj.costCenterCode.trim().toUpperCase();
      if (!formattedCode.startsWith('KST-')) {
          formattedCode = `KST-${formattedCode}`;
      }

      // Thumbnail: Eigenes Bild oder Fallback auf Random
      let thumbnailUrl = `https://picsum.photos/200/200?random=${Date.now()}`;
      
      if (projectImageFile) {
        try {
          const formData = new FormData();
          formData.append('file', projectImageFile);
          const response = await authFetch(appendPrefix(`${getApiUrl()}/upload/projekte`), {
            method: 'POST',
            body: formData
          });
          if (response.ok) {
            const data = await response.json();
            thumbnailUrl = data.fileUrl;
          }
        } catch (err) {
          console.error('Bild-Upload fehlgeschlagen:', err);
        }
      }

      onAddProject({
          id: `p-${Date.now()}`,
          costCenterCode: formattedCode,
          name: newProj.name,
          address: [newProj.street, newProj.zipCode, newProj.city].filter(Boolean).join(', ') || newProj.address || '',
          street: newProj.street || '',
          zipCode: newProj.zipCode || '',
          city: newProj.city || '',
          country: newProj.country || 'Österreich',
          budgetTotal: Number(newProj.budgetTotal),
          budgetUsed: 0,
          status: Status.ACTIVE,
          manager: newProj.manager || 'Admin',
          thumbnail: thumbnailUrl,
          startDate: new Date().toISOString().split('T')[0],
          diaryEntries: []
      });
      setIsCreateModalOpen(false);
      setNewProj({ status: Status.ACTIVE, budgetUsed: 0 });
      setProjectImageFile(null);
      setProjectImagePreview(null);
  };

  const requestArchive = (e: React.MouseEvent, project: Project) => {
      e.stopPropagation();
      setProjectToArchive(project);
  };

  const confirmArchiveList = () => {
      if (projectToArchive && onUpdateProject) {
          onUpdateProject({ ...projectToArchive, status: Status.ARCHIVED });
      }
      setProjectToArchive(null);
  };

  const handleRestore = (e: React.MouseEvent, project: Project) => {
      e.stopPropagation();
      e.preventDefault();
      if (onUpdateProject) {
          onUpdateProject({ ...project, status: Status.ACTIVE });
      }
  };

  const requestDelete = (e: React.MouseEvent, project: Project) => {
      e.stopPropagation();
      setProjectToDelete(project);
  };

  const confirmDelete = () => {
      if (projectToDelete && onDeleteProject) {
          onDeleteProject(projectToDelete.id);
      }
      setProjectToDelete(null);
  };

  if (selectedProject) {
    const projInvoices = invoices.filter(i => i.projectId === selectedProject.id);
    const projTasks = tasks.filter(t => t.relatedEntityId === selectedProject.id);
    const liveProject = projects.find(p => p.id === selectedProject.id) || selectedProject;
    const projOffers = offers.filter(o => o.projectId === selectedProject.id);

    return (
        <ProjectDetail 
            project={liveProject} 
            projectInvoices={projInvoices} 
            projectTasks={projTasks}
            onBack={() => setSelectedProject(null)} 
            onAddTask={onAddTask}
            onToggleTask={onToggleTask}
            onUpdateProject={onUpdateProject}
            companySettings={companySettings}
            categories={categories}
            contacts={contacts}
            allInvoices={invoices}
            projectOffers={projOffers}
            prefix={prefix}
        />
    );
  }

  const displayedProjects = projects.filter(p => {
      if (viewMode === 'active') return p.status !== Status.ARCHIVED;
      return p.status === Status.ARCHIVED;
  });

  return (
    <div className="space-y-6 animate-fade-in">
       <div className="flex flex-col md:flex-row justify-between items-start md:items-center">
        <div>
            <h1 className="text-2xl font-bold text-slate-800">Projekte & Bauakte</h1>
            <p className="text-sm text-slate-500">Übersicht aller Baustellen und Projekte</p>
        </div>
        <div className="flex space-x-3 mt-4 md:mt-0">
            {/* View Mode Toggle */}
            <div className="flex bg-white rounded-lg p-1 border border-slate-200 shadow-sm">
                <button 
                    onClick={() => setViewMode('active')}
                    className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all flex items-center ${viewMode === 'active' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-50'}`}
                >
                    <FolderOpen className="w-4 h-4 mr-2" /> Laufende Projekte
                </button>
                <button 
                    onClick={() => setViewMode('archived')}
                    className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all flex items-center ${viewMode === 'archived' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-50'}`}
                >
                    <Archive className="w-4 h-4 mr-2" /> Projektarchiv
                </button>
            </div>

            <button onClick={() => setIsCreateModalOpen(true)} className="bg-brand-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-700 shadow-sm flex items-center">
                <Plus className="w-4 h-4 mr-2" /> Neues Projekt
            </button>
        </div>
      </div>

      {displayedProjects.length === 0 ? (
          <div className="text-center py-16 bg-slate-50 border-2 border-dashed border-slate-200 rounded-xl">
              <Archive className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500 font-medium">Keine Projekte in diesem Ordner.</p>
          </div>
      ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedProjects.map(project => {
               // Budget aus Rechnungen berechnen (nicht aus project.budgetUsed das veraltet sein kann)
               const projectInvoices = invoices.filter(inv => inv.projectId === project.id && inv.type === 'incoming');
               const calculatedBudgetUsed = projectInvoices.reduce((sum, inv) => sum + (inv.amount || 0), 0);
               const budgetTotal = project.budgetTotal || 0;
               const budgetPercent = budgetTotal > 0 ? (calculatedBudgetUsed / budgetTotal) * 100 : 0;
               const budgetRemaining = budgetTotal - calculatedBudgetUsed;
               
               return (
               <div key={project.id} className="bg-white group rounded-xl shadow-sm border border-slate-200 overflow-hidden hover:shadow-md transition-all relative">
                  
                  {/* Clickable Image Area (Triggers Open) */}
                  <div 
                    className="h-32 w-full bg-slate-100 relative overflow-hidden cursor-pointer"
                    onClick={() => setSelectedProject(project)}
                  >
                     <img src={project.thumbnail} alt={project.name} className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-500" />
                     
                     <div className="absolute bottom-3 left-3">
                        <span className="px-2 py-1 rounded-md text-xs font-bold bg-slate-900/80 text-white backdrop-blur-sm shadow-sm font-mono flex items-center">
                          <Tag className="w-3 h-3 mr-1" /> {project.costCenterCode}
                        </span>
                     </div>
                  </div>

                  {/* Isolated Action Buttons (Z-Index + Pointer Events) */}
                  <div className="absolute top-3 right-3 flex space-x-2 z-20 pointer-events-auto">
                        {viewMode === 'active' ? (
                            <>
                                <button 
                                    onClick={(e) => requestArchive(e, project)}
                                    className="bg-white/90 backdrop-blur-sm p-1.5 rounded-md hover:bg-white text-slate-500 hover:text-slate-800 shadow-sm transition-colors cursor-pointer"
                                    title="Projekt archivieren"
                                >
                                    <Archive className="w-4 h-4" />
                                </button>
                                <button 
                                    onClick={(e) => requestDelete(e, project)}
                                    className="bg-white/90 backdrop-blur-sm p-1.5 rounded-md hover:bg-white text-slate-500 hover:text-red-600 shadow-sm transition-colors cursor-pointer"
                                    title="Projekt löschen"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </>
                        ) : (
                            <>
                                <button 
                                    onClick={(e) => handleRestore(e, project)}
                                    className="bg-white/90 backdrop-blur-sm p-1.5 rounded-md hover:bg-white text-slate-500 hover:text-green-600 shadow-sm transition-colors cursor-pointer"
                                    title="Wiederherstellen"
                                >
                                    <RotateCcw className="w-4 h-4" />
                                </button>
                                <button 
                                    onClick={(e) => requestDelete(e, project)}
                                    className="bg-white/90 backdrop-blur-sm p-1.5 rounded-md hover:bg-white text-slate-500 hover:text-red-600 shadow-sm transition-colors cursor-pointer"
                                    title="Projekt endgültig löschen"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </>
                        )}
                        
                        <span className={`px-2 py-1 rounded-md text-xs font-bold bg-white/90 backdrop-blur-sm shadow-sm ${project.status === 'Warnung' ? 'text-orange-600' : project.status === Status.ARCHIVED ? 'text-slate-600' : 'text-green-600'}`}>
                          {project.status === Status.ARCHIVED ? 'Archiviert' : project.status}
                        </span>
                  </div>

                  {/* Clickable Content Area (Triggers Open) */}
                  <div className="p-5 cursor-pointer" onClick={() => setSelectedProject(project)}>
                     <h3 className="text-lg font-bold text-slate-900 mb-1">{project.name}</h3>
                     <p className="text-sm text-slate-500 mb-4 flex items-center">
                       <MapPin className="w-3 h-3 mr-1" /> {project.address}
                     </p>
                     
                     <div className="mb-4">
                        <div className="flex justify-between text-xs font-medium mb-1">
                           <span className="text-slate-600">Budget verbraucht</span>
                           <span className={budgetPercent > 90 ? 'text-red-600' : 'text-slate-900'}>
                             € {calculatedBudgetUsed.toLocaleString('de-DE')} / € {budgetTotal.toLocaleString('de-DE')}
                           </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                           <div className={`h-full rounded-full ${budgetPercent > 90 ? 'bg-red-500' : budgetPercent > 70 ? 'bg-orange-500' : 'bg-green-500'}`} style={{ width: `${Math.min(budgetPercent, 100)}%`}}></div>
                        </div>
                        <div className="flex justify-between text-xs mt-1">
                           <span className={`font-medium ${budgetPercent > 90 ? 'text-red-600' : budgetPercent > 70 ? 'text-orange-600' : 'text-green-600'}`}>
                             {Math.round(budgetPercent)}%
                           </span>
                           <span className="text-slate-500">
                             Offen: € {budgetRemaining.toLocaleString('de-DE')}
                           </span>
                        </div>
                     </div>

                     <div className="flex justify-between items-center mt-4 pt-4 border-t border-slate-100">
                        <div className="flex items-center text-xs text-slate-500">
                          <Briefcase className="w-3 h-3 mr-1" /> {project.manager}
                        </div>
                        <span className="text-brand-600 text-sm font-medium flex items-center group-hover:translate-x-1 transition-transform">
                          Öffnen <ArrowRight className="w-3 h-3 ml-1" />
                        </span>
                     </div>
                  </div>
               </div>
            );
            })}
          </div>
      )}

      {/* Create Project Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
              <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                 <h3 className="font-bold text-slate-800">Neues Projekt anlegen</h3>
                 <button onClick={() => setIsCreateModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <div className="p-6 space-y-4">
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Projektname *</label>
                    <input type="text" className="w-full rounded-lg border-slate-300" placeholder="z.B. Neubau City" value={newProj.name || ''} onChange={e => setNewProj({...newProj, name: e.target.value})} />
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Kostenstellen-Nr. (KSt) *</label>
                    <div className="relative">
                        <input type="text" className="w-full rounded-lg border-slate-300 pl-3" placeholder="KST-P-101" value={newProj.costCenterCode || ''} onChange={e => setNewProj({...newProj, costCenterCode: e.target.value})} />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">Prefix 'KST-' wird automatisch ergänzt</p>
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Adresse</label>
                    <input type="text" className="w-full rounded-lg border-slate-300" placeholder="Straße und Hausnummer" value={newProj.street || ''} onChange={e => setNewProj({...newProj, street: e.target.value})} />
                 </div>
                 <div className="grid grid-cols-3 gap-3">
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">PLZ</label>
                        <input type="text" className="w-full rounded-lg border-slate-300" placeholder="1010" value={newProj.zipCode || ''} onChange={e => setNewProj({...newProj, zipCode: e.target.value})} />
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Ort</label>
                        <input type="text" className="w-full rounded-lg border-slate-300" placeholder="Wien" value={newProj.city || ''} onChange={e => setNewProj({...newProj, city: e.target.value})} />
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Land</label>
                        <input type="text" className="w-full rounded-lg border-slate-300" placeholder="Österreich" value={newProj.country || 'Österreich'} onChange={e => setNewProj({...newProj, country: e.target.value})} />
                    </div>
                 </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Budget Gesamt (€) *</label>
                        <input type="number" className="w-full rounded-lg border-slate-300" placeholder="0.00" value={newProj.budgetTotal || ''} onChange={e => setNewProj({...newProj, budgetTotal: parseFloat(e.target.value)})} />
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Projektleiter</label>
                        <input type="text" className="w-full rounded-lg border-slate-300" placeholder="Name" value={newProj.manager || ''} onChange={e => setNewProj({...newProj, manager: e.target.value})} />
                    </div>
                 </div>
                 
                 {/* Projektbild Upload */}
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Projektbild (optional)</label>
                    <div
                      className={`border-2 border-dashed rounded-lg p-4 text-center transition-all cursor-pointer ${isDraggingProjectImage ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-400 hover:bg-slate-50'}`}
                      onDragOver={(e) => { e.preventDefault(); setIsDraggingProjectImage(true); }}
                      onDragEnter={(e) => { e.preventDefault(); setIsDraggingProjectImage(true); }}
                      onDragLeave={(e) => { e.preventDefault(); setIsDraggingProjectImage(false); }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingProjectImage(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file && file.type.startsWith('image/')) handleProjectImageSelect(file);
                      }}
                      onClick={() => document.getElementById('project-image-input')?.click()}
                    >
                      {projectImagePreview ? (
                        <div className="relative">
                          <img src={projectImagePreview} alt="Vorschau" className="w-24 h-24 object-cover rounded-lg mx-auto" />
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleProjectImageSelect(null); }} 
                            className="absolute top-0 right-1/2 translate-x-14 -translate-y-2 p-1 bg-red-500 text-white rounded-full hover:bg-red-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                          <p className="text-xs text-slate-500 mt-2">{projectImageFile?.name}</p>
                        </div>
                      ) : (
                        <>
                          <Camera className={`w-8 h-8 mx-auto mb-1 ${isDraggingProjectImage ? 'text-brand-500' : 'text-slate-400'}`} />
                          <p className={`text-sm ${isDraggingProjectImage ? 'text-brand-600 font-medium' : 'text-slate-500'}`}>
                            {isDraggingProjectImage ? 'Bild hier ablegen!' : 'Bild hierher ziehen oder klicken'}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">Ohne Bild → zufälliges Platzhalterbild</p>
                        </>
                      )}
                      <input 
                        id="project-image-input" 
                        type="file" 
                        accept="image/*" 
                        onChange={(e) => handleProjectImageSelect(e.target.files?.[0] || null)} 
                        className="hidden" 
                      />
                    </div>
                 </div>
                 
                 <button onClick={handleCreate} className="w-full bg-brand-600 text-white py-2 rounded-lg font-medium hover:bg-brand-700 mt-2">Projekt erstellen</button>
              </div>
           </div>
        </div>
      )}

      {/* ARCHIVE MODAL (LIST VIEW) */}
      {projectToArchive && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
                  <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Archive className="w-6 h-6 text-orange-600" />
                  </div>
                  <h3 className="font-bold text-lg text-slate-800 mb-2">Projekt archivieren?</h3>
                  <p className="text-sm text-slate-600 mb-6">
                      Möchten Sie das Projekt <strong>{projectToArchive.name}</strong> wirklich ins Archiv verschieben?
                  </p>
                  <div className="flex space-x-3 justify-center">
                      <button onClick={() => setProjectToArchive(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium">Abbrechen</button>
                      <button onClick={confirmArchiveList} className="px-6 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-lg text-sm font-bold shadow-md">Archivieren</button>
                  </div>
              </div>
          </div>
      )}

      {/* Delete Confirmation Modal */}
      {projectToDelete && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
                  <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Trash2 className="w-6 h-6 text-red-600" />
                  </div>
                  <h3 className="font-bold text-lg text-slate-800 mb-2">Projekt endgültig löschen?</h3>
                  <p className="text-sm text-slate-600 mb-2">
                      Möchten Sie das Projekt <strong>{projectToDelete.name}</strong> wirklich unwiderruflich löschen?
                  </p>
                  <p className="text-xs text-red-600 mb-6">
                      ⚠️ Alle zugehörigen Daten (Tagebuch, SUB-Angebote, etc.) werden ebenfalls gelöscht!
                  </p>
                  <div className="flex space-x-3 justify-center">
                      <button onClick={() => setProjectToDelete(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium">Abbrechen</button>
                      <button onClick={confirmDelete} className="px-6 py-2 bg-red-600 text-white hover:bg-red-700 rounded-lg text-sm font-bold shadow-md">Endgültig löschen</button>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};

export default Projects;
