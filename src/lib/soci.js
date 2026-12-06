// Soci: dare e avere sul lavoro fatto e pagamenti in euro tra soci.
//
// Regola: una giornata di lavoro di un socio vale V € (es. 150) per la società,
// cioè V/n per ciascuno degli n soci (50 € con 3 soci). Chi lavora la giornata
// ci mette già la sua quota, quindi deve ricevere V/n da ciascuno degli altri.

const arrotonda = (n) => Math.round(n * 100) / 100;
export const importoPagamento = (p) => arrotonda(Number(p.importo) || 0);

/**
 * @param {{persone, giornate, pagamenti, impostazioni}} dati
 * @param {{da?: string, a?: string, valoreGiornata?: number}} periodo  date ISO incluse (facoltative)
 */
export function calcolaSoci(dati, periodo = {}) {
  const nelPeriodo = (d) => (!periodo.da || d >= periodo.da) && (!periodo.a || d <= periodo.a);
  const persone = dati.persone || [];
  const byId = new Map(persone.map((p) => [p.id, p]));
  const soci = new Map();
  const voce = (id) => {
    if (!soci.has(id)) {
      soci.set(id, { id, nome: byId.get(id)?.nome || '?', socio: !!byId.get(id)?.socio, lavorate: 0, pagateEuro: 0, ricevuteEuro: 0, saldo: 0 });
    }
    return soci.get(id);
  };
  for (const p of persone) if (p.socio) voce(p.id);

  for (const g of dati.giornate || []) {
    if (g.persona_id && soci.has(g.persona_id) && nelPeriodo(g.data)) voce(g.persona_id).lavorate += Number(g.quantita) || 0;
  }

  const coppie = new Map();
  const pagamenti = (dati.pagamenti || []).filter((p) => nelPeriodo(p.data));
  for (const p of pagamenti) {
    const imp = importoPagamento(p);
    const da = voce(p.da_persona_id);
    const a = voce(p.a_persona_id);
    da.pagateEuro += imp;
    a.ricevuteEuro += imp;
    const k = `${p.da_persona_id}>${p.a_persona_id}`;
    const c = coppie.get(k) || { da: da.nome, a: a.nome, euro: 0, pagamenti: 0 };
    c.euro += imp; c.pagamenti += 1;
    coppie.set(k, c);
  }

  const elenco = [...soci.values()].map((s) => ({
    ...s, pagateEuro: arrotonda(s.pagateEuro), ricevuteEuro: arrotonda(s.ricevuteEuro),
    saldo: arrotonda(s.ricevuteEuro - s.pagateEuro),
  })).sort((x, y) => y.lavorate - x.lavorate || x.nome.localeCompare(y.nome));

  // --- Dare e avere -----------------------------------------------------------
  const valore = Number(periodo.valoreGiornata ?? dati.impostazioni?.valore_giornata_soci) || 0;
  const veriSoci = elenco.filter((s) => s.socio);
  const n = veriSoci.length;
  const quotaEuro = n ? valore / n : 0; // quanto vale una giornata per ciascun socio (150/3 = 50)
  const totGiornate = veriSoci.reduce((t, s) => t + s.lavorate, 0);
  const conti = veriSoci.map((s) => {
    const altre = totGiornate - s.lavorate;
    const daRicevere = arrotonda(s.lavorate * quotaEuro * (n - 1)); // le sue giornate: quota da ognuno degli altri
    const daDare = arrotonda(altre * quotaEuro); // la sua quota sulle giornate degli altri
    const spettanza = arrotonda(daRicevere - daDare);
    // ancora da ricevere (+) o da pagare (−): spettanza meno quanto ha già ricevuto, più quanto ha già pagato
    const residuo = arrotonda(spettanza - s.ricevuteEuro + s.pagateEuro);
    return { id: s.id, nome: s.nome, lavorate: s.lavorate, daRicevere, daDare, spettanza, ricevuteEuro: s.ricevuteEuro, pagateEuro: s.pagateEuro, residuo };
  });

  // conto coppia per coppia, prima di compensare (es. Davide ↔ Oliviero)
  const perCoppia = [];
  for (let i = 0; i < veriSoci.length; i++) {
    for (let j = i + 1; j < veriSoci.length; j++) {
      const x = veriSoci[i]; const y = veriSoci[j];
      const xDeveAy = arrotonda(y.lavorate * quotaEuro);
      const yDeveAx = arrotonda(x.lavorate * quotaEuro);
      const netto = arrotonda(xDeveAy - yDeveAx);
      perCoppia.push({
        a: x.nome, b: y.nome, giornateA: x.lavorate, giornateB: y.lavorate, aDeveAb: xDeveAy, bDeveAa: yDeveAx,
        paga: netto > 0 ? x.nome : netto < 0 ? y.nome : null,
        riceve: netto > 0 ? y.nome : netto < 0 ? x.nome : null,
        euro: Math.abs(netto),
      });
    }
  }

  // chi paga chi per chiudere i conti, compensando: i debiti più grandi saldano i crediti più grandi
  const creditori = conti.filter((c) => c.residuo > 0.004).map((c) => ({ nome: c.nome, id: c.id, resto: c.residuo })).sort((a, b) => b.resto - a.resto);
  const debitori = conti.filter((c) => c.residuo < -0.004).map((c) => ({ nome: c.nome, id: c.id, resto: -c.residuo })).sort((a, b) => b.resto - a.resto);
  const saldare = [];
  for (const d of debitori) {
    for (const c of creditori) {
      if (d.resto < 0.005) break;
      if (c.resto < 0.005) continue;
      const imp = arrotonda(Math.min(d.resto, c.resto));
      saldare.push({ da: d.nome, da_id: d.id, a: c.nome, a_id: c.id, euro: imp });
      d.resto = arrotonda(d.resto - imp);
      c.resto = arrotonda(c.resto - imp);
    }
  }

  return {
    soci: elenco,
    coppie: [...coppie.values()].map((c) => ({ ...c, euro: arrotonda(c.euro) })).sort((x, y) => y.euro - x.euro),
    pagamenti: [...pagamenti].sort((x, y) => (y.data || '').localeCompare(x.data || '') || (y.created_at || '').localeCompare(x.created_at || '')),
    totaleEuro: arrotonda(pagamenti.reduce((s, p) => s + importoPagamento(p), 0)),
    conguaglio: { valore, quotaEuro, numeroSoci: n, totGiornate, conti, perCoppia, saldare },
  };
}
