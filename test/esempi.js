// File di conteggio SINTETICI (dati inventati) con le stesse particolarità
// trovate nei file reali: date fuori mese, anni sbagliati, quantità individuali,
// totali scritti che non coincidono, gruppi ("2Ragazzi", "Mamma Papà").
import JSZip from 'jszip';

const INTESTAZIONE = ['DITTA ESEMPIO', 'Impianti elettrici', 'Via Esempio 1 - 00000 Città', 'P.IVA: 00000000000', '', 'DESCRIZIONE:'];

export const ESEMPI = {
  Luglio: [
    ...INTESTAZIONE,
    '01/07/2026                 Manodopera Ale                         1/2g',
    '10/07/2026                                Ale/mamma/papa/fra      1/2g',
    '15/07/2026                                Ale/mamma/papa/fra      1g',
    '17/07/2026                                Ale                     1/2g',
    '21/07/2026                                Ale/2Ragazzi            1g',
    '22/07/2026                                Ale/2ragazzi            1g',
    'TOTALE              Ale 4 ½g       mamma 1 ½ g   papa 1 ½ g   Fra 1 ½ g  Ragazzi 2g',
    'SPESE MATERIALE',
    'Ragazzi              100,00€',
    'Ferramenta           1.250,50€',
  ],
  Agosto: [
    ...INTESTAZIONE,
    '10/08/2026                 Manodopera Ale/Franci                  1/2g',
    '11/08/2026                                Ale/Franci/Davide       1/2g',
    '17/07/2026                                Ale                     1g',
    '21/07/2026                                Ale/Besa                1g',
    'Ale 3g         Franci  1g       Davide 1/2g      Besa 1g',
    'SPESE MATERIALE',
    'Camion macerie        300,00€',
  ],
  Settembre: [
    ...INTESTAZIONE,
    '31/08/2026          Ale        Leo                                1g',
    '02/09/2016          Ale        Davide                             1g',
    '29/09/2026        Ale           Francy  1/2g                      1g',
    'Ale 3g          Franci  1/2g       Davide 1g      Leo 1g',
    'SPESE MATERIALE',
    'Betomiera + cariola   200,00€',
    'Pranzo aziendale       80,00€',
  ],
  Ottobre: [
    ...INTESTAZIONE,
    '01/10/2026          Ale      Davide  Mamma   Papa’               1g',
    '13/10/2016          Ale                                           1g',
    '21/10/2026         Ale     Davide                                 1/2g',
    'Ale 2 ½ g          Davide 1 g      Mamma  Papa’ 2g',
    'SPESE MATERIALE',
    'Legname               400,00€',
  ],
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Crea un .docx minimale (un paragrafo per riga; il testo è spezzato in più "run" come fa Word). */
export async function creaDocx(righe) {
  const paragrafi = righe.map((r) => {
    const pezzi = r.match(/.{1,7}/gs) || [];
    return `<w:p>${pezzi.map((p) => `<w:r><w:t xml:space="preserve">${esc(p)}</w:t></w:r>`).join('')}</w:p>`;
  }).join('');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragrafi}</w:body></w:document>`);
  return zip.generateAsync({ type: 'uint8array' });
}
