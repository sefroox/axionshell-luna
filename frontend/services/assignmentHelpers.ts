// ============================================
// ASSIGNMENT HELPERS
// Single Source of Truth für Zuweisungs-Status
// Wird von Banking, Invoices UND OutgoingInvoices verwendet
// ============================================

import { BankTransaction, Invoice, TransactionAssignment } from '../types';

/**
 * Prüft ob eine Transaktion zugewiesen ist
 * EINZIGE Definition - Banking, Invoices und OutgoingInvoices nutzen diese
 */
export const isTransactionAssigned = (tx: BankTransaction): boolean => {
  if (tx.assignments && tx.assignments.length > 0) return true;
  if (tx.linkedInvoiceId) return true;
  return false;
};

/**
 * Findet alle Transaktionen die einer Rechnung zugewiesen sind
 * Ersetzt getLinkedTransactions in Invoices.tsx und die paidVia-Prüfung in OutgoingInvoices.tsx
 */
export const getTransactionsForInvoice = (
  invoiceId: string, 
  allTransactions: BankTransaction[]
): { transaction: BankTransaction; amount: number; date: string }[] => {
  const linked: { transaction: BankTransaction; amount: number; date: string }[] = [];
  
  for (const tx of allTransactions) {
    // Neue Mehrfach-Zuweisungen (assignments Array)
    if (tx.assignments && tx.assignments.length > 0) {
      for (const assignment of tx.assignments) {
        if (assignment.invoiceId === invoiceId) {
          linked.push({
            transaction: tx,
            amount: assignment.amount,
            date: assignment.date || tx.date
          });
        }
      }
    }
    // Legacy: Einzelne Zuweisung
    else if (tx.linkedInvoiceId === invoiceId || tx.relatedInvoiceId === invoiceId) {
      linked.push({
        transaction: tx,
        amount: Math.abs(tx.amount),
        date: tx.date
      });
    }
  }
  
  return linked.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
};

/**
 * Prüft ob eine Rechnung zugewiesen ist (basierend auf Transaktionen)
 */
export const isInvoiceAssigned = (invoiceId: string, allTransactions: BankTransaction[]): boolean => {
  return getTransactionsForInvoice(invoiceId, allTransactions).length > 0;
};

/**
 * Berechnet den zugewiesenen Gesamtbetrag für eine Rechnung
 */
export const getAssignedAmountForInvoice = (invoiceId: string, allTransactions: BankTransaction[]): number => {
  return getTransactionsForInvoice(invoiceId, allTransactions)
    .reduce((sum, item) => sum + item.amount, 0);
};

/**
 * Zählt zugewiesene Transaktionen
 */
export const countAssignedTransactions = (transactions: BankTransaction[]): number => {
  return transactions.filter(isTransactionAssigned).length;
};

/**
 * Zählt zugewiesene Rechnungen (basierend auf Transaktionen)
 */
export const countAssignedInvoices = (invoices: Invoice[], allTransactions: BankTransaction[]): number => {
  return invoices.filter(inv => isInvoiceAssigned(inv.id, allTransactions)).length;
};

/**
 * Berechnet den bereits zugewiesenen Betrag einer Transaktion
 */
export const getAssignedAmountOfTransaction = (tx: BankTransaction): number => {
  if (tx.assignments && tx.assignments.length > 0) {
    return tx.assignments.reduce((sum: number, a: TransactionAssignment) => sum + a.amount, 0);
  }
  if (tx.linkedInvoiceId) {
    return Math.abs(tx.amount);
  }
  return 0;
};

/**
 * Berechnet den noch nicht zugewiesenen Betrag einer Transaktion
 */
export const getUnassignedAmountOfTransaction = (tx: BankTransaction): number => {
  return Math.abs(tx.amount) - getAssignedAmountOfTransaction(tx);
};
