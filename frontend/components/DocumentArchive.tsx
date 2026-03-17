import React, { useState, useRef, useEffect } from 'react';
import { ArchiveDocument, ArchiveCategory, Invoice, CostCenter, Contact, Offer, Order } from '../types';
import { 
    Archive, Upload, Download, Search, FolderOpen, FileText,
    File, Image, Trash2, Eye, X, RefreshCw, Grid, List,
    ChevronRight, Home, ArrowLeft, Receipt, Briefcase,
    Users, Landmark, FileSignature, FolderPlus, RefreshCcw, Check,
    Building2, ClipboardList, FileBox, Mail, Wallet, Calendar,
    Send, AlertTriangle, Edit, Folder
} from 'lucide-react';
import { getUploadUrl, getApiUrl, authFetch } from '../services/apiService';

interface DocumentArchiveProps {
    documents: ArchiveDocument[];
    categories: ArchiveCategory[];
    invoices: Invoice[];
    costCenters: CostCenter[];
    contacts: Contact[];
    offers: Offer[];
    orders: Order[];
    onUploadDocument: (file: File, metadata: Partial<ArchiveDocument>) => Promise<void>;
    onDeleteDocument: (id: string) => void;
    onUpdateDocument: (doc: ArchiveDocument) => void;
    onAddCategory: (category: ArchiveCategory) => void;
    onDeleteCategory: (id: string) => void;
    dbPrefix?: string;
}

const ICON_MAP: Record<string, React.ElementType> = {
    'receipt': Receipt, 'file-text': FileText, 'file-signature': FileSignature,
    'briefcase': Briefcase, 'folder': FolderOpen, 'users': Users,
    'landmark': Landmark, 'file': File, 'indigo': Users, 'mail': Mail,
    'wallet': Wallet
};

const COLOR_MAP: Record<string, string> = {
    'red': 'bg-red-100 text-red-700', 'green': 'bg-green-100 text-green-700',
    'amber': 'bg-amber-100 text-amber-700', 'blue': 'bg-blue-100 text-blue-700',
    'purple': 'bg-purple-100 text-purple-700', 'cyan': 'bg-cyan-100 text-cyan-700',
    'emerald': 'bg-emerald-100 text-emerald-700', 'slate': 'bg-slate-100 text-slate-700',
    'pink': 'bg-pink-100 text-pink-700', 'orange': 'bg-orange-100 text-orange-700',
    'indigo': 'bg-indigo-100 text-indigo-700'
};

const AVAILABLE_COLORS = [
    { value: 'red', label: 'Rot' }, { value: 'orange', label: 'Orange' },
    { value: 'amber', label: 'Amber' }, { value: 'green', label: 'Grün' },
    { value: 'emerald', label: 'Smaragd' }, { value: 'cyan', label: 'Cyan' },
    { value: 'blue', label: 'Blau' }, { value: 'indigo', label: 'Indigo' },
    { value: 'purple', label: 'Lila' }, { value: 'pink', label: 'Pink' },
    { value: 'slate', label: 'Grau' }
];

const PROJECT_SUBFOLDER_LABELS: Record<string, { label: string; icon: React.ElementType; color: string }> = {
    'eingangsrechnungen': { label: 'Eingangsrechnungen', icon: Receipt, color: 'bg-red-100 text-red-700' },
    'ausgangsrechnungen': { label: 'Ausgangsrechnungen', icon: FileText, color: 'bg-green-100 text-green-700' },
    'subangebote': { label: 'Subangebote', icon: Users, color: 'bg-orange-100 text-orange-700' },
    'angebote': { label: 'Meine Angebote', icon: FileSignature, color: 'bg-amber-100 text-amber-700' },
    'bautagebuch': { label: 'Bautagebuch', icon: ClipboardList, color: 'bg-blue-100 text-blue-700' },
    'dokumente': { label: 'Dokumente', icon: FileBox, color: 'bg-slate-100 text-slate-700' },
    'dokumente_plaene': { label: 'Pläne', icon: FileText, color: 'bg-cyan-100 text-cyan-700' },
    'dokumente_baugenehmigungen': { label: 'Baugenehmigungen', icon: FileText, color: 'bg-purple-100 text-purple-700' },
    'dokumente_kauf': { label: 'Kauf', icon: FileText, color: 'bg-emerald-100 text-emerald-700' },
    'dokumente_verkauf': { label: 'Verkauf', icon: FileText, color: 'bg-pink-100 text-pink-700' },
    'dokumente_sonstiges': { label: 'Sonstiges', icon: File, color: 'bg-slate-100 text-slate-700' }
};

interface ArchiveFolder { name: string; label: string; icon: string; color: string; isSystem: boolean; isCustom: boolean; fileCount: number; totalSize: number; projectCount?: number; }
interface ArchiveFile { id?: string; name: string; folder?: string; path: string; size: number; extension: string; mimeType: string; createdAt?: string; modifiedAt: string; isImage: boolean; isPdf: boolean; }
interface ProjectArchive { folderName: string; costCenter: string; name: string; fileCount: number; totalSize: number; subfolderStats: Record<string, number>; dokumenteSubfolders?: Record<string, number>; }

const DocumentArchive: React.FC<DocumentArchiveProps> = ({ documents, categories, invoices, costCenters, contacts, offers, orders, onUploadDocument, onDeleteDocument, onUpdateDocument, onAddCategory, onDeleteCategory, dbPrefix = 'nexgen_' }) => {
    // Helper für Archiv API URLs mit Prefix
    const appendPrefix = (url: string) => {
        const separator = url.includes('?') ? '&' : '?';
        return `${url}${separator}prefix=${encodeURIComponent(dbPrefix)}`;
    };
    // Navigation State - mehrstufig
    const [folders, setFolders] = useState<ArchiveFolder[]>([]);
    const [files, setFiles] = useState<ArchiveFile[]>([]);
    const [currentFolder, setCurrentFolder] = useState<string | null>(null);
    
    // Projekt-Unterordner State (wenn currentFolder === 'projekte')
    const [projectArchives, setProjectArchives] = useState<ProjectArchive[]>([]);
    const [currentProject, setCurrentProject] = useState<ProjectArchive | null>(null);
    const [currentProjectSubfolder, setCurrentProjectSubfolder] = useState<string | null>(null);
    const [projectFiles, setProjectFiles] = useState<ArchiveFile[]>([]);
    const [projectSubfolders, setProjectSubfolders] = useState<{name: string, fileCount: number}[]>([]);
    
    // E-Mail-Archiv State (wenn currentFolder === 'emails') - 4 Ebenen: Konto → Ordner → Absender → E-Mail
    interface EmailAccount {
        folderName: string;
        emailAddress: string;
        folderCount: number;
        emailCount: number;
        totalSize: number;
    }
    interface EmailFolder {
        folderName: string;
        displayName: string;
        senderCount: number;
        emailCount: number;
        attachmentCount: number;
        totalSize: number;
    }
    interface EmailSender {
        folderName: string;
        emailAddress: string;
        emailCount: number;
        attachmentCount: number;
        totalSize: number;
    }
    interface EmailArchive {
        folderName: string;
        subject: string;
        date: string;
        attachmentCount: number;
        hasMessage: boolean;
        totalSize: number;
    }
    const [emailAccounts, setEmailAccounts] = useState<EmailAccount[]>([]);
    const [currentEmailAccount, setCurrentEmailAccount] = useState<EmailAccount | null>(null);
    const [emailFolders, setEmailFolders] = useState<EmailFolder[]>([]);
    const [currentEmailFolder, setCurrentEmailFolder] = useState<EmailFolder | null>(null);
    const [isLegacyEmailStructure, setIsLegacyEmailStructure] = useState(false);
    const [emailSenders, setEmailSenders] = useState<EmailSender[]>([]);
    const [currentSender, setCurrentSender] = useState<EmailSender | null>(null);
    const [emailArchives, setEmailArchives] = useState<EmailArchive[]>([]);
    const [currentEmail, setCurrentEmail] = useState<EmailArchive | null>(null);
    const [emailFiles, setEmailFiles] = useState<ArchiveFile[]>([]);
    const [emailMessageContent, setEmailMessageContent] = useState<string | null>(null);
    
    // Lohnzettel-Archiv State (wenn currentFolder === 'lohnzettel')
    interface PayslipYear {
        year: string;
        employeeCount: number;
        fileCount: number;
    }
    interface PayslipEmployee {
        folderName: string;
        lastName: string;
        firstName: string;
        displayName: string;
        fileCount: number;
    }
    const [payslipYears, setPayslipYears] = useState<PayslipYear[]>([]);
    const [currentPayslipYear, setCurrentPayslipYear] = useState<PayslipYear | null>(null);
    const [payslipEmployees, setPayslipEmployees] = useState<PayslipEmployee[]>([]);
    const [currentPayslipEmployee, setCurrentPayslipEmployee] = useState<PayslipEmployee | null>(null);
    const [payslipFiles, setPayslipFiles] = useState<ArchiveFile[]>([]);
    
    // Common State
    const [loading, setLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
    const [selectedFile, setSelectedFile] = useState<ArchiveFile | null>(null);
    
    // Modal States
    const [showNewFolderModal, setShowNewFolderModal] = useState(false);
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [newFolderLabel, setNewFolderLabel] = useState('');
    const [newFolderColor, setNewFolderColor] = useState('blue');
    const [uploadFile, setUploadFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const dropZoneRef = useRef<HTMLDivElement>(null);

    // Drag & Drop Handler
    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
    };
    
    const handleDragEnter = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    };
    
    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        // Nur setIsDragging(false) wenn wir wirklich die Drop-Zone verlassen
        if (dropZoneRef.current && !dropZoneRef.current.contains(e.relatedTarget as Node)) {
            setIsDragging(false);
        }
    };
    
    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        
        const droppedFiles = e.dataTransfer.files;
        if (droppedFiles.length > 0) {
            setUploadFile(droppedFiles[0]);
            if (!showUploadModal && currentFolder) {
                setShowUploadModal(true);
            }
        }
    };

    // ===== API FUNCTIONS =====
    
    const loadFolders = async () => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/folders`));
            if (response.ok) { const data = await response.json(); setFolders(data.folders || []); }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    const loadFiles = async (folder: string) => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (searchQuery) params.append('search', searchQuery);
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/files/${folder}?${params}`));
            if (response.ok) { const data = await response.json(); setFiles(data.files || []); }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    const loadProjectArchives = async () => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/projekte`));
            if (response.ok) { const data = await response.json(); setProjectArchives(data.projects || []); }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    const loadProjectFiles = async (projectFolderName: string, subfolder?: string) => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (subfolder) params.append('subfolder', subfolder);
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/projekte/${projectFolderName}?${params}`));
            if (response.ok) { const data = await response.json(); setProjectFiles(data.files || []); setProjectSubfolders(data.subfolders || []); }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    // E-Mail-Archiv Funktionen (4 Ebenen: Konto → Ordner → Absender → E-Mail)
    const loadEmailAccounts = async () => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/emails`));
            if (response.ok) { 
                const data = await response.json(); 
                setEmailAccounts(data.accounts || []);
                setIsLegacyEmailStructure(false);
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    // Lade Ordner eines Kontos (Posteingang, Gesendet, etc.)
    const loadEmailFolders = async (accountFolder: string) => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/emails/${accountFolder}`));
            if (response.ok) { 
                const data = await response.json(); 
                setEmailFolders(data.folders || []); 
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    // Lade Absender eines Ordners
    const loadEmailSenders = async (accountFolder: string, folderName: string) => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/emails/${accountFolder}/${folderName}`));
            if (response.ok) { 
                const data = await response.json(); 
                setEmailSenders(data.senders || []); 
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    // Lade E-Mails eines Absenders
    const loadEmailsBySender = async (accountFolder: string, folderName: string, senderFolder: string) => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/emails/${accountFolder}/${folderName}/${senderFolder}`));
            if (response.ok) { 
                const data = await response.json(); 
                setEmailArchives(data.emails || []);
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    // Lade einzelne E-Mail mit Anhängen
    const loadEmailFiles = async (accountFolder: string, folderName: string, senderFolder: string, emailFolder: string) => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/emails/${accountFolder}/${folderName}/${senderFolder}/${emailFolder}`));
            if (response.ok) { 
                const data = await response.json(); 
                setEmailFiles(data.attachments || []);
                setEmailMessageContent(data.htmlContent || null);
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    // Lohnzettel-Archiv Funktionen
    const loadPayslipYears = async () => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/lohnzettel`));
            if (response.ok) { 
                const data = await response.json(); 
                setPayslipYears(data.years || []); 
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    const loadPayslipEmployees = async (year: string) => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/lohnzettel/${year}`));
            if (response.ok) { 
                const data = await response.json(); 
                setPayslipEmployees(data.employees || []);
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    const loadPayslipFilesForEmployee = async (year: string, employee: string) => {
        setLoading(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/lohnzettel/${year}/${employee}`));
            if (response.ok) { 
                const data = await response.json(); 
                setPayslipFiles(data.files || []);
            }
        } catch (error) { console.error('Fehler:', error); }
        finally { setLoading(false); }
    };

    const syncArchive = async () => {
        setSyncing(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/sync`), { method: 'POST' });
            if (response.ok) {
                const data = await response.json();
                alert(`Sync abgeschlossen: ${data.stats.copied} kopiert, ${data.stats.skipped} übersprungen`);
                loadFolders();
                if (currentFolder === 'projekte') loadProjectArchives();
                else if (currentFolder) loadFiles(currentFolder);
            }
        } catch (error) { alert('Synchronisation fehlgeschlagen'); }
        finally { setSyncing(false); }
    };

    // E-Mail-Archivierung aus dem KI-Posteingang
    const [emailSyncing, setEmailSyncing] = useState(false);
    const syncEmails = async (forceClean = false) => {
        setEmailSyncing(true);
        try {
            // Archiviere E-Mails aus dem KI-Posteingang (nicht mehr direkt vom IMAP)
            const cleanParam = forceClean ? '&clean=true' : '';
            const response = await authFetch(appendPrefix(`${getApiUrl()}/email/sync-archive${cleanParam}`), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            
            if (response.ok) {
                const data = await response.json();
                const stats = data.stats || {};
                
                let msg = '';
                if (stats.cleaned) {
                    msg = `🗑️ Archiv neu aufgebaut!\n\n`;
                }
                
                const changes = [];
                if (stats.archived > 0) changes.push(`📧 ${stats.archived} neu`);
                if (stats.moved > 0) changes.push(`🔄 ${stats.moved} verschoben`);
                if (stats.deleted > 0) changes.push(`🗑️ ${stats.deleted} gelöscht`);
                if (stats.attachments > 0) changes.push(`📎 ${stats.attachments} Anhänge`);
                
                if (changes.length > 0) {
                    msg += `✅ Synchronisiert!\n\n${changes.join('\n')}`;
                    if (stats.skipped > 0) msg += `\n⏭️ ${stats.skipped} unverändert`;
                } else if (stats.total === 0) {
                    msg += `ℹ️ Keine E-Mails im KI-Posteingang`;
                } else {
                    msg += `✅ Archiv ist aktuell\n\n${stats.skipped || 0} E-Mails unverändert`;
                }
                
                if (stats.errors > 0) {
                    msg += `\n\n⚠️ ${stats.errors} Fehler`;
                }
                
                alert(msg);
                loadFolders();
                if (currentFolder === 'emails') loadEmailAccounts();
            } else {
                const error = await response.json();
                alert(`❌ Archivierung fehlgeschlagen\n\n${error.error || 'Unbekannter Fehler'}`);
            }
        } catch (error) { 
            console.error('E-Mail-Archivierung Fehler:', error);
            alert('❌ Archivierung fehlgeschlagen\n\nVerbindungsfehler zum Server'); 
        }
        finally { setEmailSyncing(false); }
    };

    const createFolder = async () => {
        if (!newFolderName.trim() || !newFolderLabel.trim()) return;
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/folders`), {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newFolderName.trim(), label: newFolderLabel.trim(), icon: 'folder', color: newFolderColor })
            });
            if (response.ok) { setShowNewFolderModal(false); setNewFolderName(''); setNewFolderLabel(''); loadFolders(); }
            else { const err = await response.json(); alert(err.error || 'Fehler'); }
        } catch (error) { console.error('Fehler:', error); }
    };

    const deleteFolder = async (folder: ArchiveFolder) => {
        if (folder.isSystem) { alert('System-Ordner können nicht gelöscht werden'); return; }
        if (!confirm(`Ordner "${folder.label}" wirklich löschen?`)) return;
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/folders/${folder.name}`), { method: 'DELETE' });
            if (response.ok) loadFolders();
        } catch (error) { console.error('Fehler:', error); }
    };

    const uploadFileToArchive = async () => {
        if (!uploadFile || !currentFolder) return;
        setUploading(true);
        try {
            const formData = new FormData(); formData.append('file', uploadFile);
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/upload/${currentFolder}`), { method: 'POST', body: formData });
            if (response.ok) { setShowUploadModal(false); setUploadFile(null); loadFiles(currentFolder); }
            else alert('Upload fehlgeschlagen');
        } catch (error) { console.error('Fehler:', error); }
        finally { setUploading(false); }
    };

    const deleteFile = async (file: ArchiveFile) => {
        if (!confirm(`Datei "${file.name}" wirklich löschen?`)) return;
        try {
            // Nutze file.path für verschachtelte Ordner (z.B. projekte/projektname/subfolder/file.pdf)
            const filePath = file.path || `${currentFolder}/${file.name}`;
            // Relativen Pfad extrahieren (alles nach /dokumentenarchiv/)
            const archivePath = filePath.includes('/dokumentenarchiv/') 
                ? filePath.split('/dokumentenarchiv/').pop() 
                : `${currentFolder}/${file.name}`;
            
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/file-by-path?filePath=${encodeURIComponent(archivePath || '')}`), { method: 'DELETE' });
            if (response.ok) {
                // Refresh je nach Kontext
                if (currentProject && currentProjectSubfolder) {
                    loadProjectFiles(currentProject.folderName, currentProjectSubfolder);
                } else if (currentFolder) {
                    loadFiles(currentFolder);
                }
            }
        } catch (error) { console.error('Fehler:', error); }
    };

    const deleteProjectArchive = async (project: { folderName: string; name: string }) => {
        if (!confirm(`Gesamtes Projektarchiv "${project.name}" wirklich löschen?\n\nAlle Dateien in diesem Projektordner werden unwiderruflich gelöscht!`)) return;
        try {
            const archivePath = `projekte/${project.folderName}`;
            const response = await authFetch(appendPrefix(`${getApiUrl()}/dokumentenarchiv/file-by-path?filePath=${encodeURIComponent(archivePath)}`), { method: 'DELETE' });
            if (response.ok) {
                loadProjectArchives();
                setCurrentProject(null);
                setCurrentProjectSubfolder(null);
            }
        } catch (error) { console.error('Fehler:', error); }
    };

    // ===== EFFECTS =====
    
    useEffect(() => { loadFolders(); }, []);

    useEffect(() => {
        if (currentFolder === 'projekte') {
            loadProjectArchives();
        } else if (currentFolder === 'emails') {
            loadEmailAccounts();
        } else if (currentFolder === 'lohnzettel') {
            loadPayslipYears();
        } else if (currentFolder) {
            loadFiles(currentFolder);
        }
    }, [currentFolder]);

    useEffect(() => {
        if (currentProject && currentProjectSubfolder) {
            loadProjectFiles(currentProject.folderName, currentProjectSubfolder);
        }
    }, [currentProject, currentProjectSubfolder]);

    // ===== HELPERS =====
    
    const formatSize = (bytes: number) => { if (!bytes) return '-'; if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`; return `${(bytes / (1024 * 1024)).toFixed(1)} MB`; };
    const formatDate = (dateStr: string) => new Date(dateStr).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const getFileIcon = (mimeType: string, size?: 'sm' | 'lg') => {
        const cls = size === 'lg' ? 'w-8 h-8' : 'w-5 h-5';
        if (mimeType?.startsWith('image/')) return <Image className={`${cls} text-pink-500`} />;
        if (mimeType === 'application/pdf') return <FileText className={`${cls} text-red-500`} />;
        if (mimeType === 'text/plain') return <FileText className={`${cls} text-blue-500`} />;
        return <File className={`${cls} text-slate-500`} />;
    };
    const getFolderIcon = (iconName: string) => ICON_MAP[iconName] || FolderOpen;
    const getFolderColor = (colorName: string) => COLOR_MAP[colorName] || COLOR_MAP['slate'];
    const totalStats = folders.reduce((acc, f) => ({ files: acc.files + f.fileCount, size: acc.size + f.totalSize }), { files: 0, size: 0 });

    // ===== NAVIGATION =====
    
    const navigateToFolder = (folderName: string) => {
        setCurrentFolder(folderName);
        setCurrentProject(null);
        setCurrentProjectSubfolder(null);
        setCurrentSender(null);
        setCurrentEmail(null);
        setCurrentEmailAccount(null);
        setCurrentEmailFolder(null);
        setCurrentPayslipYear(null);
        setCurrentPayslipEmployee(null);
        setFiles([]);
        setProjectFiles([]);
        setEmailAccounts([]);
        setEmailFolders([]);
        setEmailSenders([]);
        setEmailArchives([]);
        setEmailFiles([]);
        setEmailMessageContent(null);
        setPayslipYears([]);
        setPayslipEmployees([]);
        setPayslipFiles([]);
        
        // Lade entsprechende Daten je nach Ordner
        if (folderName === 'emails') {
            loadEmailAccounts();
        } else if (folderName === 'projekte') {
            loadProjectArchives();
        } else if (folderName === 'lohnabrechnungen') {
            loadPayslipYears();
        } else if (folderName) {
            loadFiles(folderName);
        }
    };

    const navigateToProject = (project: ProjectArchive) => {
        setCurrentProject(project);
        setCurrentProjectSubfolder(null);
        setProjectFiles([]);
    };

    const navigateToProjectSubfolder = (subfolder: string) => {
        setCurrentProjectSubfolder(subfolder);
    };

    // Navigation zu E-Mail-Ordner (Posteingang, Gesendet, etc.)
    const navigateToEmailFolder = (folder: EmailFolder) => {
        if (!currentEmailAccount) return;
        setCurrentEmailFolder(folder);
        setCurrentSender(null);
        setCurrentEmail(null);
        setEmailSenders([]);
        setEmailArchives([]);
        loadEmailSenders(currentEmailAccount.folderName, folder.folderName);
    };

    // Navigation zu Absender
    const navigateToSender = (sender: EmailSender) => {
        if (!currentEmailAccount || !currentEmailFolder) return;
        setCurrentSender(sender);
        setCurrentEmail(null);
        setEmailArchives([]);
        loadEmailsBySender(currentEmailAccount.folderName, currentEmailFolder.folderName, sender.folderName);
    };

    // Navigation zu einzelner E-Mail
    const navigateToEmail = (email: EmailArchive) => {
        if (!currentEmailAccount || !currentEmailFolder || !currentSender) return;
        setCurrentEmail(email);
        loadEmailFiles(currentEmailAccount.folderName, currentEmailFolder.folderName, currentSender.folderName, email.folderName);
    };

    const navigateToPayslipYear = (year: PayslipYear) => {
        setCurrentPayslipYear(year);
        setCurrentPayslipEmployee(null);
        setPayslipEmployees([]);
        setPayslipFiles([]);
        loadPayslipEmployees(year.year);
    };

    const navigateToPayslipEmployee = (employee: PayslipEmployee) => {
        if (!currentPayslipYear) return;
        setCurrentPayslipEmployee(employee);
        setPayslipFiles([]);
        loadPayslipFilesForEmployee(currentPayslipYear.year, employee.folderName);
    };

    const navigateBack = () => {
        if (currentEmail) {
            setCurrentEmail(null);
            setEmailFiles([]);
            setEmailMessageContent(null);
        } else if (currentSender) {
            setCurrentSender(null);
            setEmailArchives([]);
        } else if (currentEmailFolder) {
            // Zurück zur Ordner-Liste
            setCurrentEmailFolder(null);
            setEmailSenders([]);
        } else if (currentEmailAccount) {
            // Zurück zur Konto-Liste
            setCurrentEmailAccount(null);
            setEmailFolders([]);
        } else if (currentProjectSubfolder) {
            setCurrentProjectSubfolder(null);
            setProjectFiles([]);
        } else if (currentProject) {
            setCurrentProject(null);
        } else if (currentFolder) {
            setCurrentFolder(null);
            setFiles([]);
            setProjectArchives([]);
            setEmailFolders([]);
            setEmailSenders([]);
            setEmailAccounts([]);
        }
    };

    // ===== BREADCRUMB =====
    
    const renderBreadcrumb = () => {
        const crumbs = [
            { label: 'Alle Ordner', onClick: () => { setCurrentFolder(null); setCurrentProject(null); setCurrentProjectSubfolder(null); setCurrentEmailAccount(null); setCurrentEmailFolder(null); setCurrentSender(null); setCurrentEmail(null); setCurrentPayslipYear(null); setCurrentPayslipEmployee(null); setFiles([]); setProjectFiles([]); setEmailAccounts([]); setEmailFolders([]); setEmailSenders([]); setEmailArchives([]); setEmailFiles([]); setPayslipYears([]); setPayslipEmployees([]); setPayslipFiles([]); }, active: !currentFolder }
        ];

        if (currentFolder) {
            const folder = folders.find(f => f.name === currentFolder);
            crumbs.push({ label: folder?.label || currentFolder, onClick: () => navigateToFolder(currentFolder), active: !currentProject && !currentEmailAccount && !currentSender && !currentPayslipYear });
        }

        if (currentProject) {
            crumbs.push({ label: `${currentProject.costCenter} - ${currentProject.name}`, onClick: () => navigateToProject(currentProject), active: !currentProjectSubfolder });
        }

        if (currentProjectSubfolder) {
            const config = PROJECT_SUBFOLDER_LABELS[currentProjectSubfolder.replace('/', '_')];
            crumbs.push({ label: config?.label || currentProjectSubfolder, onClick: () => {}, active: true });
        }

        // E-Mail-Konto Breadcrumb
        if (currentEmailAccount) {
            crumbs.push({ label: currentEmailAccount.emailAddress, onClick: () => { setCurrentEmailFolder(null); setCurrentSender(null); setCurrentEmail(null); setEmailSenders([]); setEmailArchives([]); setEmailFiles([]); loadEmailFolders(currentEmailAccount.folderName); }, active: !currentEmailFolder && !currentSender && !currentEmail });
        }

        // E-Mail-Ordner Breadcrumb (Posteingang, Gesendet, etc.)
        if (currentEmailFolder) {
            crumbs.push({ label: currentEmailFolder.displayName, onClick: () => { setCurrentSender(null); setCurrentEmail(null); setEmailArchives([]); setEmailFiles([]); if (currentEmailAccount) loadEmailSenders(currentEmailAccount.folderName, currentEmailFolder.folderName); }, active: !currentSender && !currentEmail });
        }

        if (currentSender) {
            crumbs.push({ label: currentSender.emailAddress, onClick: () => navigateToSender(currentSender), active: !currentEmail });
        }

        if (currentEmail) {
            crumbs.push({ label: currentEmail.subject || 'E-Mail', onClick: () => {}, active: true });
        }

        if (currentPayslipYear) {
            crumbs.push({ label: currentPayslipYear.year, onClick: () => navigateToPayslipYear(currentPayslipYear), active: !currentPayslipEmployee });
        }

        if (currentPayslipEmployee) {
            crumbs.push({ label: currentPayslipEmployee.displayName, onClick: () => {}, active: true });
        }

        return (
            <div className="flex items-center gap-2 text-sm flex-wrap">
                {crumbs.map((crumb, idx) => (
                    <React.Fragment key={idx}>
                        {idx > 0 && <ChevronRight className="w-4 h-4 text-slate-300" />}
                        <button 
                            onClick={crumb.onClick}
                            className={`px-2 py-1 rounded hover:bg-slate-100 ${crumb.active ? 'bg-indigo-50 text-indigo-700 font-medium' : 'text-slate-500'}`}
                        >
                            {idx === 0 && <Home className="w-4 h-4 inline mr-1" />}
                            {crumb.label}
                        </button>
                    </React.Fragment>
                ))}
            </div>
        );
    };

    // ===== RENDER CONTENT =====
    
    const renderContent = () => {
        // Level 1: Alle Ordner
        if (!currentFolder) {
            return viewMode === 'grid' ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {folders.map(folder => { 
                        const Icon = getFolderIcon(folder.icon); 
                        const colorClass = getFolderColor(folder.color); 
                        return (
                            <div key={folder.name} className="group relative flex flex-col items-center p-6 rounded-xl border-2 border-slate-100 hover:border-indigo-300 hover:shadow-lg transition-all cursor-pointer bg-white" onClick={() => navigateToFolder(folder.name)}>
                                <div className={`p-4 rounded-xl ${colorClass} mb-3 group-hover:scale-110 transition-transform`}><Icon className="w-8 h-8" /></div>
                                <h3 className="font-semibold text-slate-900 text-center">{folder.label}</h3>
                                <p className="text-sm text-slate-500 mt-1">{folder.name === 'projekte' ? `${folder.projectCount || 0} Projekte` : folder.name === 'emails' ? `${folder.fileCount} Absender` : folder.name === 'lohnzettel' ? `${folder.fileCount} Jahre` : `${folder.fileCount} Dateien`}</p>
                                <p className="text-xs text-slate-400">{formatSize(folder.totalSize)}</p>
                                {folder.isCustom && <><span className="absolute top-2 left-2 px-1.5 py-0.5 bg-amber-100 text-amber-600 rounded text-[10px] font-medium">EIGENER</span><button onClick={(e) => { e.stopPropagation(); deleteFolder(folder); }} className="absolute top-2 right-2 p-1.5 bg-white rounded-lg shadow opacity-0 group-hover:opacity-100 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5 text-red-500" /></button></>}
                                {folder.isSystem && <span className="absolute top-2 left-2 px-1.5 py-0.5 bg-slate-100 text-slate-500 rounded text-[10px] font-medium">SYSTEM</span>}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Ordner</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Dateien</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Größe</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Typ</th><th className="px-4 py-3 text-right text-xs font-semibold text-slate-600">Aktionen</th></tr>
                    </thead>
                    <tbody>{folders.map((folder, idx) => { const Icon = getFolderIcon(folder.icon); const colorClass = getFolderColor(folder.color); return (
                        <tr key={folder.name} className={`border-b border-slate-100 hover:bg-slate-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`} onClick={() => navigateToFolder(folder.name)}>
                            <td className="px-4 py-3"><div className="flex items-center gap-3"><div className={`p-2 rounded-lg ${colorClass}`}><Icon className="w-5 h-5" /></div><span className="font-medium text-slate-900">{folder.label}</span></div></td>
                            <td className="px-4 py-3 text-sm text-slate-600">{folder.name === 'projekte' ? `${folder.projectCount || 0} Projekte` : folder.name === 'emails' ? `${folder.fileCount} Absender` : folder.name === 'lohnzettel' ? `${folder.fileCount} Jahre` : folder.fileCount}</td>
                            <td className="px-4 py-3 text-sm text-slate-600">{formatSize(folder.totalSize)}</td>
                            <td className="px-4 py-3">{folder.isCustom ? <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded text-xs">Eigener</span> : <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded text-xs">System</span>}</td>
                            <td className="px-4 py-3 text-right">{folder.isCustom && <button onClick={(e) => { e.stopPropagation(); deleteFolder(folder); }} className="p-2 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4 text-red-500" /></button>}</td>
                        </tr>
                    );})}
                    </tbody>
                </table>
            );
        }

        // Level 2: Projekte-Ordner → Zeige Projekt-Akten
        if (currentFolder === 'projekte' && !currentProject) {
            if (projectArchives.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Building2 className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Noch keine Projekt-Akten</p>
                        <p className="text-sm text-slate-400 mt-1">Projekt-Akten werden automatisch erstellt wenn Dokumente Projekten zugewiesen werden</p>
                        <button onClick={syncArchive} className="mt-4 flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
                            <RefreshCcw className="w-4 h-4" /> Jetzt synchronisieren
                        </button>
                    </div>
                );
            }

            return viewMode === 'grid' ? (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    {projectArchives.map(project => (
                        <div key={project.folderName} className="group relative flex flex-col p-5 rounded-xl border-2 border-slate-100 hover:border-indigo-300 hover:shadow-lg transition-all cursor-pointer bg-white" onClick={() => navigateToProject(project)}>
                            <button onClick={(e) => { e.stopPropagation(); deleteProjectArchive(project); }} className="absolute top-2 right-2 p-1.5 bg-white rounded-lg shadow opacity-0 group-hover:opacity-100 hover:bg-red-50 transition-opacity" title="Projektarchiv löschen"><Trash2 className="w-3.5 h-3.5 text-red-500" /></button>
                            <div className="flex items-start gap-3 mb-3">
                                <div className="p-3 rounded-xl bg-purple-100 text-purple-700 group-hover:scale-110 transition-transform"><Building2 className="w-6 h-6" /></div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs text-purple-600 font-medium">{project.costCenter}</p>
                                    <h3 className="font-semibold text-slate-900 truncate">{project.name}</h3>
                                </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-center">
                                <div className="bg-red-50 rounded-lg p-2"><p className="text-lg font-bold text-red-700">{project.subfolderStats.eingangsrechnungen || 0}</p><p className="text-[10px] text-red-600">ER</p></div>
                                <div className="bg-green-50 rounded-lg p-2"><p className="text-lg font-bold text-green-700">{project.subfolderStats.ausgangsrechnungen || 0}</p><p className="text-[10px] text-green-600">AR</p></div>
                                <div className="bg-amber-50 rounded-lg p-2"><p className="text-lg font-bold text-amber-700">{project.subfolderStats.angebote || 0}</p><p className="text-[10px] text-amber-600">Ang.</p></div>
                            </div>
                            <div className="flex justify-between mt-3 text-xs text-slate-500"><span>{project.fileCount} Dateien</span><span>{formatSize(project.totalSize)}</span></div>
                        </div>
                    ))}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Projekt</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">ER</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">AR</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Ang.</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Gesamt</th><th className="px-4 py-3 w-12"></th></tr>
                    </thead>
                    <tbody>{projectArchives.map((project, idx) => (
                        <tr key={project.folderName} className={`group border-b border-slate-100 hover:bg-slate-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`} onClick={() => navigateToProject(project)}>
                            <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="p-2 rounded-lg bg-purple-100 text-purple-700"><Building2 className="w-5 h-5" /></div><div><p className="text-xs text-purple-600 font-medium">{project.costCenter}</p><p className="font-medium text-slate-900">{project.name}</p></div></div></td>
                            <td className="px-4 py-3"><span className="px-2 py-1 bg-red-100 text-red-700 rounded">{project.subfolderStats.eingangsrechnungen || 0}</span></td>
                            <td className="px-4 py-3"><span className="px-2 py-1 bg-green-100 text-green-700 rounded">{project.subfolderStats.ausgangsrechnungen || 0}</span></td>
                            <td className="px-4 py-3"><span className="px-2 py-1 bg-amber-100 text-amber-700 rounded">{project.subfolderStats.angebote || 0}</span></td>
                            <td className="px-4 py-3 text-sm text-slate-600">{project.fileCount}</td>
                            <td className="px-4 py-3"><button onClick={(e) => { e.stopPropagation(); deleteProjectArchive(project); }} className="p-1.5 hover:bg-red-50 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 className="w-4 h-4 text-red-400 hover:text-red-600" /></button></td>
                        </tr>
                    ))}</tbody>
                </table>
            );
        }

        // Level 3: Projekt-Akte → Zeige Unterordner
        if (currentProject && !currentProjectSubfolder) {
            const mainSubfolders = ['eingangsrechnungen', 'ausgangsrechnungen', 'subangebote', 'angebote', 'bautagebuch'];
            return (
                <div className="space-y-6">
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                        {mainSubfolders.map(sf => {
                            const config = PROJECT_SUBFOLDER_LABELS[sf];
                            const Icon = config?.icon || FolderOpen;
                            const fileCount = currentProject.subfolderStats[sf] || 0;
                            return (
                                <div key={sf} onClick={() => navigateToProjectSubfolder(sf)} className="group flex flex-col items-center p-4 rounded-xl border-2 border-slate-100 hover:border-indigo-300 hover:shadow-lg transition-all cursor-pointer bg-white">
                                    <div className={`p-3 rounded-xl ${config?.color || 'bg-slate-100'} mb-2 group-hover:scale-110 transition-transform`}><Icon className="w-6 h-6" /></div>
                                    <h3 className="font-medium text-slate-900 text-center text-sm">{config?.label || sf}</h3>
                                    <p className="text-xs text-slate-500 mt-1">{fileCount} Dateien</p>
                                </div>
                            );
                        })}
                    </div>
                    <div className="bg-slate-50 rounded-xl p-4">
                        <h3 className="font-medium text-slate-700 mb-3 flex items-center gap-2"><FileBox className="w-5 h-5" /> Dokumente</h3>
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                            {(() => {
                                const fixedDocs = ['plaene', 'baugenehmigungen', 'kauf', 'verkauf', 'sonstiges'];
                                // Dynamisch custom Ordner aus Backend-Daten
                                const backendFolders = (currentProject as any).dokumenteSubfolders || {};
                                const allDocFolders = [...new Set([...fixedDocs, ...Object.keys(backendFolders)])];
                                
                                return allDocFolders.map(docSub => {
                                    const key = `dokumente_${docSub}`;
                                    const config = PROJECT_SUBFOLDER_LABELS[key];
                                    const Icon = config?.icon || FolderOpen;
                                    const isCustom = !fixedDocs.includes(docSub);
                                    const fileCount = backendFolders[docSub] || currentProject.subfolderStats[key] || 0;
                                    return (
                                        <div key={docSub} onClick={() => navigateToProjectSubfolder(`dokumente/${docSub}`)} className={`flex items-center gap-3 p-3 rounded-lg border ${isCustom ? 'border-blue-200 bg-blue-50/50' : 'border-slate-200'} hover:border-indigo-300 hover:bg-white transition-all cursor-pointer`}>
                                            <div className={`p-2 rounded-lg ${config?.color || (isCustom ? 'bg-blue-100 text-blue-700' : 'bg-slate-100')}`}><Icon className="w-4 h-4" /></div>
                                            <div><p className="text-sm font-medium text-slate-700">{config?.label || docSub.charAt(0).toUpperCase() + docSub.slice(1).replace(/-/g, ' ')}</p><p className="text-xs text-slate-500">{fileCount} Dateien</p></div>
                                        </div>
                                    );
                                });
                            })()}
                        </div>
                    </div>
                </div>
            );
        }

        // Level 4: Projekt-Unterordner → Zeige Unterordner + Dateien
        if (currentProject && currentProjectSubfolder) {
            return (
                <div>
                    {/* Unter-Unterordner anzeigen */}
                    {projectSubfolders.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-4">
                            {projectSubfolders.map(sf => (
                                <button key={sf.name} onClick={() => navigateToProjectSubfolder(`${currentProjectSubfolder}/${sf.name}`)} 
                                    className="flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-all text-sm">
                                    <FolderOpen className="w-4 h-4 text-blue-500" />
                                    <span className="font-medium text-slate-700">{sf.name}</span>
                                    <span className="text-xs text-slate-400">({sf.fileCount})</span>
                                </button>
                            ))}
                        </div>
                    )}
                    {projectFiles.length === 0 && projectSubfolders.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                            <FolderOpen className="w-12 h-12 mb-3 text-slate-300" />
                            <p>Keine Dateien in diesem Ordner</p>
                            <p className="text-sm text-slate-400 mt-2">Dateien werden automatisch synchronisiert wenn dem Projekt zugewiesen</p>
                        </div>
                    ) : projectFiles.length > 0 ? renderFileList(projectFiles, true) : null}
                </div>
            );
        }

        // ===== E-MAIL ARCHIV (4 Ebenen: Konto → Ordner → Absender → E-Mail) =====
        
        // Level 0: Konto-Liste
        if (currentFolder === 'emails' && !currentEmailAccount) {
            if (emailAccounts.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Mail className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Noch keine E-Mails archiviert</p>
                        <p className="text-sm text-slate-400 mt-1">Klicken Sie auf den Button um den KI-Posteingang zu archivieren</p>
                        <button onClick={() => syncEmails()} disabled={emailSyncing} className="mt-4 flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
                            <Mail className={`w-4 h-4 ${emailSyncing ? 'animate-pulse' : ''}`} /> 
                            {emailSyncing ? 'Archiviere...' : 'KI-Posteingang archivieren'}
                        </button>
                    </div>
                );
            }

            // Suche auf Konten anwenden
            const filteredAccounts = searchQuery 
                ? emailAccounts.filter(a => a.emailAddress.toLowerCase().includes(searchQuery.toLowerCase()))
                : emailAccounts;

            if (filteredAccounts.length === 0 && searchQuery) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Search className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine Konten gefunden für "{searchQuery}"</p>
                    </div>
                );
            }

            return viewMode === 'grid' ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {filteredAccounts.map(account => (
                        <div key={account.folderName} onClick={() => { setCurrentEmailAccount(account); loadEmailFolders(account.folderName); }} className="group flex flex-col p-4 rounded-xl border-2 border-slate-100 hover:border-blue-300 hover:shadow-lg transition-all cursor-pointer bg-white">
                            <div className="flex items-center gap-3 mb-3">
                                <div className="p-3 rounded-xl bg-blue-100 text-blue-700 group-hover:scale-110 transition-transform">
                                    <Mail className="w-6 h-6" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="font-semibold text-slate-900 truncate text-sm" title={account.emailAddress}>
                                        {account.emailAddress}
                                    </h3>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-center text-xs">
                                <div className="bg-blue-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-blue-700">{account.emailCount}</p>
                                    <p className="text-blue-600">E-Mails</p>
                                </div>
                                <div className="bg-slate-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-slate-700">{account.folderCount}</p>
                                    <p className="text-slate-600">Ordner</p>
                                </div>
                            </div>
                            <p className="text-xs text-slate-400 mt-2 text-center">{formatSize(account.totalSize)}</p>
                        </div>
                    ))}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">E-Mail-Konto</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">E-Mails</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Ordner</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Größe</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredAccounts.map((account, idx) => (
                            <tr key={account.folderName} onClick={() => { setCurrentEmailAccount(account); loadEmailFolders(account.folderName); }} className={`border-b border-slate-100 hover:bg-blue-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-blue-100 text-blue-700"><Mail className="w-5 h-5" /></div>
                                        <span className="font-medium text-slate-900">{account.emailAddress}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-blue-100 text-blue-700 rounded">{account.emailCount}</span></td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-slate-100 text-slate-700 rounded">{account.folderCount}</span></td>
                                <td className="px-4 py-3 text-sm text-slate-600">{formatSize(account.totalSize)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }
        
        // Level 1: Ordner-Liste (Posteingang, Gesendet, Spam, etc.)
        if (currentFolder === 'emails' && currentEmailAccount && !currentEmailFolder) {
            if (emailFolders.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Folder className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine Ordner in diesem Konto</p>
                        <p className="text-sm text-slate-400 mt-1">Archivieren Sie E-Mails aus dem KI-Posteingang</p>
                    </div>
                );
            }

            const getFolderIcon = (name: string) => {
                const lower = name.toLowerCase();
                if (lower.includes('posteingang') || lower.includes('inbox')) return <Mail className="w-6 h-6" />;
                if (lower.includes('gesendet') || lower.includes('sent')) return <Send className="w-6 h-6" />;
                if (lower.includes('spam') || lower.includes('junk')) return <AlertTriangle className="w-6 h-6" />;
                if (lower.includes('papierkorb') || lower.includes('trash')) return <Trash2 className="w-6 h-6" />;
                if (lower.includes('entwu') || lower.includes('draft')) return <Edit className="w-6 h-6" />;
                if (lower.includes('archiv')) return <Archive className="w-6 h-6" />;
                return <Folder className="w-6 h-6" />;
            };

            // Suche auf Ordner anwenden
            const filteredFolders = searchQuery 
                ? emailFolders.filter(f => f.displayName.toLowerCase().includes(searchQuery.toLowerCase()))
                : emailFolders;

            if (filteredFolders.length === 0 && searchQuery) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Search className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine Ordner gefunden für "{searchQuery}"</p>
                    </div>
                );
            }

            return viewMode === 'grid' ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {filteredFolders.map(folder => (
                        <div key={folder.folderName} onClick={() => navigateToEmailFolder(folder)} className="group flex flex-col p-4 rounded-xl border-2 border-slate-100 hover:border-blue-300 hover:shadow-lg transition-all cursor-pointer bg-white">
                            <div className="flex items-center gap-3 mb-3">
                                <div className="p-3 rounded-xl bg-indigo-100 text-indigo-700 group-hover:scale-110 transition-transform">
                                    {getFolderIcon(folder.displayName)}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="font-semibold text-slate-900 truncate text-sm">
                                        {folder.displayName}
                                    </h3>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-center text-xs">
                                <div className="bg-blue-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-blue-700">{folder.emailCount}</p>
                                    <p className="text-blue-600">E-Mails</p>
                                </div>
                                <div className="bg-orange-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-orange-700">{folder.attachmentCount}</p>
                                    <p className="text-orange-600">Anhänge</p>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Ordner</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">E-Mails</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Absender</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Anhänge</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredFolders.map((folder, idx) => (
                            <tr key={folder.folderName} onClick={() => navigateToEmailFolder(folder)} className={`border-b border-slate-100 hover:bg-blue-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700">{getFolderIcon(folder.displayName)}</div>
                                        <span className="font-medium text-slate-900">{folder.displayName}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-blue-100 text-blue-700 rounded">{folder.emailCount}</span></td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-slate-100 text-slate-700 rounded">{folder.senderCount}</span></td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-orange-100 text-orange-700 rounded">{folder.attachmentCount}</span></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }
        
        // Level 2: Absender-Liste (innerhalb eines Ordners)
        if (currentFolder === 'emails' && currentEmailAccount && currentEmailFolder && !currentSender) {
            if (emailSenders.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Users className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine E-Mails in diesem Ordner</p>
                    </div>
                );
            }

            // Suche auf Absender anwenden
            const filteredSenders = searchQuery 
                ? emailSenders.filter(s => s.emailAddress.toLowerCase().includes(searchQuery.toLowerCase()))
                : emailSenders;

            if (filteredSenders.length === 0 && searchQuery) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Search className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine Absender gefunden für "{searchQuery}"</p>
                    </div>
                );
            }

            return viewMode === 'grid' ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {filteredSenders.map(sender => (
                        <div key={sender.folderName} onClick={() => navigateToSender(sender)} className="group flex flex-col p-4 rounded-xl border-2 border-slate-100 hover:border-blue-300 hover:shadow-lg transition-all cursor-pointer bg-white">
                            <div className="flex items-center gap-3 mb-3">
                                <div className="p-3 rounded-xl bg-blue-100 text-blue-700 group-hover:scale-110 transition-transform">
                                    <Users className="w-6 h-6" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="font-semibold text-slate-900 truncate text-sm" title={sender.emailAddress}>
                                        {sender.emailAddress}
                                    </h3>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-center text-xs">
                                <div className="bg-blue-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-blue-700">{sender.emailCount}</p>
                                    <p className="text-blue-600">E-Mails</p>
                                </div>
                                <div className="bg-slate-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-slate-700">{sender.attachmentCount}</p>
                                    <p className="text-slate-600">Anhänge</p>
                                </div>
                            </div>
                            <p className="text-xs text-slate-400 mt-2 text-center">{formatSize(sender.totalSize)}</p>
                        </div>
                    ))}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Absender</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">E-Mails</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Anhänge</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Größe</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredSenders.map((sender, idx) => (
                            <tr key={sender.folderName} onClick={() => navigateToSender(sender)} className={`border-b border-slate-100 hover:bg-blue-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-blue-100 text-blue-700"><Users className="w-5 h-5" /></div>
                                        <span className="font-medium text-slate-900">{sender.emailAddress}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-blue-100 text-blue-700 rounded">{sender.emailCount}</span></td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-slate-100 text-slate-700 rounded">{sender.attachmentCount}</span></td>
                                <td className="px-4 py-3 text-sm text-slate-600">{formatSize(sender.totalSize)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }

        // Level 3: E-Mail-Liste eines Absenders
        if (currentFolder === 'emails' && currentSender && !currentEmail) {
            if (emailArchives.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Mail className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine E-Mails von diesem Absender</p>
                    </div>
                );
            }

            // Suche auf E-Mails anwenden (Betreff)
            const filteredEmails = searchQuery 
                ? emailArchives.filter(e => e.subject.toLowerCase().includes(searchQuery.toLowerCase()))
                : emailArchives;

            if (filteredEmails.length === 0 && searchQuery) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Search className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine E-Mails gefunden für "{searchQuery}"</p>
                    </div>
                );
            }

            return viewMode === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredEmails.map(email => (
                        <div key={email.folderName} onClick={() => navigateToEmail(email)} className="group flex flex-col p-4 rounded-xl border-2 border-slate-100 hover:border-blue-300 hover:shadow-lg transition-all cursor-pointer bg-white">
                            <div className="flex items-start gap-3 mb-3">
                                <div className="p-3 rounded-xl bg-blue-100 text-blue-700 group-hover:scale-110 transition-transform">
                                    <Mail className="w-6 h-6" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs text-blue-600 font-medium">
                                        {new Date(email.date).toLocaleDateString('de-DE')} {new Date(email.date).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
                                    </p>
                                    <h3 className="font-semibold text-slate-900 truncate" title={email.subject}>
                                        {email.subject || '(Kein Betreff)'}
                                    </h3>
                                </div>
                            </div>
                            <div className="flex items-center justify-between text-xs text-slate-500">
                                <span className="flex items-center gap-1">📎 {email.attachmentCount} Anhänge</span>
                                <span>{formatSize(email.totalSize)}</span>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Betreff</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Datum</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Anhänge</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Größe</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredEmails.map((email, idx) => (
                            <tr key={email.folderName} onClick={() => navigateToEmail(email)} className={`border-b border-slate-100 hover:bg-blue-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-blue-100 text-blue-700"><Mail className="w-5 h-5" /></div>
                                        <span className="font-medium text-slate-900 truncate max-w-xs">{email.subject || '(Kein Betreff)'}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3 text-sm text-slate-600">
                                    {new Date(email.date).toLocaleDateString('de-DE')} {new Date(email.date).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
                                </td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-slate-100 text-slate-700 rounded text-sm">📎 {email.attachmentCount}</span></td>
                                <td className="px-4 py-3 text-sm text-slate-600">{formatSize(email.totalSize)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }

        // Level 4: Einzelne E-Mail: Nachricht + Anhänge
        if (currentFolder === 'emails' && currentSender && currentEmail) {
            return (
                <div className="space-y-4">
                    {/* E-Mail Header */}
                    <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl p-6">
                        <h2 className="text-xl font-semibold mb-2">{currentEmail.subject || '(Kein Betreff)'}</h2>
                        <div className="flex items-center gap-4 text-blue-100 text-sm flex-wrap">
                            <span>👤 {currentSender.emailAddress}</span>
                            <span>📅 {new Date(currentEmail.date).toLocaleDateString('de-DE')} {new Date(currentEmail.date).toLocaleTimeString('de-DE')}</span>
                            <span>📎 {currentEmail.attachmentCount} Anhänge</span>
                        </div>
                    </div>

                    {/* Anhänge */}
                    {emailFiles.filter(f => !f.isMessage).length > 0 && (
                        <div className="bg-slate-50 rounded-xl p-4">
                            <h3 className="font-semibold text-slate-700 mb-3 flex items-center gap-2">
                                📎 Anhänge ({emailFiles.filter(f => !f.isMessage).length})
                            </h3>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                {emailFiles.filter(f => !f.isMessage).map(file => (
                                    <a 
                                        key={file.name} 
                                        href={getUploadUrl(file.path)} 
                                        target="_blank" 
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-3 p-3 bg-white rounded-lg border border-slate-200 hover:border-blue-300 hover:shadow transition-all"
                                    >
                                        {getFileIcon(file.mimeType)}
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-slate-700 truncate">{file.name}</p>
                                            <p className="text-xs text-slate-500">{formatSize(file.size)}</p>
                                        </div>
                                        <Download className="w-4 h-4 text-slate-400" />
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* E-Mail Inhalt */}
                    {emailMessageContent ? (
                        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                            <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                                <span className="text-sm font-medium text-slate-600">📧 E-Mail-Inhalt</span>
                                <a 
                                    href={getUploadUrl(`/uploads/dokumentenarchiv/emails/${currentSender.folderName}/${currentEmail.folderName}/nachricht.html`)} 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                                >
                                    <Eye className="w-3 h-3" /> In neuem Tab öffnen
                                </a>
                            </div>
                            <iframe 
                                srcDoc={emailMessageContent}
                                className="w-full h-[500px] border-0"
                                title="E-Mail Inhalt"
                                sandbox="allow-same-origin"
                            />
                        </div>
                    ) : (
                        <div className="bg-slate-50 rounded-xl p-8 text-center text-slate-500">
                            <FileText className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                            <p>Kein E-Mail-Inhalt verfügbar</p>
                        </div>
                    )}
                </div>
            );
        }

        // ===== LOHNZETTEL ARCHIV =====
        
        // Level 1: Jahre-Liste
        if (currentFolder === 'lohnzettel' && !currentPayslipYear) {
            if (payslipYears.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Wallet className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Noch keine Lohnzettel archiviert</p>
                        <p className="text-sm text-slate-400 mt-1">Importiere Lohnzettel im Lohnverrechnungs-Modul</p>
                    </div>
                );
            }

            return viewMode === 'grid' ? (
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                    {payslipYears.map(year => (
                        <div key={year.year} onClick={() => navigateToPayslipYear(year)} className="group flex flex-col items-center p-6 rounded-xl border-2 border-slate-100 hover:border-pink-300 hover:shadow-lg transition-all cursor-pointer bg-white">
                            <div className="p-4 rounded-xl bg-pink-100 text-pink-700 mb-3 group-hover:scale-110 transition-transform">
                                <Calendar className="w-8 h-8" />
                            </div>
                            <h3 className="text-2xl font-bold text-slate-900">{year.year}</h3>
                            <div className="grid grid-cols-2 gap-2 mt-3 text-center text-xs w-full">
                                <div className="bg-pink-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-pink-700">{year.employeeCount}</p>
                                    <p className="text-pink-600">MA</p>
                                </div>
                                <div className="bg-slate-50 rounded-lg p-2">
                                    <p className="text-lg font-bold text-slate-700">{year.fileCount}</p>
                                    <p className="text-slate-600">Dateien</p>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Jahr</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Mitarbeiter</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Dateien</th>
                        </tr>
                    </thead>
                    <tbody>
                        {payslipYears.map((year, idx) => (
                            <tr key={year.year} onClick={() => navigateToPayslipYear(year)} className={`border-b border-slate-100 hover:bg-pink-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-pink-100 text-pink-700"><Calendar className="w-5 h-5" /></div>
                                        <span className="text-xl font-bold text-slate-900">{year.year}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-pink-100 text-pink-700 rounded">{year.employeeCount}</span></td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-slate-100 text-slate-700 rounded">{year.fileCount}</span></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }

        // Level 2: Mitarbeiter-Liste in einem Jahr
        if (currentFolder === 'lohnzettel' && currentPayslipYear && !currentPayslipEmployee) {
            if (payslipEmployees.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <Users className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine Mitarbeiter in {currentPayslipYear.year}</p>
                    </div>
                );
            }

            return viewMode === 'grid' ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {payslipEmployees.map(emp => (
                        <div key={emp.folderName} onClick={() => navigateToPayslipEmployee(emp)} className="group flex flex-col p-4 rounded-xl border-2 border-slate-100 hover:border-pink-300 hover:shadow-lg transition-all cursor-pointer bg-white">
                            <div className="flex items-center gap-3 mb-3">
                                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-pink-500 to-rose-600 flex items-center justify-center text-white font-bold text-lg">
                                    {emp.firstName?.[0] || ''}{emp.lastName?.[0] || '?'}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="font-semibold text-slate-900 truncate">{emp.displayName}</h3>
                                    <p className="text-sm text-slate-500">{emp.fileCount} Lohnzettel</p>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Mitarbeiter</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Lohnzettel</th>
                        </tr>
                    </thead>
                    <tbody>
                        {payslipEmployees.map((emp, idx) => (
                            <tr key={emp.folderName} onClick={() => navigateToPayslipEmployee(emp)} className={`border-b border-slate-100 hover:bg-pink-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-pink-500 to-rose-600 flex items-center justify-center text-white font-bold">
                                            {emp.firstName?.[0] || ''}{emp.lastName?.[0] || '?'}
                                        </div>
                                        <span className="font-medium text-slate-900">{emp.displayName}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3"><span className="px-2 py-1 bg-pink-100 text-pink-700 rounded">{emp.fileCount}</span></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }

        // Level 3: Lohnzettel eines Mitarbeiters
        if (currentFolder === 'lohnzettel' && currentPayslipYear && currentPayslipEmployee) {
            if (payslipFiles.length === 0) {
                return (
                    <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                        <FileText className="w-12 h-12 mb-3 text-slate-300" />
                        <p>Keine Lohnzettel vorhanden</p>
                    </div>
                );
            }
            return renderFileList(payslipFiles, true);
        }

        // Normal: Dateien in Ordner
        if (files.length === 0) {
            return (
                <div className="flex flex-col items-center justify-center h-48 text-slate-500">
                    <FolderOpen className="w-12 h-12 mb-3 text-slate-300" />
                    <p>Keine Dateien</p>
                    <button onClick={() => setShowUploadModal(true)} className="mt-4 flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"><Upload className="w-4 h-4" /> Hochladen</button>
                </div>
            );
        }
        return renderFileList(files, true);
    };

    const renderFileList = (fileList: ArchiveFile[], canDelete: boolean) => {
        return viewMode === 'list' ? (
            <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Name</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Größe</th><th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">Datum</th><th className="px-4 py-3 text-right text-xs font-semibold text-slate-600">Aktionen</th></tr>
                </thead>
                <tbody>{fileList.map((file, idx) => (
                    <tr key={file.name} className={`border-b border-slate-100 hover:bg-slate-50 cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`} onClick={() => setSelectedFile(file)}>
                        <td className="px-4 py-3"><div className="flex items-center gap-3">{file.isImage ? <img src={getUploadUrl(file.path)} alt={file.name} className="w-8 h-8 object-cover rounded" /> : getFileIcon(file.mimeType)}<span className="font-medium text-slate-900 text-sm">{file.name}</span></div></td>
                        <td className="px-4 py-3 text-sm text-slate-600">{formatSize(file.size)}</td>
                        <td className="px-4 py-3 text-sm text-slate-600">{formatDate(file.modifiedAt)}</td>
                        <td className="px-4 py-3"><div className="flex items-center justify-end gap-1">
                            <button onClick={(e) => { e.stopPropagation(); setSelectedFile(file); }} className="p-2 hover:bg-slate-100 rounded-lg"><Eye className="w-4 h-4" /></button>
                            <button onClick={(e) => { e.stopPropagation(); window.open(getUploadUrl(file.path), '_blank'); }} className="p-2 hover:bg-slate-100 rounded-lg"><Download className="w-4 h-4 text-indigo-600" /></button>
                            {canDelete && <button onClick={(e) => { e.stopPropagation(); deleteFile(file); }} className="p-2 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4 text-red-500" /></button>}
                        </div></td>
                    </tr>
                ))}</tbody>
            </table>
        ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">{fileList.map(file => (
                <div key={file.name} className="group relative flex flex-col items-center p-4 rounded-xl border border-slate-200 hover:border-indigo-300 hover:shadow-md transition-all cursor-pointer" onClick={() => setSelectedFile(file)}>
                    <div className="w-16 h-16 flex items-center justify-center mb-3">{file.isImage ? <img src={getUploadUrl(file.path)} alt={file.name} className="w-16 h-16 object-cover rounded-lg" /> : getFileIcon(file.mimeType, 'lg')}</div>
                    <p className="text-xs font-medium text-slate-700 text-center truncate w-full">{file.name.length > 20 ? file.name.slice(0, 17) + '...' : file.name}</p>
                    <p className="text-xs text-slate-400 mt-1">{formatSize(file.size)}</p>
                    <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                        <button onClick={(e) => { e.stopPropagation(); window.open(getUploadUrl(file.path), '_blank'); }} className="p-1.5 bg-white rounded-lg shadow hover:bg-indigo-50"><Download className="w-3.5 h-3.5 text-indigo-600" /></button>
                        {canDelete && <button onClick={(e) => { e.stopPropagation(); deleteFile(file); }} className="p-1.5 bg-white rounded-lg shadow hover:bg-red-50"><Trash2 className="w-3.5 h-3.5 text-red-500" /></button>}
                    </div>
                </div>
            ))}</div>
        );
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-6">
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 rounded-lg"><Archive className="w-6 h-6 text-indigo-600" /></div>
                        <div><h1 className="text-2xl font-bold text-slate-900">Dokumentenarchiv</h1><p className="text-sm text-slate-500">Zentrale Bibliothek aller Dokumente</p></div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button onClick={syncArchive} disabled={syncing} className="flex items-center gap-2 px-3 py-2 text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-50"><RefreshCcw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />Sync</button>
                        {currentFolder === 'emails' && (
                            <>
                                <button 
                                    onClick={() => syncEmails(false)} 
                                    disabled={emailSyncing} 
                                    className="flex items-center gap-2 px-3 py-2 bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg disabled:opacity-50"
                                    title="Archiviert neue E-Mails aus dem KI-Posteingang"
                                >
                                    <Mail className={`w-4 h-4 ${emailSyncing ? 'animate-bounce' : ''}`} />
                                    {emailSyncing ? 'Archiviere...' : 'KI-Posteingang archivieren'}
                                </button>
                                <button 
                                    onClick={() => {
                                        if (confirm('⚠️ Archiv löschen und komplett neu aufbauen?\n\nDies löscht alle archivierten E-Mails und baut das Archiv neu aus dem KI-Posteingang auf.')) {
                                            syncEmails(true);
                                        }
                                    }} 
                                    disabled={emailSyncing} 
                                    className="flex items-center gap-2 px-2 py-2 text-orange-600 hover:bg-orange-100 rounded-lg disabled:opacity-50"
                                    title="Archiv löschen und komplett neu aufbauen"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </>
                        )}
                        <button onClick={() => setShowNewFolderModal(true)} className="flex items-center gap-2 px-3 py-2 text-slate-600 hover:bg-slate-100 rounded-lg"><FolderPlus className="w-4 h-4" />Neuer Ordner</button>
                        {currentFolder && currentFolder !== 'projekte' && !currentProject && (
                            <button onClick={() => { setUploadFile(null); setShowUploadModal(true); }} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"><Upload className="w-4 h-4" />Hochladen</button>
                        )}
                    </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-4 gap-4 mb-6">
                    <div className="bg-slate-50 rounded-lg p-4"><p className="text-2xl font-bold text-slate-900">{folders.length}</p><p className="text-sm text-slate-500">Ordner</p></div>
                    <div className="bg-indigo-50 rounded-lg p-4"><p className="text-2xl font-bold text-indigo-700">{totalStats.files}</p><p className="text-sm text-indigo-600">Dateien</p></div>
                    <div className="bg-emerald-50 rounded-lg p-4"><p className="text-2xl font-bold text-emerald-700">{formatSize(totalStats.size)}</p><p className="text-sm text-emerald-600">Speicher</p></div>
                    <div className="bg-amber-50 rounded-lg p-4"><p className="text-2xl font-bold text-amber-700">{folders.filter(f => f.isCustom).length}</p><p className="text-sm text-amber-600">Eigene Ordner</p></div>
                </div>

                {/* Breadcrumb & Controls */}
                <div className="flex items-center justify-between">
                    {renderBreadcrumb()}
                    <div className="flex items-center gap-2">
                        {(currentFolder && currentFolder !== 'projekte') && (
                            <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" /><input type="text" placeholder="Suchen..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm w-64" /></div>
                        )}
                        <div className="flex bg-slate-100 rounded-lg p-1"><button onClick={() => setViewMode('grid')} className={`p-2 rounded ${viewMode === 'grid' ? 'bg-white shadow-sm' : ''}`}><Grid className="w-4 h-4" /></button><button onClick={() => setViewMode('list')} className={`p-2 rounded ${viewMode === 'list' ? 'bg-white shadow-sm' : ''}`}><List className="w-4 h-4" /></button></div>
                        <button onClick={() => { 
                            if (currentFolder === 'projekte') loadProjectArchives(); 
                            else if (currentFolder === 'emails') { 
                                if (currentEmail && currentSender && currentEmailFolder && currentEmailAccount) {
                                    loadEmailFiles(currentEmailAccount.folderName, currentEmailFolder.folderName, currentSender.folderName, currentEmail.folderName); 
                                } else if (currentSender && currentEmailFolder && currentEmailAccount) {
                                    loadEmailsBySender(currentEmailAccount.folderName, currentEmailFolder.folderName, currentSender.folderName);
                                } else if (currentEmailFolder && currentEmailAccount) {
                                    loadEmailSenders(currentEmailAccount.folderName, currentEmailFolder.folderName);
                                } else if (currentEmailAccount) {
                                    loadEmailFolders(currentEmailAccount.folderName);
                                } else {
                                    loadEmailAccounts(); 
                                }
                            }
                            else if (currentFolder) loadFiles(currentFolder); 
                            else loadFolders(); 
                        }} className="p-2 hover:bg-slate-100 rounded-lg"><RefreshCw className={`w-5 h-5 text-slate-500 ${loading ? 'animate-spin' : ''}`} /></button>
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-6">
                {(currentFolder || currentProject) && (
                    <button onClick={navigateBack} className="flex items-center gap-2 mb-4 text-sm text-slate-600 hover:text-indigo-600"><ArrowLeft className="w-4 h-4" /> Zurück</button>
                )}
                {loading ? <div className="flex items-center justify-center h-64"><RefreshCw className="w-8 h-8 text-indigo-500 animate-spin" /></div> : renderContent()}
            </div>

            {/* Modals */}
            {showNewFolderModal && <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"><div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
                <div className="flex items-center justify-between mb-6"><h2 className="text-xl font-bold text-slate-900">Neuen Ordner erstellen</h2><button onClick={() => setShowNewFolderModal(false)} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button></div>
                <div className="space-y-4">
                    <div><label className="block text-sm font-medium text-slate-700 mb-1">Ordnername</label><input type="text" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value.toLowerCase().replace(/[^a-z0-9\-]/g, '-'))} placeholder="z.B. vertraege-2024" className="w-full px-3 py-2 border border-slate-200 rounded-lg" /></div>
                    <div><label className="block text-sm font-medium text-slate-700 mb-1">Anzeigename</label><input type="text" value={newFolderLabel} onChange={(e) => setNewFolderLabel(e.target.value)} placeholder="z.B. Verträge 2024" className="w-full px-3 py-2 border border-slate-200 rounded-lg" /></div>
                    <div><label className="block text-sm font-medium text-slate-700 mb-1">Farbe</label><div className="flex flex-wrap gap-2">{AVAILABLE_COLORS.map(c => <button key={c.value} onClick={() => setNewFolderColor(c.value)} className={`w-8 h-8 rounded-lg ${getFolderColor(c.value)} flex items-center justify-center ${newFolderColor === c.value ? 'ring-2 ring-offset-2 ring-indigo-500' : ''}`}>{newFolderColor === c.value && <Check className="w-4 h-4" />}</button>)}</div></div>
                </div>
                <div className="flex justify-end gap-3 mt-6"><button onClick={() => setShowNewFolderModal(false)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg">Abbrechen</button><button onClick={createFolder} disabled={!newFolderName.trim() || !newFolderLabel.trim()} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">Erstellen</button></div>
            </div></div>}

            {showUploadModal && currentFolder && <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"><div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
                <div className="flex items-center justify-between mb-6"><h2 className="text-xl font-bold text-slate-900">Datei hochladen</h2><button onClick={() => { setShowUploadModal(false); setUploadFile(null); setIsDragging(false); }} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button></div>
                <div className="space-y-4">
                    <div 
                        ref={dropZoneRef}
                        onDragOver={handleDragOver}
                        onDragEnter={handleDragEnter}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        className={`border-2 border-dashed rounded-xl p-8 text-center transition-all cursor-pointer ${isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'}`}
                        onClick={() => !uploadFile && fileInputRef.current?.click()}
                    >
                        {uploadFile ? <div className="flex items-center justify-center gap-3">{getFileIcon(uploadFile.type)}<div className="text-left"><p className="font-medium text-slate-900">{uploadFile.name}</p><p className="text-sm text-slate-500">{formatSize(uploadFile.size)}</p></div><button onClick={(e) => { e.stopPropagation(); setUploadFile(null); }} className="p-1 hover:bg-slate-100 rounded"><X className="w-4 h-4" /></button></div> : <><Upload className={`w-10 h-10 mx-auto mb-3 ${isDragging ? 'text-indigo-500' : 'text-slate-400'}`} /><p className={`mb-2 ${isDragging ? 'text-indigo-600 font-medium' : 'text-slate-600'}`}>{isDragging ? 'Datei hier ablegen!' : 'Datei hierher ziehen oder klicken'}</p><input type="file" ref={fileInputRef} onChange={(e) => setUploadFile(e.target.files?.[0] || null)} className="hidden" /><p className="text-xs text-slate-400">oder</p><button onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }} className="mt-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm">Durchsuchen</button></>}
                    </div>
                    <p className="text-sm text-slate-500">Zielordner: <strong>{folders.find(f => f.name === currentFolder)?.label || currentFolder}</strong></p>
                </div>
                <div className="flex justify-end gap-3 mt-6"><button onClick={() => { setShowUploadModal(false); setUploadFile(null); setIsDragging(false); }} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg">Abbrechen</button><button onClick={uploadFileToArchive} disabled={!uploadFile || uploading} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">{uploading ? 'Lädt...' : 'Hochladen'}</button></div>
            </div></div>}

            {selectedFile && <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"><div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-slate-200"><div className="flex items-center gap-3">{getFileIcon(selectedFile.mimeType)}<div><h3 className="font-semibold text-slate-900">{selectedFile.name}</h3><p className="text-sm text-slate-500">{formatSize(selectedFile.size)} • {formatDate(selectedFile.modifiedAt)}</p></div></div><div className="flex items-center gap-2"><button onClick={() => window.open(getUploadUrl(selectedFile.path), '_blank')} className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-sm"><Download className="w-4 h-4" /> Öffnen</button><button onClick={() => setSelectedFile(null)} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button></div></div>
                <div className="flex-1 overflow-auto p-4 bg-slate-50 flex items-center justify-center min-h-[400px]">
                    {selectedFile.isImage ? <img src={getUploadUrl(selectedFile.path)} alt={selectedFile.name} className="max-w-full max-h-[70vh] object-contain rounded-lg shadow-lg" /> : selectedFile.isPdf ? <iframe src={getUploadUrl(selectedFile.path)} className="w-full h-[70vh] rounded-lg border border-slate-200" title={selectedFile.name} /> : selectedFile.mimeType === 'text/plain' ? <iframe src={getUploadUrl(selectedFile.path)} className="w-full h-[70vh] rounded-lg border border-slate-200 bg-white" title={selectedFile.name} /> : <div className="text-center">{getFileIcon(selectedFile.mimeType, 'lg')}<p className="mt-4 text-slate-600">Vorschau nicht verfügbar</p><button onClick={() => window.open(getUploadUrl(selectedFile.path), '_blank')} className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">Öffnen</button></div>}
                </div>
            </div></div>}
        </div>
    );
};

export default DocumentArchive;
