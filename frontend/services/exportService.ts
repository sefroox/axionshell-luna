// Export Service - Excel/CSV Export für alle Module

export interface ExportColumn {
    key: string;
    label: string;
    formatter?: (value: any, row: any) => string;
    isCurrency?: boolean;
}

export interface ExportOptions {
    filename: string;
    format: 'csv' | 'xlsx';
    columns: ExportColumn[];
    data: any[];
    sheetName?: string;
}

// Format date for export
const formatDate = (date: string | Date | undefined): string => {
    if (!date) return '';
    const d = new Date(date);
    return d.toLocaleDateString('de-DE');
};

// Format currency for export
const formatCurrency = (amount: number | undefined): string => {
    if (amount === undefined || amount === null) return '';
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(amount);
};

// Format number for export
const formatNumber = (num: number | undefined): string => {
    if (num === undefined || num === null) return '';
    return new Intl.NumberFormat('de-DE').format(num);
};

// Escape CSV value
const escapeCSV = (value: any): string => {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
};

// Generate CSV content
const generateCSV = (columns: ExportColumn[], data: any[]): string => {
    const header = columns.map(c => escapeCSV(c.label)).join(';');
    const rows = data.map(row => 
        columns.map(col => {
            const value = row[col.key];
            const formatted = col.formatter ? col.formatter(value, row) : value;
            return escapeCSV(formatted);
        }).join(';')
    );
    return [header, ...rows].join('\r\n');
};

// Generate XLSX using simple XML format (Excel 2003 XML)
const generateXLSX = (columns: ExportColumn[], data: any[], sheetName: string = 'Daten'): string => {
    const escapeXML = (str: any) => {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    };

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<?mso-application progid="Excel.Sheet"?>\n';
    xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n';
    xml += '  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
    
    // Styles
    xml += '<Styles>\n';
    xml += '<Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#E0E0E0" ss:Pattern="Solid"/></Style>\n';
    xml += '<Style ss:ID="Currency"><NumberFormat ss:Format="#,##0.00 &quot;€&quot;"/></Style>\n';
    xml += '<Style ss:ID="Date"><NumberFormat ss:Format="DD.MM.YYYY"/></Style>\n';
    xml += '</Styles>\n';
    
    xml += `<Worksheet ss:Name="${escapeXML(sheetName)}">\n`;
    xml += '<Table>\n';
    
    // Column widths
    columns.forEach(() => {
        xml += '<Column ss:AutoFitWidth="1" ss:Width="120"/>\n';
    });
    
    // Header row
    xml += '<Row>\n';
    columns.forEach(col => {
        xml += `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXML(col.label)}</Data></Cell>\n`;
    });
    xml += '</Row>\n';
    
    // Data rows
    data.forEach(row => {
        xml += '<Row>\n';
        columns.forEach(col => {
            const rawValue = row[col.key];
            if (col.isCurrency) {
                // Currency: write as Number with Currency style
                const numVal = typeof rawValue === 'number' ? rawValue : (parseFloat(rawValue) || 0);
                xml += `<Cell ss:StyleID="Currency"><Data ss:Type="Number">${numVal}</Data></Cell>\n`;
            } else {
                const formatted = col.formatter ? col.formatter(rawValue, row) : rawValue;
                const type = typeof formatted === 'number' ? 'Number' : 'String';
                xml += `<Cell><Data ss:Type="${type}">${escapeXML(formatted)}</Data></Cell>\n`;
            }
        });
        xml += '</Row>\n';
    });
    
    xml += '</Table>\n';
    xml += '</Worksheet>\n';
    xml += '</Workbook>';
    
    return xml;
};

// Download file
const downloadFile = (content: string, filename: string, mimeType: string) => {
    const BOM = '\uFEFF'; // UTF-8 BOM for Excel compatibility
    const blob = new Blob([BOM + content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

// Main export function
export const exportData = (options: ExportOptions): void => {
    const { filename, format, columns, data, sheetName } = options;
    
    if (format === 'csv') {
        const content = generateCSV(columns, data);
        downloadFile(content, `${filename}.csv`, 'text/csv;charset=utf-8');
    } else {
        const content = generateXLSX(columns, data, sheetName);
        downloadFile(content, `${filename}.xls`, 'application/vnd.ms-excel');
    }
};

// Predefined column configurations for different modules
export const EXPORT_CONFIGS = {
    invoices_incoming: [
        { key: 'number', label: 'Rechnungsnr.' },
        { key: 'date', label: 'Datum', formatter: formatDate },
        { key: 'dueDate', label: 'Fälligkeit', formatter: formatDate },
        { key: 'supplier', label: 'Lieferant' },
        { key: 'category', label: 'Kategorie' },
        { key: 'amount', label: 'Betrag', formatter: (v: number) => formatCurrency(v) },
        { key: 'taxAmount', label: 'USt.', formatter: (v: number) => formatCurrency(v) },
        { key: 'status', label: 'Status' },
        { key: 'projectName', label: 'Projekt' },
        { key: 'costCenter', label: 'Kostenstelle' },
        { key: 'paidAmount', label: 'Bezahlt', formatter: (v: number) => formatCurrency(v || 0) },
    ],
    
    invoices_outgoing: [
        { key: 'number', label: 'Rechnungsnr.' },
        { key: 'date', label: 'Datum', formatter: formatDate },
        { key: 'dueDate', label: 'Fälligkeit', formatter: formatDate },
        { key: 'customer', label: 'Kunde' },
        { key: 'amount', label: 'Netto', formatter: (v: number) => formatCurrency(v) },
        { key: 'taxAmount', label: 'USt.', formatter: (v: number) => formatCurrency(v) },
        { key: 'grossAmount', label: 'Brutto', formatter: (v: number, row: any) => formatCurrency((row.amount || 0) + (row.taxAmount || 0)) },
        { key: 'status', label: 'Status' },
        { key: 'projectName', label: 'Projekt' },
        { key: 'paidAmount', label: 'Bezahlt', formatter: (v: number) => formatCurrency(v || 0) },
    ],
    
    contacts: [
        { key: 'name', label: 'Name' },
        { key: 'company', label: 'Firma' },
        { key: 'type', label: 'Typ' },
        { key: 'email', label: 'E-Mail' },
        { key: 'phone', label: 'Telefon' },
        { key: 'address', label: 'Adresse' },
        { key: 'city', label: 'Stadt' },
        { key: 'postalCode', label: 'PLZ' },
        { key: 'country', label: 'Land' },
        { key: 'taxId', label: 'Steuernr.' },
        { key: 'notes', label: 'Notizen' },
    ],
    
    projects: [
        { key: 'number', label: 'Projektnr.' },
        { key: 'name', label: 'Projektname' },
        { key: 'client', label: 'Auftraggeber' },
        { key: 'status', label: 'Status' },
        { key: 'startDate', label: 'Start', formatter: formatDate },
        { key: 'endDate', label: 'Ende', formatter: formatDate },
        { key: 'budgetTotal', label: 'Budget', formatter: (v: number) => formatCurrency(v) },
        { key: 'budgetUsed', label: 'Verbraucht', formatter: (v: number) => formatCurrency(v) },
        { key: 'budgetRemaining', label: 'Verbleibend', formatter: (v: number, row: any) => formatCurrency((row.budgetTotal || 0) - (row.budgetUsed || 0)) },
        { key: 'manager', label: 'Projektleiter' },
    ],
    
    offers: [
        { key: 'number', label: 'Angebotsnr.' },
        { key: 'date', label: 'Datum', formatter: formatDate },
        { key: 'validUntil', label: 'Gültig bis', formatter: formatDate },
        { key: 'customerName', label: 'Kunde' },
        { key: 'subject', label: 'Betreff' },
        { key: 'totalNet', label: 'Netto', formatter: (v: number) => formatCurrency(v) },
        { key: 'totalGross', label: 'Brutto', formatter: (v: number) => formatCurrency(v) },
        { key: 'status', label: 'Status' },
        { key: 'projectName', label: 'Projekt' },
    ],
    
    orders: [
        { key: 'number', label: 'Auftragsnr.' },
        { key: 'date', label: 'Datum', formatter: formatDate },
        { key: 'customerName', label: 'Kunde' },
        { key: 'subject', label: 'Betreff' },
        { key: 'totalNet', label: 'Netto', formatter: (v: number) => formatCurrency(v) },
        { key: 'totalGross', label: 'Brutto', formatter: (v: number) => formatCurrency(v) },
        { key: 'status', label: 'Status' },
        { key: 'projectName', label: 'Projekt' },
    ],
    
    loans: [
        { key: 'name', label: 'Darlehen' },
        { key: 'lender', label: 'Kreditgeber' },
        { key: 'principalAmount', label: 'Darlehenssumme', formatter: (v: number) => formatCurrency(v) },
        { key: 'interestRate', label: 'Zinssatz', formatter: (v: number) => `${v}%` },
        { key: 'startDate', label: 'Start', formatter: formatDate },
        { key: 'endDate', label: 'Ende', formatter: formatDate },
        { key: 'monthlyPayment', label: 'Rate/Monat', formatter: (v: number) => formatCurrency(v) },
        { key: 'remainingBalance', label: 'Restschuld', formatter: (v: number) => formatCurrency(v) },
        { key: 'status', label: 'Status' },
    ],
    
    tasks: [
        { key: 'title', label: 'Aufgabe' },
        { key: 'description', label: 'Beschreibung' },
        { key: 'dueDate', label: 'Fällig', formatter: formatDate },
        { key: 'priority', label: 'Priorität' },
        { key: 'status', label: 'Status' },
        { key: 'assignee', label: 'Zugewiesen an' },
        { key: 'completed', label: 'Erledigt', formatter: (v: boolean) => v ? 'Ja' : 'Nein' },
    ],
    
    dunning: [
        { key: 'number', label: 'Rechnungsnr.' },
        { key: 'customer', label: 'Kunde' },
        { key: 'date', label: 'Datum', formatter: formatDate },
        { key: 'dueDate', label: 'Fälligkeit', formatter: formatDate },
        { key: 'amount', label: 'Betrag', formatter: (v: number) => formatCurrency(v) },
        { key: 'status', label: 'Status' },
        { key: 'dunningLevel', label: 'Mahnstufe', formatter: (v: number) => v ? `Stufe ${v}` : 'Keine' },
        { key: 'totalDunningFees', label: 'Mahngebühren', formatter: (v: number) => formatCurrency(v || 0) },
        { key: 'lastDunningDate', label: 'Letzte Mahnung', formatter: formatDate },
    ],
    
    transactions: [
        { key: 'date', label: 'Datum', formatter: formatDate },
        { key: 'description', label: 'Beschreibung' },
        { key: 'amount', label: 'Betrag', formatter: (v: number) => formatCurrency(v) },
        { key: 'type', label: 'Typ', formatter: (v: string) => v === 'credit' ? 'Eingang' : 'Ausgang' },
        { key: 'category', label: 'Kategorie' },
        { key: 'reference', label: 'Referenz' },
        { key: 'accountName', label: 'Konto' },
    ],
    
    audit_log: [
        { key: 'timestamp', label: 'Zeitpunkt', formatter: (v: string) => new Date(v).toLocaleString('de-DE') },
        { key: 'userName', label: 'Benutzer' },
        { key: 'action', label: 'Aktion' },
        { key: 'entityType', label: 'Bereich' },
        { key: 'entityName', label: 'Objekt' },
    ],

    journal: [
        { key: 'date', label: 'Datum' },
        { key: 'number', label: 'Beleg Nr.' },
        { key: 'entity', label: 'Lieferant/Kunde' },
        { key: 'typ', label: 'Typ' },
        { key: 'sollHaben', label: 'Soll/Haben' },
        { key: 'costCenter', label: 'Kostenstelle' },
        { key: 'category', label: 'Kategorie' },
        { key: 'netAmount', label: 'Netto', isCurrency: true },
        { key: 'taxAmount', label: 'MwSt', isCurrency: true },
        { key: 'grossAmount', label: 'Brutto', isCurrency: true },
        { key: 'skonto', label: 'Skonto', isCurrency: true },
        { key: 'zahlbetrag', label: 'Zahlbetrag', isCurrency: true },
        { key: 'status', label: 'Status' },
    ],
};

// Quick export helper functions
export const exportToCSV = (type: keyof typeof EXPORT_CONFIGS, data: any[], filename?: string) => {
    const config = EXPORT_CONFIGS[type];
    exportData({
        filename: filename || `${type}_export_${new Date().toISOString().split('T')[0]}`,
        format: 'csv',
        columns: config,
        data
    });
};

export const exportToExcel = (type: keyof typeof EXPORT_CONFIGS, data: any[], filename?: string, sheetName?: string) => {
    const config = EXPORT_CONFIGS[type];
    exportData({
        filename: filename || `${type}_export_${new Date().toISOString().split('T')[0]}`,
        format: 'xlsx',
        columns: config,
        data,
        sheetName: sheetName || type
    });
};

export default { exportData, exportToCSV, exportToExcel, EXPORT_CONFIGS };
