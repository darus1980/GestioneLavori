// Configurazione del progetto Supabase "Archinti Gestione Spese".
// La chiave "publishable" è pensata per stare nel browser: i dati sono protetti
// dalle regole di sicurezza (RLS) del database, che consentono l'accesso solo
// alle email presenti nella tabella cantiere_membri.
// Si possono sovrascrivere con le variabili VITE_SUPABASE_URL / VITE_SUPABASE_KEY.
export const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL || 'https://rhkwpwnkhoqemanoxpqk.supabase.co';
export const SUPABASE_KEY = import.meta.env?.VITE_SUPABASE_KEY || 'sb_publishable_KaxezHOzfZ5XVf_Ye260yQ_3pv1_HRc';

export const NOME_CANTIERE = 'Via Archinti 36 · Lodi';
