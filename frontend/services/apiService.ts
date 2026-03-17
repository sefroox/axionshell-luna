// API Service für Kommunikation mit dem Backend
// Automatische URL-Erkennung für lokale Entwicklung und Docker/Cloud-Deployment

// Dynamische Backend-URL - MUSS zur Laufzeit berechnet werden!
const getBackendUrl = (): string => {
  // Im Browser: Immer dynamisch basierend auf aktuellem Host
  const host = window.location.hostname;
  const port = window.location.port;
  const protocol = window.location.protocol;
  
  // Lokale Entwicklung MIT Vite Dev Server (Port 5173/5174/5175)
  if ((host === 'localhost' || host === '127.0.0.1') && 
      ['5173', '5174', '5175'].includes(port)) {
    return 'http://' + host + ':3001';
  }
  
  // Production/Docker/NAS: Gleiche Domain (nginx Reverse Proxy)
  return protocol + '//' + host + (port ? ':' + port : '');
};

// WICHTIG: Nicht als Konstante zur Build-Zeit evaluieren!
// Stattdessen Getter-Funktionen verwenden
export const getApiUrl = (): string => getBackendUrl() + '/api';
export const getBackendBaseUrl = (): string => getBackendUrl();

// Multi-Tenant Support: Prefix zu URL hinzufügen
// WICHTIG: Prefix muss IMMER explizit übergeben werden (kein localStorage für Multi-User)
export const appendTenantPrefix = (url: string, prefix: string): string => {
  if (!prefix) {
    console.warn('⚠️ appendTenantPrefix: Kein Prefix übergeben!');
    prefix = 'nexgen_'; // Fallback
  }
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
};

// Authenticated fetch helper - automatically adds JWT token
export const authFetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
  const token = localStorage.getItem('authToken');
  const headers = new Headers(options.headers || {});
  
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  
  // Base-URL hinzufügen wenn relative URL
  const fullUrl = url.startsWith('/') ? getBackendUrl() + url : url;
  const response = await fetch(fullUrl, { ...options, headers });
  
  // Auto-logout bei 401/403 mit needsLogin Flag
  if (response.status === 401 || response.status === 403) {
    try {
      const data = await response.clone().json();
      if (data.needsLogin) {
        console.log('🔐 Session abgelaufen - automatischer Logout');
        localStorage.removeItem('authToken');
        localStorage.removeItem('nexgen_session_user');
        window.location.reload();
      }
      // Company Access Denied - User hat keine Berechtigung für diese Firma
      if (data.code === 'COMPANY_ACCESS_DENIED') {
        console.error('🚫 Keine Berechtigung für diese Firma');
        // Zeige Fehlermeldung an
        if (typeof window !== 'undefined') {
          alert('Sie haben keine Berechtigung für diese Firma. Bitte wechseln Sie zu einer anderen Firma.');
        }
      }
    } catch (e) {
      // Ignorieren wenn JSON parsing fehlschlägt
    }
  }
  
  return response;
};

// Für Debug - zeigt zur Laufzeit die richtige URL
console.log('🌐 Backend URL:', getBackendUrl());
console.log('🔗 API URL:', getApiUrl());

// ============================================
// LEGACY SYNC FUNCTIONS (für Kompatibilität mit bestehendem Frontend)
// ============================================
export const checkBackendStatus = async (): Promise<boolean> => {
  try {
    const res = await fetch(`${getApiUrl()}/status`, { method: 'GET' });
    return res.ok;
  } catch (e) {
    return false;
  }
};

export const loadDataFromServer = async (prefix: string = 'nexgen_') => {
  try {
    const token = localStorage.getItem('authToken');
    const headers: HeadersInit = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    
    const res = await fetch(`${getApiUrl()}/data?prefix=${encodeURIComponent(prefix)}`, { headers });
    if (!res.ok) throw new Error('Failed to load data');
    return await res.json();
  } catch (e) {
    console.warn("Backend load failed", e);
    return null;
  }
};

export const saveDataToServer = async (data: any, prefix: string = 'nexgen_') => {
  try {
    const token = localStorage.getItem('authToken');
    const headers: HeadersInit = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    
    await fetch(`${getApiUrl()}/data?prefix=${encodeURIComponent(prefix)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(data)
    });
  } catch (e) {
    console.error("Backend save failed", e);
  }
};

// Legacy File Upload (für bestehende Komponenten)
// WICHTIG: prefix MUSS übergeben werden für Multi-Tenant!
export const uploadFileToServer = async (file: File, type: string = 'eingangsrechnungen', customName?: string, prefix: string = 'nexgen_'): Promise<any> => {
  try {
    const token = localStorage.getItem('authToken');
    const formData = new FormData();
    formData.append('file', file);
    
    // customName und prefix als Query-Parameter anhängen
    let url = `${getApiUrl()}/upload/${type}?prefix=${encodeURIComponent(prefix)}`;
    if (customName) {
      url += `&customName=${encodeURIComponent(customName)}`;
    }
    
    const res = await fetch(url, {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData
    });
    
    if (!res.ok) throw new Error('Upload failed');
    const result = await res.json();
    return {
      url: `${getBackendBaseUrl()}${result.fileUrl}`,
      fileUrl: result.fileUrl,
      filename: file.name,
      serverFilename: result.filename
    };
  } catch (e) {
    console.error("Upload failed", e);
    // Fallback für lokale Vorschau
    return {
      url: URL.createObjectURL(file),
      filename: file.name,
      serverFilename: `local_${Date.now()}_${file.name}`
    };
  }
};

// WhatsApp Funktionen
export const getWhatsAppStatus = async () => {
  try {
    const res = await fetch(`${getApiUrl()}/whatsapp/status`);
    if (!res.ok) return { connected: false };
    return await res.json();
  } catch (e) {
    return { connected: false };
  }
};

export const getWhatsAppQR = async () => {
  try {
    const res = await fetch(`${getApiUrl()}/whatsapp/qr`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.qr;
  } catch (e) {
    return null;
  }
};

export const initWhatsAppSession = async () => {
  try {
    await fetch(`${getApiUrl()}/whatsapp/init`, { method: 'POST' });
  } catch (e) {
    console.error("Failed to init WA", e);
  }
};

export const resetWhatsAppSession = async () => {
  try {
    await fetch(`${getApiUrl()}/whatsapp/reset`, { method: 'POST' });
  } catch (e) {
    console.error("Failed to reset WA", e);
  }
};

export const requestPairingCode = async (number: string): Promise<string | null> => {
  try {
    const res = await fetch(`${getApiUrl()}/whatsapp/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.code;
  } catch (e) {
    return null;
  }
};

// ============================================
// API SERVICE CLASS (für detaillierte REST-Operationen)
// ============================================

class ApiService {
  // Dynamische baseUrl
  private baseUrl: string = '';
  
  // Token dynamisch aus localStorage holen (nicht gecached)
  private get token(): string | null {
    return localStorage.getItem('authToken');
  }

  setToken(token: string | null) {
    if (token) {
      localStorage.setItem('authToken', token);
    } else {
      localStorage.removeItem('authToken');
    }
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    if (this.token) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${getApiUrl()}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unbekannter Fehler' }));
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
  }

  // ============================================
  // AUTH
  // ============================================
  async login(email: string, password: string) {
    const result = await this.request<{ token: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.setToken(result.token);
    return result;
  }

  logout() {
    this.setToken(null);
  }

  // ============================================
  // USERS
  // ============================================
  async getUsers() {
    return this.request<any[]>('/users');
  }

  async createUser(data: any) {
    return this.request<any>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateUser(id: string, data: any) {
    return this.request<any>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteUser(id: string) {
    return this.request<any>(`/users/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // SETTINGS
  // ============================================
  async getSettings() {
    return this.request<any>('/settings');
  }

  async updateSettings(data: any) {
    return this.request<any>('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ============================================
  // CONTACTS
  // ============================================
  async getContacts() {
    return this.request<any[]>('/contacts');
  }

  async getContact(id: string) {
    return this.request<any>(`/contacts/${id}`);
  }

  async createContact(data: any) {
    return this.request<any>('/contacts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateContact(id: string, data: any) {
    return this.request<any>(`/contacts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteContact(id: string) {
    return this.request<any>(`/contacts/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // PROJECTS
  // ============================================
  async getProjects() {
    return this.request<any[]>('/projects');
  }

  async getProject(id: string) {
    return this.request<any>(`/projects/${id}`);
  }

  async createProject(data: any) {
    return this.request<any>('/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateProject(id: string, data: any) {
    return this.request<any>(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteProject(id: string) {
    return this.request<any>(`/projects/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // EINGANGSRECHNUNGEN
  // ============================================
  async getInvoicesIncoming() {
    return this.request<any[]>('/invoices/incoming');
  }

  async getInvoiceIncoming(id: string) {
    return this.request<any>(`/invoices/incoming/${id}`);
  }

  async createInvoiceIncoming(data: any) {
    return this.request<any>('/invoices/incoming', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateInvoiceIncoming(id: string, data: any) {
    return this.request<any>(`/invoices/incoming/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteInvoiceIncoming(id: string) {
    return this.request<any>(`/invoices/incoming/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // AUSGANGSRECHNUNGEN
  // ============================================
  async getInvoicesOutgoing() {
    return this.request<any[]>('/invoices/outgoing');
  }

  async getInvoiceOutgoing(id: string) {
    return this.request<any>(`/invoices/outgoing/${id}`);
  }

  async createInvoiceOutgoing(data: any) {
    return this.request<any>('/invoices/outgoing', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateInvoiceOutgoing(id: string, data: any) {
    return this.request<any>(`/invoices/outgoing/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteInvoiceOutgoing(id: string) {
    return this.request<any>(`/invoices/outgoing/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // ANGEBOTE
  // ============================================
  async getOffers() {
    return this.request<any[]>('/offers');
  }

  async getOffer(id: string) {
    return this.request<any>(`/offers/${id}`);
  }

  async createOffer(data: any) {
    return this.request<any>('/offers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateOffer(id: string, data: any) {
    return this.request<any>(`/offers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteOffer(id: string) {
    return this.request<any>(`/offers/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // AUFTRÄGE
  // ============================================
  async getOrders() {
    return this.request<any[]>('/orders');
  }

  async getOrder(id: string) {
    return this.request<any>(`/orders/${id}`);
  }

  async createOrder(data: any) {
    return this.request<any>('/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateOrder(id: string, data: any) {
    return this.request<any>(`/orders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteOrder(id: string) {
    return this.request<any>(`/orders/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // DARLEHEN
  // ============================================
  async getLoans() {
    return this.request<any[]>('/loans');
  }

  async getLoan(id: string) {
    return this.request<any>(`/loans/${id}`);
  }

  async createLoan(data: any) {
    return this.request<any>('/loans', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateLoan(id: string, data: any) {
    return this.request<any>(`/loans/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteLoan(id: string) {
    return this.request<any>(`/loans/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // BANKKONTEN
  // ============================================
  async getBankAccounts() {
    return this.request<any[]>('/bank/accounts');
  }

  async createBankAccount(data: any) {
    return this.request<any>('/bank/accounts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateBankAccount(id: string, data: any) {
    return this.request<any>(`/bank/accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteBankAccount(id: string) {
    return this.request<any>(`/bank/accounts/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // BANKTRANSAKTIONEN
  // ============================================
  async getBankTransactions(accountId?: string) {
    const query = accountId ? `?accountId=${accountId}` : '';
    return this.request<any[]>(`/bank/transactions${query}`);
  }

  async createBankTransaction(data: any) {
    return this.request<any>('/bank/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateBankTransaction(id: string, data: any) {
    return this.request<any>(`/bank/transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ============================================
  // AUFGABEN
  // ============================================
  async getTasks() {
    return this.request<any[]>('/tasks');
  }

  async createTask(data: any) {
    return this.request<any>('/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateTask(id: string, data: any) {
    return this.request<any>(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteTask(id: string) {
    return this.request<any>(`/tasks/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // LEISTUNGSKATALOG
  // ============================================
  async getServices() {
    return this.request<any[]>('/services');
  }

  async createService(data: any) {
    return this.request<any>('/services', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateService(id: string, data: any) {
    return this.request<any>(`/services/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteService(id: string) {
    return this.request<any>(`/services/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // KATEGORIEN
  // ============================================
  async getCategories() {
    return this.request<any[]>('/categories');
  }

  async createCategory(name: string) {
    return this.request<any>('/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  }

  async deleteCategory(id: string) {
    return this.request<any>(`/categories/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // EMAILS (AI Inbox)
  // ============================================
  async getEmails() {
    return this.request<any[]>('/emails');
  }

  async createEmail(data: any) {
    return this.request<any>('/emails', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateEmail(id: string, data: any) {
    return this.request<any>(`/emails/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteEmail(id: string) {
    return this.request<any>(`/emails/${id}`, { method: 'DELETE' });
  }

  // ============================================
  // FILE UPLOAD
  // ============================================
  async uploadFile(type: string, file: File, prefix: string = 'nexgen_'): Promise<{ fileUrl: string; filename: string }> {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${getApiUrl()}/upload/${type}?prefix=${encodeURIComponent(prefix)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Upload fehlgeschlagen' }));
      throw new Error(error.error);
    }

    return response.json();
  }

  async uploadFiles(type: string, files: File[], prefix: string = 'nexgen_'): Promise<{ files: any[] }> {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));

    const response = await fetch(`${getApiUrl()}/upload/${type}/multiple?prefix=${encodeURIComponent(prefix)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Upload fehlgeschlagen' }));
      throw new Error(error.error);
    }

    return response.json();
  }

  async deleteFile(fileUrl: string) {
    return this.request<any>('/upload', {
      method: 'DELETE',
      body: JSON.stringify({ fileUrl }),
    });
  }

  // ============================================
  // DASHBOARD
  // ============================================
  async getDashboardStats() {
    return this.request<any>('/dashboard/stats');
  }

  // ============================================
  // HEALTH CHECK
  // ============================================
  async healthCheck() {
    return this.request<{ status: string; timestamp: string }>('/health');
  }

  // ============================================
  // AI ANALYSE (Gemini Vision)
  // ============================================
  
  // AI Status prüfen
  async getAiStatus() {
    return this.request<{ geminiConfigured: boolean; model: string; capabilities: string[] }>('/ai/status');
  }

  // Rechnung mit KI analysieren
  // type: 'eingangsrechnungen' | 'ausgangsrechnungen' | 'angebote' | 'auftraege'
  async analyzeInvoice(file: File, type: string = 'eingangsrechnungen', prefix: string = 'nexgen_'): Promise<{
    success: boolean;
    fileUrl: string;
    filename?: string;
    analysis: {
      supplier?: string;
      supplierAddress?: string;
      supplierUID?: string;
      invoiceNumber?: string;
      invoiceDate?: string;
      dueDate?: string;
      netAmount?: number;
      taxRate?: number;
      taxAmount?: number;
      grossAmount?: number;
      items?: Array<{
        description: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
      }>;
      iban?: string;
      bic?: string;
      paymentTerms?: string;
      category?: string;
    };
    originalName: string;
  }> {
    const formData = new FormData();
    formData.append('file', file);

    // Headers nur mit Token wenn vorhanden
    const headers: HeadersInit = {};
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    // Typ und Prefix als Query-Parameter übergeben
    const response = await fetch(`${getApiUrl()}/analyze/invoice?type=${type}&prefix=${encodeURIComponent(prefix)}`, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Analyse fehlgeschlagen' }));
      throw new Error(error.error);
    }

    return response.json();
  }

  // Import-Datei (Excel/CSV) analysieren
  async analyzeImport(file: File, type: 'contacts' | 'transactions' | 'invoices' = 'contacts', prefix: string = 'nexgen_'): Promise<{
    success: boolean;
    analysis: any;
    originalName: string;
  }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);

    const response = await fetch(`${this.baseUrl}/analyze/import?prefix=${encodeURIComponent(prefix)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Import-Analyse fehlgeschlagen' }));
      throw new Error(error.error);
    }

    return response.json();
  }

  // Allgemeines Dokument analysieren
  async analyzeDocument(file: File, prompt?: string): Promise<{
    success: boolean;
    analysis: string;
    originalName: string;
  }> {
    const formData = new FormData();
    formData.append('file', file);
    if (prompt) formData.append('prompt', prompt);

    const response = await fetch(`${this.baseUrl}/analyze/document`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Dokument-Analyse fehlgeschlagen' }));
      throw new Error(error.error);
    }

    return response.json();
  }
}

// Singleton Export
export const apiService = new ApiService();
export default apiService;

// Helper für Upload-URLs
export const getUploadUrl = (fileUrl: string | undefined): string => {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('http')) return fileUrl;
  if (fileUrl.startsWith('data:')) return fileUrl;
  // Dynamische Backend-URL + Auth-Token für geschützten Zugriff
  const token = localStorage.getItem('authToken');
  const base = `${getBackendBaseUrl()}${fileUrl}`;
  if (!token) return base;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}token=${encodeURIComponent(token)}`;
};

// Legacy Funktion für Rechnungsanalyse (für bestehende Komponenten)
// type: 'eingangsrechnungen' | 'ausgangsrechnungen' | 'angebote' | 'auftraege'
export const analyzeFileOnBackend = async (file: File, type: string = 'eingangsrechnungen', prefix: string = 'nexgen_'): Promise<{
  supplier?: string;
  supplierAddress?: string;
  supplierStreet?: string;
  supplierZip?: string;
  supplierCity?: string;
  supplierCountry?: string;
  supplierUid?: string;
  supplierEmail?: string;
  supplierPhone?: string;
  number?: string;
  date?: string;
  dueDate?: string;
  netAmount?: number;
  taxRate?: number;
  taxAmount?: number;
  amount?: number;
  items?: any[];
  iban?: string;
  bic?: string;
  category?: string;
  fileUrl?: string;
  filename?: string;
} | null> => {
  try {
    const result = await apiService.analyzeInvoice(file, type, prefix);
    if (result.success && result.analysis) {
      const a = result.analysis as any;
      return {
        supplier: a.supplier,
        supplierAddress: a.supplierAddress,
        supplierStreet: a.supplierStreet,
        supplierZip: a.supplierZip,
        supplierCity: a.supplierCity,
        supplierCountry: a.supplierCountry,
        supplierUid: a.supplierUID,
        supplierEmail: a.supplierEmail,
        supplierPhone: a.supplierPhone,
        number: a.invoiceNumber,
        date: a.invoiceDate,
        dueDate: a.dueDate,
        netAmount: a.netAmount,
        taxRate: a.taxRate,
        taxAmount: a.taxAmount,
        amount: a.grossAmount,
        items: a.items,
        iban: a.iban,
        bic: a.bic,
        category: a.category,
        fileUrl: result.fileUrl,
        filename: result.filename
      };
    }
    return null;
  } catch (e) {
    console.error('AI Analyse Fehler:', e);
    return null;
  }
};
