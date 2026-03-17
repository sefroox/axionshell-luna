#!/usr/bin/env node
const path = require('path');
const fs = require('fs');
const { getTenantDb, initTenantStructure, getTenantDocumentDir } = require('./database/tenant');
const PREFIX = 'nexgen_';
const SP = 'nexgen';
initTenantStructure(PREFIX);
const ensureDir = d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); };
const UPLOADS = path.join(__dirname, '..', 'uploads');

async function makePDF(fp, title, lines) {
  try {
    const PDFDocument = require('pdfkit');
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const s = fs.createWriteStream(fp);
    doc.pipe(s);
    doc.fontSize(18).font('Helvetica-Bold').text(title, { align: 'center' }).moveDown();
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#ccc').moveDown();
    doc.fontSize(10).font('Helvetica');
    for (const l of lines) {
      if (l.startsWith('##')) { doc.moveDown(0.3).font('Helvetica-Bold').text(l.slice(3)).font('Helvetica'); }
      else if (l === '---') { doc.moveDown(0.2).moveTo(50, doc.y).lineTo(545, doc.y).stroke('#eee').moveDown(0.2); }
      else doc.text(l);
    }
    doc.end();
    await new Promise(r => s.on('finish', r));
  } catch(e) { fs.writeFileSync(fp, title + '\n' + lines.join('\n')); }
}

async function seed() {
  console.log('Seed startet...\n');

  // === KONTAKTE ===
  const contacts = getTenantDb('contacts', PREFIX);
  const CD = [
    {id:'c-1',firstName:'Markus',lastName:'Steiner',companyName:'Steiner Bau GmbH',email:'markus@steinerbau.at',phone:'+43 1 2345671',type:'company',iban:'AT12 3456 7890 1234 5678',bic:'GIBAATWWXXX',uid:'ATU12345678',address:'Hauptstrasse 15',zip:'1010',city:'Wien',country:'AT'},
    {id:'c-2',firstName:'Anna',lastName:'Berger',companyName:'Berger Elektrotechnik',email:'anna@berger-elektro.at',phone:'+43 1 2345672',type:'company',iban:'AT22 3456 7890 2345 6789',bic:'BKAUATWW',uid:'ATU23456789',address:'Linzer Str 42',zip:'4020',city:'Linz',country:'AT'},
    {id:'c-3',firstName:'Thomas',lastName:'Hofer',companyName:'Hofer Installationen',email:'thomas@hofer-install.at',phone:'+43 1 2345673',type:'company',iban:'AT32 3456 7890 3456 7890',bic:'RLNWATWW',uid:'ATU34567890',address:'Grazer Platz 7',zip:'8010',city:'Graz',country:'AT'},
    {id:'c-4',firstName:'Lisa',lastName:'Wimmer',companyName:'Wimmer Architekten',email:'lisa@wimmer-arch.at',phone:'+43 1 2345674',type:'company',iban:'AT42 3456 7890 4567 8901',bic:'RLNWATWW',uid:'ATU45678901',address:'Salzburger G 3',zip:'5020',city:'Salzburg',country:'AT'},
    {id:'c-5',firstName:'Stefan',lastName:'Pichler',companyName:'',email:'stefan.pichler@gmail.com',phone:'+43 664 1234567',type:'person',iban:'AT52 3456 7890 5678 9012',address:'Wiener Str 88',zip:'1020',city:'Wien',country:'AT'},
    {id:'c-6',firstName:'Maria',lastName:'Gruber',companyName:'Gruber Dach & Fassade',email:'maria@gruber-dach.at',phone:'+43 1 2345676',type:'company',iban:'AT62 3456 7890 6789 0123',bic:'GIBAATWWXXX',uid:'ATU67890123',address:'Dachstr 12',zip:'1030',city:'Wien',country:'AT'},
    {id:'c-7',firstName:'Peter',lastName:'Moser',companyName:'Moser Erdbau',email:'peter@moser-erdbau.at',phone:'+43 1 2345677',type:'company',iban:'AT72 3456 7890 7890 1234',bic:'BKAUATWW',uid:'ATU78901234',address:'Bauweg 5',zip:'1040',city:'Wien',country:'AT'},
    {id:'c-8',firstName:'Sandra',lastName:'Mayr',companyName:'Mayr Fenster & Tueren',email:'sandra@mayr-fenster.at',phone:'+43 1 2345678',type:'company',iban:'AT82 3456 7890 8901 2345',bic:'RLNWATWW',uid:'ATU89012345',address:'Fensterplatz 9',zip:'1050',city:'Wien',country:'AT'},
    {id:'c-9',firstName:'Robert',lastName:'Kern',companyName:'Kern Stahl & Metall',email:'robert@kern-stahl.at',phone:'+43 1 5551001',type:'company',iban:'AT92 5500 0000 1234 5678',bic:'GIBAATWWXXX',uid:'ATU90123456',address:'Stahlgasse 22',zip:'1060',city:'Wien',country:'AT'},
    {id:'c-10',firstName:'Eva',lastName:'Richter',companyName:'Richter Malerei GmbH',email:'eva@richter-malerei.at',phone:'+43 1 5551002',type:'company',iban:'AT02 5500 0000 2345 6789',bic:'BKAUATWW',uid:'ATU01234567',address:'Farbweg 8',zip:'1070',city:'Wien',country:'AT'},
    {id:'c-11',firstName:'Georg',lastName:'Bauer',companyName:'Bauer Transporte',email:'georg@bauer-transport.at',phone:'+43 1 5551003',type:'company',iban:'AT12 5500 0000 3456 7890',bic:'RLNWATWW',uid:'ATU11223344',address:'Transportweg 3',zip:'1100',city:'Wien',country:'AT'},
    {id:'c-12',firstName:'',lastName:'',companyName:'Raiffeisenbank Wien',email:'firmenkunden@raiffeisen.at',phone:'+43 1 71707',type:'company',iban:'AT89 3500 0000 0801 4517',bic:'RLNWATWW',address:'Am Stadtpark 9',zip:'1030',city:'Wien',country:'AT'},
  ];
  CD.forEach(c => contacts.upsert(c));
  console.log(CD.length + ' Kontakte');

  // === PROJEKTE ===
  const projects = getTenantDb('projects', PREFIX);
  const PD = [
    {id:'p-1001',number:'KST-001',name:'Wohnbau Donaustadt',costCenterCode:'KST-001',address:'Donaustadtstr 45, 1220 Wien',manager:'Markus Steiner',client:'Stefan Pichler',budget:450000,status:'In Progress',startDate:'2025-01-15',endDate:'2025-12-31',description:'Neubau 12 Wohneinheiten',diaryEntries:[
      {id:'d-1',date:'2025-02-10',weather:'Sonnig',temperature:'5',staffCount:8,content:'Fundamentarbeiten abgeschlossen. Bodenplatte betoniert.',author:'Markus Steiner'},
      {id:'d-2',date:'2025-02-11',weather:'Bewoelkt',temperature:'3',staffCount:12,content:'EG-Mauerwerk begonnen. 5000 Ziegel angeliefert. Kran aufgestellt.',author:'Markus Steiner'},
      {id:'d-3',date:'2025-02-12',weather:'Regen',temperature:'2',staffCount:6,content:'Wetterbedingt eingeschraenkt. Elektro-Rohinstallation EG begonnen.',author:'Anna Berger'},
      {id:'d-4',date:'2025-02-13',weather:'Bewoelkt',temperature:'4',staffCount:14,content:'Mauerwerk fortgesetzt. Sanitaer KG begonnen.',author:'Markus Steiner'},
      {id:'d-5',date:'2025-02-14',weather:'Sonnig',temperature:'6',staffCount:16,content:'EG 70% fertig. Schalung Decke vorbereitet.',author:'Markus Steiner'},
    ]},
    {id:'p-1002',number:'KST-002',name:'Buerosanierung Innere Stadt',costCenterCode:'KST-002',address:'Kaerntner Ring 12, 1010 Wien',manager:'Lisa Wimmer',client:'Wimmer Architekten',budget:180000,status:'In Progress',startDate:'2025-03-01',endDate:'2025-08-30',description:'Sanierung 3. OG',diaryEntries:[
      {id:'d-10',date:'2025-03-01',weather:'Sonnig',temperature:'10',staffCount:4,content:'Projektstart. Demontage begonnen.',author:'Lisa Wimmer'},
      {id:'d-11',date:'2025-03-03',weather:'Bewoelkt',temperature:'8',staffCount:6,content:'Demontage fertig. 3 Deckenrisse dokumentiert.',author:'Lisa Wimmer'},
    ]},
    {id:'p-1003',number:'KST-003',name:'Dachsanierung Hietzing',costCenterCode:'KST-003',address:'Hietzinger Kai 88, 1130 Wien',manager:'Maria Gruber',client:'Stefan Pichler',budget:75000,status:'Planned',startDate:'2025-04-01',endDate:'2025-06-30',description:'Dach komplett + Daemmung',diaryEntries:[]},
    {id:'p-1004',number:'KST-004',name:'Tiefgarage Leopoldstadt',costCenterCode:'KST-004',address:'Praterstr 60, 1020 Wien',manager:'Peter Moser',client:'Moser Erdbau',budget:320000,status:'In Progress',startDate:'2025-01-01',endDate:'2025-09-30',description:'TG 40 Stellplaetze',diaryEntries:[
      {id:'d-20',date:'2025-01-15',weather:'Bewoelkt',temperature:'-2',staffCount:15,content:'3500m3 Aushub fertig. GW bei -4.2m.',author:'Peter Moser'},
      {id:'d-21',date:'2025-01-20',weather:'Schnee',temperature:'-5',staffCount:10,content:'Spundwand begonnen. 120 HEB300 geliefert.',author:'Peter Moser'},
      {id:'d-22',date:'2025-02-01',weather:'Sonnig',temperature:'1',staffCount:18,content:'Spundwand fertig. Sauberkeitsschicht UG2.',author:'Peter Moser'},
    ]},
    {id:'p-1005',number:'KST-005',name:'Fassade Margareten',costCenterCode:'KST-005',address:'Margaretenstr 120, 1050 Wien',manager:'Eva Richter',client:'Richter Malerei GmbH',budget:95000,status:'In Progress',startDate:'2025-02-01',endDate:'2025-05-31',description:'WDVS 16cm 5 Geschosse',diaryEntries:[
      {id:'d-30',date:'2025-02-03',weather:'Bewoelkt',temperature:'4',staffCount:6,content:'Geruest aufgestellt. Schadstoffpruefung veranlasst.',author:'Eva Richter'},
    ]},
    {id:'p-1006',number:'KST-006',name:'Hallenbau Simmering',costCenterCode:'KST-006',address:'Simmeringer Hauptstr 200, 1110 Wien',manager:'Robert Kern',client:'Kern Stahl & Metall',budget:580000,status:'Planned',startDate:'2025-06-01',endDate:'2026-03-31',description:'Stahlhalle 1200m2',diaryEntries:[]},
  ];
  PD.forEach(p => projects.upsert(p));
  console.log(PD.length + ' Projekte');

  // KST
  const costCenters = getTenantDb('costCenters', PREFIX);
  const KST = PD.map(p => ({id:p.id,name:p.name,code:p.costCenterCode,type:'project'}));
  KST.push({id:'kst-allgemein',name:'Verwaltung',code:'KST-ALLG',type:'overhead'},{id:'kst-fuhrpark',name:'Fuhrpark',code:'KST-FP',type:'overhead'},{id:'kst-werkzeug',name:'Werkzeug',code:'KST-WG',type:'overhead'});
  KST.forEach(c => costCenters.upsert(c));
  console.log(KST.length + ' Kostenstellen');

  // === EINGANGSRECHNUNGEN + PDFs ===
  const invoicesIn = getTenantDb('invoicesIncoming', PREFIX);
  const erDir = getTenantDocumentDir(PREFIX, 'eingangsrechnungen');
  ensureDir(erDir);
  const ER = [
    {id:'er-1001',number:'ER-2025-001',supplier:'Steiner Bau GmbH',amount:12500,netAmount:10416.67,taxAmount:2083.33,taxRate:20,date:'2025-01-20',dueDate:'2025-02-20',status:'Paid',category:'Bau',iban:'AT12 3456 7890 1234 5678',allocations:[{entityId:'p-1001',entityType:'project',amount:12500,percentage:100}],description:'Fundamentarbeiten Wohnbau'},
    {id:'er-1002',number:'ER-2025-002',supplier:'Berger Elektrotechnik',amount:8400,netAmount:7000,taxAmount:1400,taxRate:20,date:'2025-01-25',dueDate:'2025-02-25',status:'Paid',category:'Elektro',iban:'AT22 3456 7890 2345 6789',allocations:[{entityId:'p-1001',entityType:'project',amount:5040,percentage:60},{entityId:'p-1002',entityType:'project',amount:3360,percentage:40}],description:'Elektro EG + Buero'},
    {id:'er-1003',number:'ER-2025-003',supplier:'Hofer Installationen',amount:6200,netAmount:5166.67,taxAmount:1033.33,taxRate:20,date:'2025-02-01',dueDate:'2025-03-01',status:'Pending',category:'Sanitaer',iban:'AT32 3456 7890 3456 7890',allocations:[{entityId:'p-1001',entityType:'project',amount:6200,percentage:100}],description:'Sanitaer-Rohinstallation EG'},
    {id:'er-1004',number:'ER-2025-004',supplier:'Moser Erdbau',amount:45000,netAmount:37500,taxAmount:7500,taxRate:20,date:'2025-01-10',dueDate:'2025-02-10',status:'Paid',category:'Erdarbeiten',iban:'AT72 3456 7890 7890 1234',allocations:[{entityId:'p-1004',entityType:'project',amount:45000,percentage:100}],description:'Aushub TG 3500m3'},
    {id:'er-1005',number:'ER-2025-005',supplier:'Mayr Fenster & Tueren',amount:18900,netAmount:15750,taxAmount:3150,taxRate:20,date:'2025-02-05',dueDate:'2025-03-05',status:'Pending',category:'Fenster',iban:'AT82 3456 7890 8901 2345',allocations:[{entityId:'p-1002',entityType:'project',amount:18900,percentage:100}],description:'24 Fenster Buero 3.OG'},
    {id:'er-1006',number:'ER-2025-006',supplier:'Gruber Dach & Fassade',amount:32000,netAmount:26666.67,taxAmount:5333.33,taxRate:20,date:'2025-02-10',dueDate:'2025-03-10',status:'Draft',category:'Dach',iban:'AT62 3456 7890 6789 0123',allocations:[{entityId:'p-1003',entityType:'project',amount:32000,percentage:100}],description:'Dachstuhl + Daemmung'},
    {id:'er-1007',number:'ER-2025-007',supplier:'Steiner Bau GmbH',amount:3200,netAmount:2666.67,taxAmount:533.33,taxRate:20,date:'2025-02-12',dueDate:'2025-03-12',status:'Pending',category:'Sonstiges',iban:'AT12 3456 7890 1234 5678',allocations:[{entityId:'kst-allgemein',entityType:'costcenter',amount:3200,percentage:100}],description:'Bueromaterial'},
    {id:'er-1008',number:'ER-2025-008',supplier:'Berger Elektrotechnik',amount:2800,netAmount:2333.33,taxAmount:466.67,taxRate:20,date:'2025-02-15',dueDate:'2025-03-15',status:'Pending',category:'Elektro',iban:'AT22 3456 7890 2345 6789',allocations:[{entityId:'p-1004',entityType:'project',amount:2800,percentage:100}],description:'Beleuchtung TG UG1'},
    {id:'er-1009',number:'ER-2025-009',supplier:'Kern Stahl & Metall',amount:28500,netAmount:23750,taxAmount:4750,taxRate:20,date:'2025-01-28',dueDate:'2025-02-28',status:'Paid',category:'Material',iban:'AT92 5500 0000 1234 5678',allocations:[{entityId:'p-1004',entityType:'project',amount:28500,percentage:100}],description:'Bewehrungsstahl 45t'},
    {id:'er-1010',number:'ER-2025-010',supplier:'Richter Malerei GmbH',amount:4800,netAmount:4000,taxAmount:800,taxRate:20,date:'2025-02-08',dueDate:'2025-03-08',status:'Pending',category:'Maler',iban:'AT02 5500 0000 2345 6789',allocations:[{entityId:'p-1005',entityType:'project',amount:4800,percentage:100}],description:'Geruest Fassade'},
    {id:'er-1011',number:'ER-2025-011',supplier:'Bauer Transporte',amount:7200,netAmount:6000,taxAmount:1200,taxRate:20,date:'2025-01-18',dueDate:'2025-02-18',status:'Paid',category:'Transport',iban:'AT12 5500 0000 3456 7890',allocations:[{entityId:'p-1004',entityType:'project',amount:5400,percentage:75},{entityId:'p-1001',entityType:'project',amount:1800,percentage:25}],description:'Transporte Jaenner'},
    {id:'er-1012',number:'ER-2025-012',supplier:'Hofer Installationen',amount:15600,netAmount:13000,taxAmount:2600,taxRate:20,date:'2025-02-18',dueDate:'2025-03-18',status:'Draft',category:'Heizung',iban:'AT32 3456 7890 3456 7890',allocations:[{entityId:'p-1001',entityType:'project',amount:15600,percentage:100}],description:'FBH EG+OG1'},
    {id:'er-1013',number:'ER-2025-013',supplier:'Bauer Transporte',amount:1850,netAmount:1541.67,taxAmount:308.33,taxRate:20,date:'2025-02-20',dueDate:'2025-03-20',status:'Draft',category:'Transport',iban:'AT12 5500 0000 3456 7890',allocations:[{entityId:'kst-fuhrpark',entityType:'costcenter',amount:1850,percentage:100}],description:'Diesel Feb'},
    {id:'er-1014',number:'ER-2025-014',supplier:'Steiner Bau GmbH',amount:35000,netAmount:29166.67,taxAmount:5833.33,taxRate:20,date:'2025-02-22',dueDate:'2025-03-22',status:'Pending',category:'Bau',iban:'AT12 3456 7890 1234 5678',allocations:[{entityId:'p-1001',entityType:'project',amount:35000,percentage:100}],description:'Mauerwerk+Decke EG'},
    {id:'er-1015',number:'ER-2025-015',supplier:'Richter Malerei GmbH',amount:22400,netAmount:18666.67,taxAmount:3733.33,taxRate:20,date:'2025-02-25',dueDate:'2025-03-25',status:'Draft',category:'Fassade',iban:'AT02 5500 0000 2345 6789',allocations:[{entityId:'p-1005',entityType:'project',amount:22400,percentage:100}],description:'WDVS 450m2'},
  ];
  for (const i of ER) {
    const fn = `${i.number}.pdf`; i.fileUrl = `/uploads/${SP}/eingangsrechnungen/${fn}`; i.type = 'incoming'; i.customer = 'NexGen GmbH';
    await makePDF(path.join(erDir,fn), `RECHNUNG ${i.number}`, [`## ${i.supplier}`,`Nr: ${i.number}  Datum: ${i.date}  Faellig: ${i.dueDate}`,'---',i.description,'---',`Netto: EUR ${i.netAmount.toFixed(2)}`,`USt: EUR ${i.taxAmount.toFixed(2)}`,`Brutto: EUR ${i.amount.toFixed(2)}`,'---',`IBAN: ${i.iban}`]);
    invoicesIn.upsert(i);
  }
  console.log(ER.length + ' Eingangsrechnungen + PDFs');

  // === AUSGANGSRECHNUNGEN + PDFs ===
  const invoicesOut = getTenantDb('invoicesOutgoing', PREFIX);
  const arDir = getTenantDocumentDir(PREFIX, 'ausgangsrechnungen');
  ensureDir(arDir);
  const ARD = [
    {id:'ar-1001',number:'AR-2025-001',customer:'Stefan Pichler',amount:25000,netAmount:20833.33,taxAmount:4166.67,taxRate:20,date:'2025-01-30',dueDate:'2025-02-28',status:'Paid',projectId:'p-1001',description:'TR1 Rohbau Wohnbau',items:[{description:'Fundament',amount:15000,taxRate:20},{description:'EG Mauerwerk',amount:10000,taxRate:20}]},
    {id:'ar-1002',number:'AR-2025-002',customer:'Wimmer Architekten',amount:48000,netAmount:40000,taxAmount:8000,taxRate:20,date:'2025-02-01',dueDate:'2025-03-01',status:'Paid',projectId:'p-1002',description:'Abschlag 1 Buerosanierung'},
    {id:'ar-1003',number:'AR-2025-003',customer:'Stefan Pichler',amount:38000,netAmount:31666.67,taxAmount:6333.33,taxRate:20,date:'2025-02-10',dueDate:'2025-03-10',status:'Sent',projectId:'p-1003',description:'Vorausrechnung Dach'},
    {id:'ar-1004',number:'AR-2025-004',customer:'Moser Erdbau',amount:95000,netAmount:79166.67,taxAmount:15833.33,taxRate:20,date:'2025-02-15',dueDate:'2025-03-15',status:'Sent',projectId:'p-1004',description:'TR TG Erd+Spundwand'},
    {id:'ar-1005',number:'AR-2025-005',customer:'Stefan Pichler',amount:60000,netAmount:50000,taxAmount:10000,taxRate:20,date:'2025-02-20',dueDate:'2025-03-20',status:'Draft',projectId:'p-1001',description:'TR2 Decke EG+OG1'},
    {id:'ar-1006',number:'AR-2025-006',customer:'Richter Malerei GmbH',amount:42000,netAmount:35000,taxAmount:7000,taxRate:20,date:'2025-02-22',dueDate:'2025-03-22',status:'Draft',projectId:'p-1005',description:'Abschlag Fassade'},
    {id:'ar-1007',number:'AR-2025-007',customer:'Wimmer Architekten',amount:36000,netAmount:30000,taxAmount:6000,taxRate:20,date:'2025-02-25',dueDate:'2025-03-25',status:'Draft',projectId:'p-1002',description:'Abschlag 2 Trockenbau'},
    {id:'ar-1008',number:'AR-2025-008',customer:'Kern Stahl & Metall',amount:15000,netAmount:12500,taxAmount:2500,taxRate:20,date:'2025-02-28',dueDate:'2025-03-28',status:'Draft',projectId:'p-1006',description:'Planung Hallenbau'},
  ];
  for (const i of ARD) {
    const fn = `Rechnung_${i.number}.pdf`; i.fileUrl = `/uploads/${SP}/ausgangsrechnungen/${fn}`; i.type = 'outgoing'; i.supplier = 'NexGen GmbH';
    await makePDF(path.join(arDir,fn), `RECHNUNG ${i.number}`, ['## NexGen GmbH',`An: ${i.customer}`,`Nr: ${i.number}  Datum: ${i.date}`,'---',i.description,'---',`Netto: EUR ${i.netAmount.toFixed(2)}`,`USt: EUR ${i.taxAmount.toFixed(2)}`,`Brutto: EUR ${i.amount.toFixed(2)}`]);
    invoicesOut.upsert(i);
  }
  console.log(ARD.length + ' Ausgangsrechnungen + PDFs');

  // === ANGEBOTE ===
  const offers = getTenantDb('offers', PREFIX);
  [
    {id:'off-1001',number:'AN-2025-001',customerName:'Stefan Pichler',customerAddress:'Wiener Str 88, 1020',date:'2025-01-10',validUntil:'2025-02-10',status:'accepted',totalNet:420000,totalGross:504000,taxRate:20,description:'Wohnbau Donaustadt',items:[{description:'Rohbau',quantity:1,unitPrice:280000,amount:280000},{description:'Elektro',quantity:1,unitPrice:80000,amount:80000},{description:'Sanitaer',quantity:1,unitPrice:60000,amount:60000}]},
    {id:'off-1002',number:'AN-2025-002',customerName:'Wimmer Architekten',customerAddress:'Salzburger G 3, 5020',date:'2025-02-01',validUntil:'2025-03-01',status:'accepted',totalNet:160000,totalGross:192000,taxRate:20,description:'Buerosanierung',items:[{description:'Demontage',quantity:1,unitPrice:20000,amount:20000},{description:'Trockenbau',quantity:1,unitPrice:85000,amount:85000},{description:'Boden 320m2',quantity:320,unitPrice:65,amount:20800},{description:'Haustechnik',quantity:1,unitPrice:34200,amount:34200}]},
    {id:'off-1003',number:'AN-2025-003',customerName:'Stefan Pichler',customerAddress:'Wiener Str 88, 1020',date:'2025-02-05',validUntil:'2025-03-05',status:'sent',totalNet:65000,totalGross:78000,taxRate:20,description:'Dachsanierung',items:[{description:'Dachstuhl',quantity:1,unitPrice:35000,amount:35000},{description:'Daemmung',quantity:180,unitPrice:85,amount:15300},{description:'Eindeckung',quantity:180,unitPrice:75,amount:13500},{description:'Spengler',quantity:1,unitPrice:1200,amount:1200}]},
    {id:'off-1004',number:'AN-2025-004',customerName:'Moser Erdbau',customerAddress:'Bauweg 5, 1040',date:'2025-01-05',validUntil:'2025-02-05',status:'accepted',totalNet:290000,totalGross:348000,taxRate:20,description:'Tiefgarage GU',items:[{description:'Aushub',quantity:4500,unitPrice:12,amount:54000},{description:'Spundwand',quantity:1,unitPrice:86000,amount:86000},{description:'Stahlbeton',quantity:1,unitPrice:150000,amount:150000}]},
    {id:'off-1005',number:'AN-2025-005',customerName:'Richter Malerei GmbH',customerAddress:'Farbweg 8, 1070',date:'2025-01-20',validUntil:'2025-02-20',status:'accepted',totalNet:82000,totalGross:98400,taxRate:20,description:'Fassade Margareten',items:[{description:'Geruest',quantity:1,unitPrice:12000,amount:12000},{description:'WDVS 450m2',quantity:450,unitPrice:95,amount:42750},{description:'Anstrich',quantity:450,unitPrice:45,amount:20250},{description:'Fensterbaenke',quantity:30,unitPrice:233,amount:7000}]},
    {id:'off-1006',number:'AN-2025-006',customerName:'Kern Stahl & Metall',customerAddress:'Stahlgasse 22, 1060',date:'2025-02-15',validUntil:'2025-03-15',status:'sent',totalNet:520000,totalGross:624000,taxRate:20,description:'Hallenbau 1200m2',items:[{description:'Fundamente',quantity:1,unitPrice:120000,amount:120000},{description:'Stahl',quantity:1,unitPrice:250000,amount:250000},{description:'Dach+Fassade',quantity:1,unitPrice:95000,amount:95000},{description:'Buero',quantity:1,unitPrice:55000,amount:55000}]},
  ].forEach(o => offers.upsert(o));
  console.log('6 Angebote');

  // === SUBANGEBOTE ===
  const subOffers = getTenantDb('subcontractorOffers', PREFIX);
  [
    {id:'sub-1001',projectId:'p-1001',subcontractorName:'Berger Elektrotechnik',trade:'Elektro',offerAmount:80000,status:'accepted',date:'2025-01-05'},
    {id:'sub-1002',projectId:'p-1001',subcontractorName:'Hofer Installationen',trade:'Sanitaer',offerAmount:95000,status:'accepted',date:'2025-01-08'},
    {id:'sub-1003',projectId:'p-1002',subcontractorName:'Mayr Fenster & Tueren',trade:'Fenster',offerAmount:22000,status:'accepted',date:'2025-02-01'},
    {id:'sub-1004',projectId:'p-1003',subcontractorName:'Gruber Dach & Fassade',trade:'Dach',offerAmount:42000,status:'pending',date:'2025-02-05'},
    {id:'sub-1005',projectId:'p-1004',subcontractorName:'Steiner Bau GmbH',trade:'Stahlbeton',offerAmount:165000,status:'accepted',date:'2025-01-02'},
    {id:'sub-1006',projectId:'p-1004',subcontractorName:'Kern Stahl & Metall',trade:'Bewehrung',offerAmount:35000,status:'accepted',date:'2025-01-03'},
    {id:'sub-1007',projectId:'p-1005',subcontractorName:'Richter Malerei GmbH',trade:'WDVS',offerAmount:48000,status:'accepted',date:'2025-01-25'},
    {id:'sub-1008',projectId:'p-1001',subcontractorName:'Bauer Transporte',trade:'Transport',offerAmount:12000,status:'accepted',date:'2025-01-10'},
  ].forEach(s => subOffers.upsert(s));
  console.log('8 Subangebote');

  // === DARLEHEN + PDFs ===
  const loans = getTenantDb('loans', PREFIX);
  const dDir = getTenantDocumentDir(PREFIX, 'darlehen');
  ensureDir(dDir);
  const LD = [
    {id:'loan-1001',type:'taken',counterpartyName:'Raiffeisenbank Wien',amount:500000,interestRate:3.5,interestType:'p.a.',amortizationType:'annuity',paymentFrequency:1,startDate:'2024-06-01',endDate:'2034-06-01',collateral:'Grundbuch',status:'Active',contractInfo:'RB-2024-0815',autoPayment:true,transactions:[]},
    {id:'loan-1002',type:'taken',counterpartyName:'Erste Bank',amount:200000,interestRate:4.2,interestType:'p.a.',amortizationType:'annuity',paymentFrequency:1,startDate:'2025-01-01',endDate:'2030-01-01',collateral:'Buergschaft',status:'Active',contractInfo:'EB-2025-1234',autoPayment:true,transactions:[]},
    {id:'loan-1003',type:'given',counterpartyName:'Stefan Pichler',amount:50000,interestRate:2.0,interestType:'p.a.',amortizationType:'linear',paymentFrequency:3,startDate:'2025-01-15',endDate:'2027-01-15',collateral:'Keine',status:'Active',contractInfo:'GD-2025',autoPayment:false,transactions:[]},
  ];
  for (const l of LD) {
    const dg = l.type==='taken'?l.counterpartyName:'NexGen GmbH', dn = l.type==='taken'?'NexGen GmbH':l.counterpartyName;
    const fn = `Darlehen_DG-${dg.replace(/[^a-zA-Z0-9-]/g,'_').substring(0,30)}_an_DN-${dn.replace(/[^a-zA-Z0-9-]/g,'_').substring(0,30)}_${l.amount}_${l.startDate}.pdf`;
    l.documentUrl = `/uploads/${SP}/darlehen/${fn}`;
    await makePDF(path.join(dDir,fn), 'DARLEHENSVERTRAG', [`## DG: ${dg}`,`## DN: ${dn}`,'---',`EUR ${l.amount.toLocaleString('de-DE')}`,`${l.interestRate}% ${l.interestType}`,`${l.startDate} - ${l.endDate}`,`Sicherheit: ${l.collateral}`]);
    loans.upsert(l);
  }
  console.log(LD.length + ' Darlehen + PDFs');

  // === REST ===
  const tasks = getTenantDb('tasks', PREFIX);
  [{id:'task-1001',title:'Baustelleneinrichtung',status:'done',priority:'high',projectId:'p-1001',assignee:'Markus Steiner',dueDate:'2025-01-15'},
   {id:'task-1002',title:'Statik-Gutachten',status:'done',priority:'high',projectId:'p-1001',assignee:'Lisa Wimmer',dueDate:'2025-01-20'},
   {id:'task-1003',title:'Fenster bestellen',status:'in_progress',priority:'medium',projectId:'p-1002',assignee:'Sandra Mayr',dueDate:'2025-03-01'},
   {id:'task-1004',title:'Baugenehmigung Dach',status:'open',priority:'high',projectId:'p-1003',assignee:'Maria Gruber',dueDate:'2025-03-15'},
   {id:'task-1005',title:'Grundwassermessung',status:'in_progress',priority:'medium',projectId:'p-1004',assignee:'Peter Moser',dueDate:'2025-02-28'},
   {id:'task-1006',title:'ER Berger pruefen',status:'open',priority:'low',assignee:'Admin',dueDate:'2025-02-20'},
   {id:'task-1007',title:'Geruestpruefung',status:'open',priority:'high',projectId:'p-1005',assignee:'Eva Richter',dueDate:'2025-02-15'},
   {id:'task-1008',title:'Bewehrungsabnahme UG2',status:'in_progress',priority:'high',projectId:'p-1004',assignee:'Peter Moser',dueDate:'2025-02-10'},
   {id:'task-1009',title:'Angebot Halle finalisieren',status:'open',priority:'medium',projectId:'p-1006',assignee:'Admin',dueDate:'2025-03-01'},
   {id:'task-1010',title:'Lohnzettel Februar',status:'open',priority:'high',assignee:'Sabine Lechner',dueDate:'2025-03-05'}
  ].forEach(t => tasks.upsert(t));
  console.log('10 Tasks');

  const employees = getTenantDb('employees', PREFIX);
  [{id:'emp-1',firstName:'Markus',lastName:'Steiner',position:'Polier',department:'Bau',svNumber:'1234 010185',entryDate:'2020-03-01',isActive:true,isBuak:true,monthlyGross:4200},
   {id:'emp-2',firstName:'Johann',lastName:'Brandner',position:'Maurer',department:'Bau',svNumber:'2345 150390',entryDate:'2021-06-15',isActive:true,isBuak:true,monthlyGross:3200},
   {id:'emp-3',firstName:'Ahmed',lastName:'Yilmaz',position:'Hilfsarbeiter',department:'Bau',svNumber:'3456 220495',entryDate:'2023-01-10',isActive:true,isBuak:true,monthlyGross:2400},
   {id:'emp-4',firstName:'Sabine',lastName:'Lechner',position:'Buchhaltung',department:'Verwaltung',svNumber:'4567 080288',entryDate:'2019-09-01',isActive:true,isBuak:false,monthlyGross:3800},
   {id:'emp-5',firstName:'Karl',lastName:'Huber',position:'Baggerfahrer',department:'Erdbau',svNumber:'5678 121175',entryDate:'2018-04-01',isActive:true,isBuak:true,monthlyGross:3600},
   {id:'emp-6',firstName:'David',lastName:'Novak',position:'Lehrling',department:'Bau',svNumber:'6789 050106',entryDate:'2024-09-01',isActive:true,isBuak:true,monthlyGross:1200},
   {id:'emp-7',firstName:'Michael',lastName:'Wagner',position:'Bauleiter',department:'Bau',svNumber:'7890 030380',entryDate:'2017-01-01',isActive:true,isBuak:false,monthlyGross:5200},
   {id:'emp-8',firstName:'Christine',lastName:'Schwarz',position:'Sekretariat',department:'Verwaltung',svNumber:'8901 150592',entryDate:'2022-04-01',isActive:true,isBuak:false,monthlyGross:2800}
  ].forEach(e => employees.upsert(e));
  console.log('8 Mitarbeiter');

  const bankAccounts = getTenantDb('bankAccounts', PREFIX);
  [{id:'bank-1',name:'Geschaeftskonto Raiffeisen',iban:'AT89 3500 0000 0801 4517',bic:'RLNWATWW',bank:'Raiffeisenbank',balance:187430.50,isDefault:true},
   {id:'bank-2',name:'Sparkonto Erste Bank',iban:'AT48 2011 1826 4920 4300',bic:'GIBAATWWXXX',bank:'Erste Bank',balance:250000,isDefault:false}
  ].forEach(b => bankAccounts.upsert(b));
  console.log('2 Bankkonten');

  // === CSV KONTOAUSZUG ===
  const csvDir = path.join(UPLOADS, SP, 'banking');
  ensureDir(csvDir);
  const csv = [
    'Buchungstag;Betrag;Soll/Haben;Verwendungszweck;Auftraggeber/Empfaenger;IBAN',
    '10.01.2025;-45000,00;S;ER-2025-004 Aushub Tiefgarage;Moser Erdbau;AT72 3456 7890 7890 1234',
    '15.01.2025;-890,00;S;Betriebshaftpflicht Q1;Wiener Staedtische;',
    '18.01.2025;-7200,00;S;ER-2025-011 Materialtransporte;Bauer Transporte;AT12 5500 0000 3456 7890',
    '20.01.2025;-12500,00;S;ER-2025-001 Fundamentarbeiten;Steiner Bau GmbH;AT12 3456 7890 1234 5678',
    '20.01.2025;-350,00;S;Steuerberater Jan;Dr Mueller;',
    '25.01.2025;-8400,00;S;ER-2025-002 Elektro;Berger Elektrotechnik;AT22 3456 7890 2345 6789',
    '28.01.2025;-28500,00;S;ER-2025-009 Bewehrungsstahl;Kern Stahl & Metall;AT92 5500 0000 1234 5678',
    '30.01.2025;25000,00;H;AR-2025-001 TR1 Wohnbau;Stefan Pichler;AT52 3456 7890 5678 9012',
    '01.02.2025;-4861,11;S;Rate RB-2024-0815;Raiffeisenbank Wien;AT89 3500 0000 0801 4517',
    '01.02.2025;-3700,00;S;Rate EB-2025-1234;Erste Bank;AT48 2011 1826 4920 4300',
    '01.02.2025;48000,00;H;AR-2025-002 Buerosanierung;Wimmer Architekten;AT42 3456 7890 4567 8901',
    '05.02.2025;-4200,00;S;Gehalt Steiner Feb;Markus Steiner;',
    '05.02.2025;-3200,00;S;Gehalt Brandner Feb;Johann Brandner;',
    '05.02.2025;-2400,00;S;Gehalt Yilmaz Feb;Ahmed Yilmaz;',
    '05.02.2025;-3800,00;S;Gehalt Lechner Feb;Sabine Lechner;',
    '05.02.2025;-3600,00;S;Gehalt Huber Feb;Karl Huber;',
    '05.02.2025;-1200,00;S;Lehrling Novak Feb;David Novak;',
    '05.02.2025;-5200,00;S;Gehalt Wagner Feb;Michael Wagner;',
    '05.02.2025;-2800,00;S;Gehalt Schwarz Feb;Christine Schwarz;',
    '10.02.2025;-1250,00;S;Diesel Fuhrpark;OMV;',
    '12.02.2025;-420,00;S;Bueromaterial;Conrad;',
  ].join('\n');
  fs.writeFileSync(path.join(csvDir, 'Kontoauszug_Raiffeisen_Jan-Feb_2025.csv'), csv, 'utf-8');
  console.log('CSV Kontoauszug (21 Buchungen)');

  console.log('\n=== FERTIG ===');
  console.log('12 Kontakte | 6 Projekte | 9 KST | 15 ER | 8 AR | 6 Angebote | 8 Sub | 3 Darlehen | 10 Tasks | 8 MA | 2 Konten');
  console.log('PDFs: 15 ER + 8 AR + 3 Darlehen = 26 Fake-PDFs');
  console.log('CSV: uploads/nexgen/banking/Kontoauszug_Raiffeisen_Jan-Feb_2025.csv');
  console.log('\nBezahlte ER im CSV: 001, 002, 004, 009, 011');
  console.log('Bezahlte AR im CSV: 001, 002');
  console.log('\n-> sudo systemctl restart luna');
}
seed().catch(e => { console.error(e); process.exit(1); });
