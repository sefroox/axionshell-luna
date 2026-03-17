// ============================================
// GEMINI SERVICE - Backend-Proxy
// Alle KI-Aufrufe gehen über das Backend.
// Kein API-Key im Frontend!
// ============================================

import { Invoice, CompanySettings, AgentMessage, BankTransaction } from "../types";
import { AgentIntent } from "./agentService";
import { authFetch } from "./apiService";

// ─────────────────────────────────────────────
// TYPES (für Banking-Reconciliation)
// ─────────────────────────────────────────────

export interface SimpleMatch {
    transactionId: string;
    invoiceId: string;
    confidence: number;
}

export interface MultiMatch {
    transactionId: string;
    matches: {
        invoiceId: string;
        invoiceNumber: string;
        suggestedAmount: number;
        confidence: number;
    }[];
    isBatchPayment: boolean;
    totalMatched: number;
    transactionAmount: number;
    difference: number;
}

// ─────────────────────────────────────────────
// AI CONNECTION TEST (über Backend)
// ─────────────────────────────────────────────

export const testAIConnection = async (_settings?: CompanySettings): Promise<{ success: boolean; message: string }> => {
    try {
        const res = await authFetch('/api/ai/test', { method: 'POST' });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ error: 'Verbindungsfehler' }));
            return { success: false, message: err.error || 'Fehler' };
        }
        const data = await res.json();
        return { success: data.success, message: data.message || 'OK' };
    } catch (e: any) {
        return { success: false, message: e.message || 'Netzwerkfehler' };
    }
};

// ─────────────────────────────────────────────
// INVOICE IMAGE ANALYSIS (über Backend)
// ─────────────────────────────────────────────

export const analyzeInvoiceImage = async (
    base64Data: string,
    mimeType: string,
    _settings?: CompanySettings,
    prefix?: string
): Promise<Partial<Invoice> | null> => {
    try {
        const url = prefix
            ? `/api/ai/analyze-invoice?prefix=${encodeURIComponent(prefix)}`
            : '/api/ai/analyze-invoice';

        const res = await authFetch(url, {
            method: 'POST',
            body: JSON.stringify({ base64Data, mimeType }),
        });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    }
};

// ─────────────────────────────────────────────
// CSV IMPORT ANALYSIS (über Backend)
// ─────────────────────────────────────────────

export const processInvoiceCSV = async (
    csvText: string,
    categories: string[],
    _settings?: CompanySettings,
    prefix?: string
): Promise<Partial<Invoice>[]> => {
    try {
        const url = prefix
            ? `/api/ai/process-csv?prefix=${encodeURIComponent(prefix)}`
            : '/api/ai/process-csv';

        const res = await authFetch(url, {
            method: 'POST',
            body: JSON.stringify({ csvText, categories }),
        });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data) ? data : [];
    } catch {
        return [];
    }
};

// ─────────────────────────────────────────────
// EMAIL ANALYSIS (über Backend)
// ─────────────────────────────────────────────

export const analyzeEmail = async (
    subject: string,
    body: string,
    sender: string,
    _settings?: CompanySettings
): Promise<any> => {
    try {
        const res = await authFetch('/api/ai/analyze-email', {
            method: 'POST',
            body: JSON.stringify({ subject, body, sender }),
        });
        if (!res.ok) throw new Error('Analyse fehlgeschlagen');
        return await res.json();
    } catch {
        return {
            category: 'general',
            summary: 'Analyse fehlgeschlagen',
            suggestedReply: 'Vielen Dank für Ihre Nachricht.',
            invoiceData: null,
        };
    }
};

// ─────────────────────────────────────────────
// NATURAL LANGUAGE COMMAND (über Backend)
// ─────────────────────────────────────────────

export const processNaturalLanguageCommand = async (
    _settings: CompanySettings,
    history: AgentMessage[],
    prefix?: string
): Promise<AgentIntent> => {
    const lastMessage = history[history.length - 1]?.text || '';
    try {
        const url = prefix
            ? `/api/ai/chat?prefix=${encodeURIComponent(prefix)}`
            : '/api/ai/chat';

        const res = await authFetch(url, {
            method: 'POST',
            body: JSON.stringify({
                message: lastMessage,
                context: { type: 'agent_command', history: history.slice(-5) },
            }),
        });
        if (!res.ok) return { type: 'UNKNOWN', data: {} };
        const data = await res.json();

        // Versuche JSON-Intent aus Antwort zu parsen
        const responseText = data.response || '';
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            try {
                const parsed = JSON.parse(jsonMatch[0]);
                if (parsed.type && parsed.data) return parsed as AgentIntent;
                if (parsed.message) return { type: 'CHAT', data: { message: parsed.message } };
            } catch { /* parse error, fallback */ }
        }

        if (responseText) return { type: 'CHAT', data: { message: responseText } };
        return { type: 'UNKNOWN', data: {} };
    } catch {
        return { type: 'UNKNOWN', data: {} };
    }
};

// ─────────────────────────────────────────────
// BANKING RECONCILIATION (über Backend)
// ─────────────────────────────────────────────

export const reconcileTransactions = async (
    transactions: BankTransaction[],
    invoices: Invoice[],
    _settings: CompanySettings,
    prefix?: string
): Promise<SimpleMatch[]> => {
    try {
        const url = prefix
            ? `/api/ai/reconcile?prefix=${encodeURIComponent(prefix)}`
            : '/api/ai/reconcile';

        const openInvoices = invoices
            .filter(inv => inv.status !== 'Bezahlt' && inv.status !== 'Entwurf')
            .map(inv => ({ id: inv.id, date: inv.date, amount: inv.amount, partner: inv.supplier || inv.customer, number: inv.number }));

        const unlinkedTransactions = transactions
            .filter(t => !t.linkedInvoiceId && (!t.assignments || t.assignments.length === 0))
            .map(t => ({ id: t.id, date: t.date, amount: t.amount, description: t.description, counterparty: t.counterparty }));

        if (unlinkedTransactions.length === 0 || openInvoices.length === 0) return [];

        const res = await authFetch(url, {
            method: 'POST',
            body: JSON.stringify({ transactions: unlinkedTransactions, invoices: openInvoices, mode: 'simple' }),
        });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data) ? data : [];
    } catch {
        return [];
    }
};

export const reconcileTransactionsAdvanced = async (
    transactions: BankTransaction[],
    invoices: Invoice[],
    _settings: CompanySettings,
    prefix?: string
): Promise<MultiMatch[]> => {
    try {
        const url = prefix
            ? `/api/ai/reconcile?prefix=${encodeURIComponent(prefix)}`
            : '/api/ai/reconcile';

        const openInvoices = invoices
            .filter(inv => inv.status !== 'Bezahlt' && inv.status !== 'Entwurf')
            .map(inv => ({ id: inv.id, date: inv.date, amount: inv.amount, partner: inv.supplier || inv.customer, number: inv.number, paidAmount: inv.paidAmount || 0 }));

        const unlinkedTransactions = transactions
            .filter(t => !t.linkedInvoiceId && (!t.assignments || t.assignments.length === 0))
            .map(t => ({ id: t.id, date: t.date, amount: Math.abs(t.amount), description: t.description, counterparty: t.counterparty }));

        if (unlinkedTransactions.length === 0 || openInvoices.length === 0) return [];

        const res = await authFetch(url, {
            method: 'POST',
            body: JSON.stringify({ transactions: unlinkedTransactions, invoices: openInvoices, mode: 'advanced' }),
        });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data) ? data : [];
    } catch {
        return [];
    }
};

// ─────────────────────────────────────────────
// GENERAL AI RESPONSE (über Backend)
// ─────────────────────────────────────────────

export const generateAIResponse = async (prompt: string, _settings?: CompanySettings): Promise<string> => {
    try {
        const res = await authFetch('/api/ai/chat', {
            method: 'POST',
            body: JSON.stringify({ message: prompt }),
        });
        if (!res.ok) throw new Error('KI-Antwort fehlgeschlagen');
        const data = await res.json();
        return data.response || 'Keine Antwort erhalten.';
    } catch (e: any) {
        throw new Error(e.message || 'KI-Fehler');
    }
};

// Legacy-Stub
export const analyzeInvoiceText = async () => null;
