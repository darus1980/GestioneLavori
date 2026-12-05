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

  return {
    soci: elenco,
    coppie: [...coppie.values()].map((c) => ({ ...c, euro: arrotonda(c.euro) })).sort((x, y) => y.euro - x.euro),
    pagamenti: [...pagamenti].sort((x, y) => (y.data || '').localeCompare(x.data || '') || (y.created_at || '').localeCompare(x.created_at || '')),
    totaleEuro: arrotonda(pagamenti.reduce((s, p) => s + importoPagamento(p), 0)),
  };
}
