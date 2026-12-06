// Pagamenti di giornate tra soci: ognuno decide quante giornate pagare a chi.
// Qui si sommano i pagamenti registrati per socio e per coppia "chi paga → chi riceve".

const arrotonda = (n) => Math.round(n * 100) / 100;
export const importoPagamento = (p) => arrotonda((Number(p.giornate) || 0) * (Number(p.valore_giornata) || 0));

/**
 * @param {{persone, giornate, pagamenti}} dati
 * @param {{da?: string, a?: string}} periodo  date ISO incluse (facoltative)
 */
export function calcolaSoci(dati, periodo = {}) {
  const nelPeriodo = (d) => (!periodo.da || d >= periodo.da) && (!periodo.a || d <= periodo.a);
  const persone = dati.persone || [];
  const byId = new Map(persone.map((p) => [p.id, p]));
  const soci = new Map();
  const voce = (id) => {
    if (!soci.has(id)) {
      soci.set(id, {
        id, nome: byId.get(id)?.nome || '?', socio: !!byId.get(id)?.socio,
        lavorate: 0, pagateGiornate: 0, pagateEuro: 0, ricevuteGiornate: 0, ricevuteEuro: 0, saldo: 0,
      });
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
    const gg = Number(p.giornate) || 0;
    const da = voce(p.da_persona_id);
    const a = voce(p.a_persona_id);
    da.pagateGiornate += gg; da.pagateEuro += imp;
    a.ricevuteGiornate += gg; a.ricevuteEuro += imp;
    const k = `${p.da_persona_id}>${p.a_persona_id}`;
    const c = coppie.get(k) || { da: da.nome, a: a.nome, giornate: 0, euro: 0, pagamenti: 0 };
    c.giornate += gg; c.euro += imp; c.pagamenti += 1;
    coppie.set(k, c);
  }

  const elenco = [...soci.values()].map((s) => ({
    ...s, pagateEuro: arrotonda(s.pagateEuro), ricevuteEuro: arrotonda(s.ricevuteEuro),
    saldo: arrotonda(s.ricevuteEuro - s.pagateEuro),
  })).sort((x, y) => y.lavorate - x.lavorate || x.nome.localeCompare(y.nome));

  // --- Dare e avere -----------------------------------------------------------
  // Il lavoro dei soci si divide in parti uguali: chi ha fatto più giornate
  // della sua parte è in credito, chi ne ha fatte meno è in debito.
  // I pagamenti già registrati riducono crediti e debiti.
  const valore = Number(periodo.valoreGiornata ?? dati.impostazioni?.valore_giornata_soci) || 0;
  const veriSoci = elenco.filter((s) => s.socio);
  const totGiornate = veriSoci.reduce((t, s) => t + s.lavorate, 0);
  const quota = veriSoci.length ? totGiornate / veriSoci.length : 0;
  const conti = veriSoci.map((s) => {
    const differenza = s.lavorate - quota;
    const spettanza = arrotonda(differenza * valore);
    // credito residuo: quanto gli spetta, meno quanto ha già ricevuto, più quanto ha già pagato
    const residuo = arrotonda(spettanza - s.ricevuteEuro + s.pagateEuro);
    return { id: s.id, nome: s.nome, lavorate: s.lavorate, quota, differenza, spettanza, ricevuteEuro: s.ricevuteEuro, pagateEuro: s.pagateEuro, residuo };
  });

  // chi paga chi per chiudere i conti: i debiti più grandi saldano i crediti più grandi
  const creditori = conti.filter((c) => c.residuo > 0.004).map((c) => ({ nome: c.nome, id: c.id, resto: c.residuo })).sort((a, b) => b.resto - a.resto);
  const debitori = conti.filter((c) => c.residuo < -0.004).map((c) => ({ nome: c.nome, id: c.id, resto: -c.residuo })).sort((a, b) => b.resto - a.resto);
  const saldare = [];
  for (const d of debitori) {
    for (const c of creditori) {
      if (d.resto < 0.005) break;
      if (c.resto < 0.005) continue;
      const imp = arrotonda(Math.min(d.resto, c.resto));
      saldare.push({ da: d.nome, da_id: d.id, a: c.nome, a_id: c.id, euro: imp, giornate: valore ? imp / valore : 0 });
      d.resto = arrotonda(d.resto - imp);
      c.resto = arrotonda(c.resto - imp);
    }
  }

  return {
    soci: elenco,
    coppie: [...coppie.values()].map((c) => ({ ...c, euro: arrotonda(c.euro) })).sort((x, y) => y.euro - x.euro),
    pagamenti: [...pagamenti].sort((x, y) => (y.data || '').localeCompare(x.data || '') || (y.created_at || '').localeCompare(x.created_at || '')),
    totaleEuro: arrotonda(pagamenti.reduce((s, p) => s + importoPagamento(p), 0)),
    conguaglio: { valore, totGiornate, quota, conti, saldare },
  };
}
