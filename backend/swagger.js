/**
 * @swagger
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *   schemas:
 *     Invoice:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           description: Eindeutige ID der Rechnung
 *         number:
 *           type: string
 *           description: Rechnungsnummer
 *         type:
 *           type: string
 *           enum: [incoming, outgoing]
 *           description: Typ (Eingang oder Ausgang)
 *         date:
 *           type: string
 *           format: date
 *           description: Rechnungsdatum
 *         dueDate:
 *           type: string
 *           format: date
 *           description: Fälligkeitsdatum
 *         supplier:
 *           type: string
 *           description: Lieferant (bei Eingangsrechnung)
 *         customer:
 *           type: string
 *           description: Kunde (bei Ausgangsrechnung)
 *         amount:
 *           type: number
 *           description: Nettobetrag
 *         taxAmount:
 *           type: number
 *           description: USt-Betrag
 *         taxRate:
 *           type: number
 *           description: USt-Satz in Prozent
 *         status:
 *           type: string
 *           enum: [Entwurf, Offen, Bezahlt, Überfällig, Storniert]
 *         category:
 *           type: string
 *           description: Kategorie/Kostenstelle
 *         projectId:
 *           type: string
 *           description: Verknüpftes Projekt
 *         paidAmount:
 *           type: number
 *           description: Bereits bezahlter Betrag
 *     
 *     Contact:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         type:
 *           type: string
 *           enum: [customer, supplier, both]
 *         companyName:
 *           type: string
 *         firstName:
 *           type: string
 *         lastName:
 *           type: string
 *         email:
 *           type: string
 *         phone:
 *           type: string
 *         address:
 *           type: string
 *         postalCode:
 *           type: string
 *         city:
 *           type: string
 *         country:
 *           type: string
 *         vatNumber:
 *           type: string
 *     
 *     Project:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         number:
 *           type: string
 *         name:
 *           type: string
 *         client:
 *           type: string
 *         status:
 *           type: string
 *           enum: [Planung, In Arbeit, Abgeschlossen, Pausiert]
 *         budgetTotal:
 *           type: number
 *         budgetUsed:
 *           type: number
 *         startDate:
 *           type: string
 *           format: date
 *         endDate:
 *           type: string
 *           format: date
 *     
 *     Offer:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         number:
 *           type: string
 *         date:
 *           type: string
 *           format: date
 *         validUntil:
 *           type: string
 *           format: date
 *         customerId:
 *           type: string
 *         customerName:
 *           type: string
 *         subject:
 *           type: string
 *         items:
 *           type: array
 *           items:
 *             type: object
 *         totalNet:
 *           type: number
 *         totalGross:
 *           type: number
 *         status:
 *           type: string
 *           enum: [Entwurf, Versendet, Angenommen, Abgelehnt]
 *     
 *     Order:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         number:
 *           type: string
 *         date:
 *           type: string
 *           format: date
 *         customerId:
 *           type: string
 *         customerName:
 *           type: string
 *         subject:
 *           type: string
 *         items:
 *           type: array
 *           items:
 *             type: object
 *         totalNet:
 *           type: number
 *         totalGross:
 *           type: number
 *         status:
 *           type: string
 *           enum: [Offen, In Bearbeitung, Abgeschlossen, Storniert]
 *     
 *     Task:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         title:
 *           type: string
 *         description:
 *           type: string
 *         dueDate:
 *           type: string
 *           format: date
 *         priority:
 *           type: string
 *           enum: [Low, Medium, High]
 *         completed:
 *           type: boolean
 *         assignee:
 *           type: string
 *     
 *     User:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         username:
 *           type: string
 *         name:
 *           type: string
 *         email:
 *           type: string
 *         role:
 *           type: string
 *           enum: [admin, employee]
 *     
 *     ArchiveDocument:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         filename:
 *           type: string
 *         originalName:
 *           type: string
 *         mimeType:
 *           type: string
 *         size:
 *           type: number
 *         category:
 *           type: string
 *           enum: [invoice, offer, order, contract, blueprint, protocol, correspondence, other]
 *         tags:
 *           type: array
 *           items:
 *             type: string
 *         description:
 *           type: string
 *         uploadedAt:
 *           type: string
 *           format: date-time
 *         linkedInvoiceId:
 *           type: string
 *         linkedProjectId:
 *           type: string
 *         linkedContactId:
 *           type: string
 *         filePath:
 *           type: string
 *         downloadUrl:
 *           type: string
 *     
 *     LoginRequest:
 *       type: object
 *       required:
 *         - username
 *         - password
 *       properties:
 *         username:
 *           type: string
 *         password:
 *           type: string
 *     
 *     LoginResponse:
 *       type: object
 *       properties:
 *         token:
 *           type: string
 *         user:
 *           $ref: '#/components/schemas/User'
 *     
 *     Error:
 *       type: object
 *       properties:
 *         error:
 *           type: string
 *         message:
 *           type: string
 */

const swaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: 'Firmenapp API',
    version: '1.0.0',
    description: `
## Firmenapp REST API

Diese API ermöglicht die vollständige Steuerung der Firmenapp. Sie können:

- **Rechnungen** erstellen, abrufen, aktualisieren und löschen
- **Kontakte** (Kunden/Lieferanten) verwalten
- **Projekte** mit Budgets verwalten
- **Angebote & Aufträge** erstellen
- **Dokumente** im Archiv hochladen und verwalten
- **Aufgaben** erstellen und verwalten
- **KI-Analysen** durchführen (Rechnungserkennung, E-Mail-Analyse)

### Authentifizierung

Alle API-Aufrufe (außer Login) erfordern einen JWT-Token im Authorization Header:

\`\`\`
Authorization: Bearer <token>
\`\`\`

### Beispiel mit curl

\`\`\`bash
# Login und Token erhalten
TOKEN=$(curl -s -X POST http://localhost:3001/api/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"username":"admin","password":"admin123"}' | jq -r '.token')

# Rechnungen abrufen
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/invoices

# Neue Rechnung erstellen
curl -X POST http://localhost:3001/api/invoices \\
  -H "Authorization: Bearer $TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"outgoing","customer":"Müller GmbH","amount":1000}'
\`\`\`

### WebSocket Events

Für Echtzeit-Updates verbinden Sie sich mit Socket.IO:

\`\`\`javascript
const socket = io('http://localhost:3001');
socket.on('data_updated', (data) => {
  console.log('Daten aktualisiert:', data);
});
\`\`\`
    `,
    contact: {
      name: 'API Support',
      email: 'support@firmenapp.at'
    },
    license: {
      name: 'Proprietary',
    }
  },
  servers: [
    {
      url: 'http://localhost:3001',
      description: 'Lokaler Entwicklungsserver'
    },
    {
      url: 'https://api.ihre-domain.at',
      description: 'Produktionsserver'
    }
  ],
  tags: [
    { name: 'Auth', description: 'Authentifizierung' },
    { name: 'Invoices', description: 'Rechnungsverwaltung (Ein- und Ausgang)' },
    { name: 'Contacts', description: 'Kontakte (Kunden & Lieferanten)' },
    { name: 'Projects', description: 'Projektverwaltung' },
    { name: 'Offers', description: 'Angebotsverwaltung' },
    { name: 'Orders', description: 'Auftragsverwaltung' },
    { name: 'Tasks', description: 'Aufgabenverwaltung' },
    { name: 'Archive', description: 'Dokumenten-Archiv' },
    { name: 'AI', description: 'KI-Funktionen (Analyse, OCR)' },
    { name: 'Settings', description: 'Firmeneinstellungen' },
    { name: 'Users', description: 'Benutzerverwaltung' },
    { name: 'System', description: 'Systemstatus und Backups' }
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    }
  },
  security: [{ bearerAuth: [] }]
};

// API Endpoints Definition
const apiPaths = {
  // ============ AUTH ============
  '/api/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Benutzer anmelden',
      description: 'Authentifiziert einen Benutzer und gibt einen JWT-Token zurück',
      security: [],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/LoginRequest' },
            example: { username: 'admin', password: 'admin123' }
          }
        }
      },
      responses: {
        200: {
          description: 'Erfolgreiche Anmeldung',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginResponse' }
            }
          }
        },
        401: { description: 'Ungültige Anmeldedaten' }
      }
    }
  },

  // ============ INVOICES ============
  '/api/invoices': {
    get: {
      tags: ['Invoices'],
      summary: 'Alle Rechnungen abrufen',
      description: 'Gibt alle Rechnungen (Ein- und Ausgang) zurück',
      parameters: [
        { name: 'type', in: 'query', schema: { type: 'string', enum: ['incoming', 'outgoing'] }, description: 'Filter nach Typ' },
        { name: 'status', in: 'query', schema: { type: 'string' }, description: 'Filter nach Status' },
        { name: 'from', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Ab Datum' },
        { name: 'to', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Bis Datum' }
      ],
      responses: {
        200: {
          description: 'Liste aller Rechnungen',
          content: {
            'application/json': {
              schema: { type: 'array', items: { $ref: '#/components/schemas/Invoice' } }
            }
          }
        }
      }
    },
    post: {
      tags: ['Invoices'],
      summary: 'Neue Rechnung erstellen',
      description: 'Erstellt eine neue Ein- oder Ausgangsrechnung',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Invoice' },
            example: {
              type: 'outgoing',
              customer: 'Müller GmbH',
              amount: 1000,
              taxRate: 20,
              dueDate: '2025-01-15',
              items: [{ description: 'Beratung', quantity: 10, unitPrice: 100 }]
            }
          }
        }
      },
      responses: {
        201: { description: 'Rechnung erstellt', content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } } },
        400: { description: 'Ungültige Daten' }
      }
    }
  },
  '/api/invoices/{id}': {
    get: {
      tags: ['Invoices'],
      summary: 'Einzelne Rechnung abrufen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: {
        200: { description: 'Rechnung gefunden', content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } } },
        404: { description: 'Rechnung nicht gefunden' }
      }
    },
    put: {
      tags: ['Invoices'],
      summary: 'Rechnung aktualisieren',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } } },
      responses: {
        200: { description: 'Rechnung aktualisiert' },
        404: { description: 'Rechnung nicht gefunden' }
      }
    },
    delete: {
      tags: ['Invoices'],
      summary: 'Rechnung löschen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: {
        200: { description: 'Rechnung gelöscht' },
        404: { description: 'Rechnung nicht gefunden' }
      }
    }
  },
  '/api/invoices/{id}/pay': {
    post: {
      tags: ['Invoices'],
      summary: 'Rechnung als bezahlt markieren',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: {
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                amount: { type: 'number', description: 'Bezahlter Betrag (optional, default: Gesamtbetrag)' },
                date: { type: 'string', format: 'date', description: 'Zahlungsdatum' }
              }
            }
          }
        }
      },
      responses: { 200: { description: 'Zahlung erfasst' } }
    }
  },

  // ============ CONTACTS ============
  '/api/contacts': {
    get: {
      tags: ['Contacts'],
      summary: 'Alle Kontakte abrufen',
      parameters: [
        { name: 'type', in: 'query', schema: { type: 'string', enum: ['customer', 'supplier', 'both'] } },
        { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Suche nach Name/Firma' }
      ],
      responses: { 200: { description: 'Liste aller Kontakte', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Contact' } } } } } }
    },
    post: {
      tags: ['Contacts'],
      summary: 'Neuen Kontakt erstellen',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Contact' } } } },
      responses: { 201: { description: 'Kontakt erstellt' } }
    }
  },
  '/api/contacts/{id}': {
    get: {
      tags: ['Contacts'],
      summary: 'Einzelnen Kontakt abrufen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Kontakt gefunden' }, 404: { description: 'Nicht gefunden' } }
    },
    put: {
      tags: ['Contacts'],
      summary: 'Kontakt aktualisieren',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Contact' } } } },
      responses: { 200: { description: 'Kontakt aktualisiert' } }
    },
    delete: {
      tags: ['Contacts'],
      summary: 'Kontakt löschen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Kontakt gelöscht' } }
    }
  },

  // ============ PROJECTS ============
  '/api/projects': {
    get: {
      tags: ['Projects'],
      summary: 'Alle Projekte abrufen',
      responses: { 200: { description: 'Liste aller Projekte', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Project' } } } } } }
    },
    post: {
      tags: ['Projects'],
      summary: 'Neues Projekt erstellen',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Project' } } } },
      responses: { 201: { description: 'Projekt erstellt' } }
    }
  },
  '/api/projects/{id}': {
    get: {
      tags: ['Projects'],
      summary: 'Einzelnes Projekt abrufen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Projekt gefunden' } }
    },
    put: {
      tags: ['Projects'],
      summary: 'Projekt aktualisieren',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Project' } } } },
      responses: { 200: { description: 'Projekt aktualisiert' } }
    },
    delete: {
      tags: ['Projects'],
      summary: 'Projekt löschen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Projekt gelöscht' } }
    }
  },
  '/api/projects/{id}/budget': {
    get: {
      tags: ['Projects'],
      summary: 'Projektbudget abrufen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: {
        200: {
          description: 'Budget-Informationen',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  budgetTotal: { type: 'number' },
                  budgetUsed: { type: 'number' },
                  budgetRemaining: { type: 'number' },
                  percentUsed: { type: 'number' }
                }
              }
            }
          }
        }
      }
    }
  },

  // ============ OFFERS ============
  '/api/offers': {
    get: {
      tags: ['Offers'],
      summary: 'Alle Angebote abrufen',
      responses: { 200: { description: 'Liste aller Angebote', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Offer' } } } } } }
    },
    post: {
      tags: ['Offers'],
      summary: 'Neues Angebot erstellen',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Offer' } } } },
      responses: { 201: { description: 'Angebot erstellt' } }
    }
  },
  '/api/offers/{id}': {
    put: {
      tags: ['Offers'],
      summary: 'Angebot aktualisieren',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Angebot aktualisiert' } }
    },
    delete: {
      tags: ['Offers'],
      summary: 'Angebot löschen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Angebot gelöscht' } }
    }
  },
  '/api/offers/{id}/convert-to-order': {
    post: {
      tags: ['Offers'],
      summary: 'Angebot in Auftrag umwandeln',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Auftrag erstellt', content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } } } }
    }
  },

  // ============ ORDERS ============
  '/api/orders': {
    get: {
      tags: ['Orders'],
      summary: 'Alle Aufträge abrufen',
      responses: { 200: { description: 'Liste aller Aufträge', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Order' } } } } } }
    },
    post: {
      tags: ['Orders'],
      summary: 'Neuen Auftrag erstellen',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } } },
      responses: { 201: { description: 'Auftrag erstellt' } }
    }
  },
  '/api/orders/{id}/create-invoice': {
    post: {
      tags: ['Orders'],
      summary: 'Rechnung aus Auftrag erstellen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Rechnung erstellt', content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } } } }
    }
  },

  // ============ TASKS ============
  '/api/tasks': {
    get: {
      tags: ['Tasks'],
      summary: 'Alle Aufgaben abrufen',
      parameters: [
        { name: 'completed', in: 'query', schema: { type: 'boolean' } },
        { name: 'priority', in: 'query', schema: { type: 'string', enum: ['Low', 'Medium', 'High'] } }
      ],
      responses: { 200: { description: 'Liste aller Aufgaben', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Task' } } } } } }
    },
    post: {
      tags: ['Tasks'],
      summary: 'Neue Aufgabe erstellen',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Task' } } } },
      responses: { 201: { description: 'Aufgabe erstellt' } }
    }
  },
  '/api/tasks/{id}': {
    put: {
      tags: ['Tasks'],
      summary: 'Aufgabe aktualisieren',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Aufgabe aktualisiert' } }
    },
    delete: {
      tags: ['Tasks'],
      summary: 'Aufgabe löschen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Aufgabe gelöscht' } }
    }
  },
  '/api/tasks/{id}/toggle': {
    post: {
      tags: ['Tasks'],
      summary: 'Aufgabe als erledigt/offen markieren',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Status geändert' } }
    }
  },

  // ============ ARCHIVE ============
  '/api/archive': {
    get: {
      tags: ['Archive'],
      summary: 'Alle Dokumente im Archiv abrufen',
      parameters: [
        { name: 'category', in: 'query', schema: { type: 'string', enum: ['invoice', 'offer', 'order', 'contract', 'blueprint', 'protocol', 'correspondence', 'other'] } },
        { name: 'search', in: 'query', schema: { type: 'string' } }
      ],
      responses: { 200: { description: 'Liste aller Dokumente', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/ArchiveDocument' } } } } } }
    }
  },
  '/api/archive/upload': {
    post: {
      tags: ['Archive'],
      summary: 'Dokument hochladen',
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: {
                file: { type: 'string', format: 'binary' },
                metadata: { type: 'string', description: 'JSON mit Kategorie, Tags, Verknüpfungen' }
              }
            }
          }
        }
      },
      responses: { 201: { description: 'Dokument hochgeladen', content: { 'application/json': { schema: { $ref: '#/components/schemas/ArchiveDocument' } } } } }
    }
  },
  '/api/archive/{id}': {
    get: {
      tags: ['Archive'],
      summary: 'Dokument herunterladen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Dokument-Datei' } }
    },
    delete: {
      tags: ['Archive'],
      summary: 'Dokument löschen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Dokument gelöscht' } }
    }
  },

  // ============ AI ============
  '/api/ai/analyze-invoice': {
    post: {
      tags: ['AI'],
      summary: 'Rechnung mit KI analysieren (OCR)',
      description: 'Lädt ein PDF/Bild hoch und extrahiert automatisch Rechnungsdaten',
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: {
                file: { type: 'string', format: 'binary', description: 'PDF oder Bild der Rechnung' }
              }
            }
          }
        }
      },
      responses: {
        200: {
          description: 'Extrahierte Rechnungsdaten',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  invoiceNumber: { type: 'string' },
                  date: { type: 'string' },
                  supplier: { type: 'string' },
                  amount: { type: 'number' },
                  taxAmount: { type: 'number' },
                  items: { type: 'array', items: { type: 'object' } }
                }
              }
            }
          }
        }
      }
    }
  },
  '/api/ai/analyze-email': {
    post: {
      tags: ['AI'],
      summary: 'E-Mail mit KI analysieren',
      requestBody: {
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                subject: { type: 'string' },
                body: { type: 'string' },
                from: { type: 'string' }
              }
            }
          }
        }
      },
      responses: {
        200: {
          description: 'Analyse-Ergebnis',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  priority: { type: 'string' },
                  suggestedActions: { type: 'array', items: { type: 'string' } },
                  summary: { type: 'string' }
                }
              }
            }
          }
        }
      }
    }
  },
  '/api/ai/chat': {
    post: {
      tags: ['AI'],
      summary: 'Mit KI-Assistent chatten',
      description: 'Stellen Sie Fragen zur App, zu Rechnungen, Projekten etc.',
      requestBody: {
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                message: { type: 'string', description: 'Ihre Frage oder Anweisung' },
                context: { type: 'object', description: 'Optionaler Kontext (aktuelle Seite, ausgewählte Elemente etc.)' }
              }
            }
          }
        }
      },
      responses: {
        200: {
          description: 'KI-Antwort',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  response: { type: 'string' },
                  actions: { type: 'array', items: { type: 'object' }, description: 'Vorgeschlagene Aktionen' }
                }
              }
            }
          }
        }
      }
    }
  },

  // ============ SETTINGS ============
  '/api/settings': {
    get: {
      tags: ['Settings'],
      summary: 'Firmeneinstellungen abrufen',
      responses: {
        200: {
          description: 'Aktuelle Einstellungen',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  companyName: { type: 'string' },
                  address: { type: 'string' },
                  email: { type: 'string' },
                  phone: { type: 'string' },
                  taxId: { type: 'string' },
                  bankName: { type: 'string' },
                  iban: { type: 'string' },
                  bic: { type: 'string' },
                  invoicePrefix: { type: 'string' },
                  defaultTaxRate: { type: 'number' },
                  dunningSettings: { type: 'object' }
                }
              }
            }
          }
        }
      }
    },
    put: {
      tags: ['Settings'],
      summary: 'Firmeneinstellungen aktualisieren',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { 200: { description: 'Einstellungen aktualisiert' } }
    }
  },

  // ============ USERS ============
  '/api/users': {
    get: {
      tags: ['Users'],
      summary: 'Alle Benutzer abrufen (nur Admin)',
      responses: { 200: { description: 'Liste aller Benutzer', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/User' } } } } } }
    },
    post: {
      tags: ['Users'],
      summary: 'Neuen Benutzer erstellen (nur Admin)',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } },
      responses: { 201: { description: 'Benutzer erstellt' } }
    }
  },

  // ============ SYSTEM ============
  '/api/status': {
    get: {
      tags: ['System'],
      summary: 'Systemstatus abrufen',
      security: [],
      responses: {
        200: {
          description: 'Systemstatus',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  status: { type: 'string' },
                  version: { type: 'string' },
                  uptime: { type: 'number' }
                }
              }
            }
          }
        }
      }
    }
  },
  '/api/backup': {
    post: {
      tags: ['System'],
      summary: 'Backup erstellen',
      responses: {
        200: {
          description: 'Backup erstellt',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  filename: { type: 'string' },
                  createdAt: { type: 'string' },
                  size: { type: 'number' }
                }
              }
            }
          }
        }
      }
    }
  },
  '/api/backup/{id}/restore': {
    post: {
      tags: ['System'],
      summary: 'Backup wiederherstellen',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Backup wiederhergestellt' } }
    }
  },

  // ============ SEARCH ============
  '/api/search': {
    get: {
      tags: ['System'],
      summary: 'Globale Suche über alle Module',
      parameters: [
        { name: 'q', in: 'query', required: true, schema: { type: 'string' }, description: 'Suchbegriff' },
        { name: 'modules', in: 'query', schema: { type: 'string' }, description: 'Kommagetrennte Module (invoices,contacts,projects)' }
      ],
      responses: {
        200: {
          description: 'Suchergebnisse',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  invoices: { type: 'array', items: { $ref: '#/components/schemas/Invoice' } },
                  contacts: { type: 'array', items: { $ref: '#/components/schemas/Contact' } },
                  projects: { type: 'array', items: { $ref: '#/components/schemas/Project' } }
                }
              }
            }
          }
        }
      }
    }
  }
};

// Combine definition with paths
const swaggerSpec = {
  ...swaggerDefinition,
  paths: apiPaths
};

module.exports = swaggerSpec;
