// Generatore minimo di file Excel (.xlsx) con JSZip, senza altre librerie.
// Un foglio = { nome, colonne: [{ titolo, larghezza, tipo }], righe: [[...]], totale?: [...] }
// tipo: 'testo' | 'euro' | 'giornate' | 'numero' | 'percento'
import JSZip from 'jszip';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // caratteri di controllo non ammessi in XML
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

// indici degli stili definiti in styles.xml (cellXfs)
const STILE = { testo: 0, intestazione: 1, euro: 2, giornate: 3, numero: 4, percento: 5, titolo: 6, euroTot: 7, giornateTot: 8, testoTot: 9 };
const STILE_TOT = { euro: STILE.euroTot, giornate: STILE.giornateTot, testo: STILE.testoTot, numero: STILE.testoTot, percento: STILE.testoTot };

function lettera(n) {
  let s = '';
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function cella(rif, valore, stile) {
  if (valore == null || valore === '') return stile ? `<c r="${rif}" s="${stile}"/>` : '';
  if (typeof valore === 'number' && Number.isFinite(valore)) return `<c r="${rif}" s="${stile}"><v>${valore}</v></c>`;
  return `<c r="${rif}" s="${stile}" t="inlineStr"><is><t xml:space="preserve">${esc(valore)}</t></is></c>`;
}

function foglioXml(f) {
  const righe = [];
  let r = 1;
  const inizio = f.titolo ? 3 : 1;
  if (f.titolo) {
    righe.push(`<row r="1">${cella('A1', f.titolo, STILE.titolo)}</row>`);
    r = 3;
  }
  righe.push(`<row r="${r}">${f.colonne.map((c, i) => cella(`${lettera(i)}${r}`, c.titolo, STILE.intestazione)).join('')}</row>`);
  for (const riga of f.righe) {
    r++;
    righe.push(`<row r="${r}">${riga.map((v, i) => cella(`${lettera(i)}${r}`, v, STILE[f.colonne[i]?.tipo || 'testo'])).join('')}</row>`);
  }
  if (f.totale) {
    r++;
    righe.push(`<row r="${r}">${f.totale.map((v, i) => cella(`${lettera(i)}${r}`, v, STILE_TOT[f.colonne[i]?.tipo || 'testo'])).join('')}</row>`);
  }
  const cols = f.colonne.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.larghezza || 14}" customWidth="1"/>`).join('');
  const blocco = `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${inizio}" topLeftCell="A${inizio + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
  return `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${blocco}<cols>${cols}</cols><sheetData>${righe.join('')}</sheetData></worksheet>`;
}

const STYLES = `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="0.0"/><numFmt numFmtId="166" formatCode="0%"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B3A56"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF3"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="3" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="165" fontId="3" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Crea il file .xlsx e ritorna un Blob (browser) o un Uint8Array (node, per i test). */
export async function creaXlsx(fogli, formato = 'blob') {
  const zip = new JSZip();
  const nomi = fogli.map((f, i) => esc(String(f.nome || `Foglio${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)));
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${fogli.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomi.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fogli.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${fogli.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', STYLES);
  fogli.forEach((f, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, foglioXml(f)));
  return zip.generateAsync({ type: formato === 'blob' ? 'blob' : 'uint8array', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
}
