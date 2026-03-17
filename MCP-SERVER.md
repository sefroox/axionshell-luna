# 🤖 MCP Server für AxionShell

Das **Model Context Protocol (MCP)** ermöglicht es KI-Assistenten wie Claude, das gesamte ERP-System zu steuern.

## 🚀 Endpunkte

| Endpunkt | Beschreibung |
|----------|--------------|
| `GET /api/mcp/status` | Status & Info des MCP Servers |
| `GET /api/mcp/sse` | SSE-Verbindung für MCP Clients |
| `POST /api/mcp/message` | JSON-RPC Message Handler |
| `GET /api/mcp/tools` | Liste aller verfügbaren Tools |
| `POST /api/mcp/tools/:toolName` | Tool direkt aufrufen (HTTP API) |
| `GET /api/mcp/resources/:path` | Resource direkt abrufen (HTTP API) |

## 🔧 Verfügbare Tools (55+)

### Dashboard & Status
- `get_dashboard_stats` - KPIs und Statistiken
- `get_system_status` - Systemstatus

### Eingangsrechnungen
- `list_incoming_invoices` - Auflisten mit Filter
- `get_incoming_invoice` - Details abrufen
- `create_incoming_invoice` - Neue erstellen
- `update_incoming_invoice` - Aktualisieren
- `mark_incoming_invoice_paid` - Als bezahlt markieren
- `delete_incoming_invoice` - Löschen

### Ausgangsrechnungen
- `list_outgoing_invoices` - Auflisten mit Filter
- `get_outgoing_invoice` - Details abrufen
- `create_outgoing_invoice` - Neue erstellen (mit Positionen)
- `update_outgoing_invoice` - Aktualisieren
- `mark_outgoing_invoice_paid` - Als bezahlt markieren
- `delete_outgoing_invoice` - Löschen

### Kontakte
- `list_contacts` - Auflisten
- `get_contact` - Details abrufen
- `create_contact` - Neuen erstellen
- `update_contact` - Aktualisieren
- `delete_contact` - Löschen
- `search_contacts` - Suchen

### Projekte
- `list_projects` - Auflisten
- `get_project` - Details mit verknüpften Daten
- `get_project_financials` - Finanzübersicht
- `create_project` - Neues erstellen
- `update_project` - Aktualisieren
- `delete_project` - Löschen

### Angebote
- `list_offers` - Auflisten
- `get_offer` - Details abrufen
- `create_offer` - Neues erstellen
- `update_offer` - Aktualisieren
- `convert_offer_to_invoice` - In Rechnung umwandeln
- `delete_offer` - Löschen

### Aufgaben
- `list_tasks` - Auflisten mit Filter
- `get_task` - Details abrufen
- `create_task` - Neue erstellen
- `update_task` - Aktualisieren
- `complete_task` - Als erledigt markieren
- `delete_task` - Löschen

### Banking
- `list_bank_accounts` - Konten auflisten
- `get_bank_account` - Konto mit Saldo
- `list_transactions` - Transaktionen auflisten
- `create_transaction` - Transaktion erstellen
- `match_transaction_to_invoice` - Mit Rechnung verknüpfen

### Weitere
- `list_loans`, `get_loan`, `create_loan` - Darlehen
- `list_emails`, `get_email`, `send_email` - E-Mails
- `list_employees`, `get_employee`, `create_employee` - Mitarbeiter
- `list_documents`, `search_documents` - Dokumente
- `global_search` - Globale Suche
- `get_financial_report` - Finanzbericht
- `get_tax_report` - USt-Bericht
- `get_settings`, `update_settings` - Einstellungen

## 📦 Resources

| URI | Beschreibung |
|-----|--------------|
| `axionshell://dashboard` | Dashboard-Daten |
| `axionshell://invoices/incoming` | Eingangsrechnungen |
| `axionshell://invoices/outgoing` | Ausgangsrechnungen |
| `axionshell://contacts` | Kontakte |
| `axionshell://projects` | Projekte |
| `axionshell://offers` | Angebote |
| `axionshell://tasks` | Aufgaben |
| `axionshell://bank/accounts` | Bankkonten |
| `axionshell://employees` | Mitarbeiter |
| `axionshell://settings` | Einstellungen |

## 🔗 Verwendung

### 1. Claude Desktop (MCP Client)

In `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "axionshell": {
      "command": "curl",
      "args": ["-N", "https://deine-domain.com/api/mcp/sse"]
    }
  }
}
```

### 2. HTTP API (direkt)

```bash
# Status prüfen
curl https://deine-domain.com/api/mcp/status

# Tools auflisten
curl https://deine-domain.com/api/mcp/tools

# Tool aufrufen (mit Auth)
curl -X POST https://deine-domain.com/api/mcp/tools/list_incoming_invoices \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status": "open", "limit": 10}'

# Resource abrufen
curl https://deine-domain.com/api/mcp/resources/dashboard \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 3. JSON-RPC (MCP Protocol)

```bash
curl -X POST https://deine-domain.com/api/mcp/message \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "get_dashboard_stats",
      "arguments": {}
    }
  }'
```

## 🔐 Authentifizierung

- SSE und Message-Endpunkte: Keine Auth (für MCP Clients)
- HTTP API (`/api/mcp/tools/*`, `/api/mcp/resources/*`): JWT Token erforderlich

## 📊 Beispiel-Workflows

### Rechnung erstellen via KI

```
Benutzer: "Erstelle eine Rechnung für Müller GmbH über 1500€ für Beratungsleistungen"

KI ruft auf:
1. search_contacts({ query: "Müller GmbH" }) → findet Kontakt-ID
2. create_outgoing_invoice({
     customer_id: "...",
     items: [{
       description: "Beratungsleistungen",
       quantity: 1,
       unit_price: 1500,
       tax_rate: 20
     }]
   })
3. Bestätigt: "Rechnung RE-2025-00001 über 1.800€ brutto erstellt"
```

### Überfällige Rechnungen prüfen

```
Benutzer: "Welche Rechnungen sind überfällig?"

KI ruft auf:
1. list_incoming_invoices({ status: "overdue" })
2. list_outgoing_invoices({ status: "overdue" })
3. Antwortet mit Liste der überfälligen Rechnungen
```

---

Entwickelt für AxionShell ERP 🏢
