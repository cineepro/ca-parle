// src/features/console/components/ConsoleSubscriptions.tsx — Vanessa
// Console : souscriptions publicitaires ASILLIA, commerciaux et commissions.
// Réservé aux modérateurs (la Function refuse tout autre compte, même si l'écran était contourné).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { OFFERS, formatDate, formatFcfa } from '@/features/subscriptions/config';
import {
    subscriptionService, type AdminAffiliate, type AdminDetail, type AdminRow, type AdminTotals,
} from '@/features/subscriptions/subscriptionService';

const STATUS: Record<string, { label: string; cls: string }> = {
    complete: { label: 'Complète', cls: 'bg-green-50 text-green-700' },
    en_attente: { label: 'En attente', cls: 'bg-amber-50 text-amber-700' },
    brouillon: { label: 'Non confirmée', cls: 'bg-gray-100 text-gray-500' },
    annulee: { label: 'Annulée', cls: 'bg-red-50 text-red-600' },
};
const COMMISSION: Record<string, string> = { aucune: '—', en_attente: 'Après solde', acquise: 'À payer', payee: 'Payée' };
const CHARTER: Record<string, string> = { a_signer: 'À signer', client_signee: 'Signée par le client', complete: 'Signée des deux côtés' };

const Stat = ({ label, value }: { label: string; value: string | number }) => (
    <div className="rounded-2xl border border-gray-100 bg-white p-3.5">
        <p className="text-xl font-bold text-ink">{value}</p>
        <p className="mt-0.5 text-xs text-gray-500">{label}</p>
    </div>
);
const Badge = ({ status }: { status: string }) => {
    const s = STATUS[status] || { label: status, cls: 'bg-gray-100 text-gray-500' };
    return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>;
};

function exportCsv(rows: AdminRow[]) {
    const head = ['Date', 'Entreprise', 'Contact', 'E-mail', 'Téléphone', 'Ville', 'Offre', 'Prix', 'Payé', 'Statut', 'Commercial', 'Commission', 'État commission', 'Charte'];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = rows.map((r) => [
        formatDate(r.createdAt), r.businessName, r.contactName, r.email, r.phone, r.city, r.offerLabel, r.price, r.paidAmount,
        STATUS[r.status]?.label || r.status, r.affiliateName, r.commissionAmount, COMMISSION[r.commissionStatus], CHARTER[r.charterStatus] || r.charterStatus,
    ].map(esc).join(';'));
    const blob = new Blob(['\uFEFF' + [head.map(esc).join(';'), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `souscriptions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ───────── Fiche d'une souscription ─────────
function Detail({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
    const [sub, setSub] = useState<AdminDetail | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const [copied, setCopied] = useState(false);

    const load = useCallback(async () => {
        try {
            const r = await subscriptionService.adminGet(id);
            setSub(r.subscription);
            setNote(r.subscription.adminNote);
            setError(null);
        } catch (e: any) { setError(e.message || 'Chargement impossible.'); }
    }, [id]);
    useEffect(() => { load(); }, [load]);

    const run = async (fn: () => Promise<unknown>) => {
        setBusy(true); setError(null);
        try { await fn(); await load(); onChanged(); } catch (e: any) { setError(e.message || 'Action impossible.'); }
        setBusy(false);
    };

    if (!sub) return (
        <div className="space-y-3">
            <button onClick={onBack} className="text-xs font-semibold text-ochre">← Retour</button>
            {error ? <p className="text-sm text-red-500">{error}</p> : <p className="text-sm text-gray-400">Chargement…</p>}
        </div>
    );
    const c = sub.client;
    const Line = ({ k, v }: { k: string; v?: string }) => (v ? <p className="text-sm"><span className="text-gray-400">{k} : </span><span className="text-gray-800">{v}</span></p> : null);

    return (
        <div className="space-y-4">
            <button onClick={onBack} className="text-xs font-semibold text-ochre">← Retour à la liste</button>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}

            <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <p className="font-bold text-gray-800">{c.businessName}</p>
                        <p className="text-xs text-gray-400">{sub.offerLabel} · souscrit le {formatDate(sub.createdAt)}</p>
                    </div>
                    <Badge status={sub.status} />
                </div>
                <p className="text-sm text-gray-700"><strong>{formatFcfa(sub.paidAmount)}</strong> payés sur {formatFcfa(sub.price)}{sub.remaining > 0 && ` · reste ${formatFcfa(sub.remaining)}`}</p>
                <button
                    onClick={async () => { try { await navigator.clipboard.writeText(sub.accessLink); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt('Lien de suivi du client :', sub.accessLink); } }}
                    className="text-xs font-semibold text-ochre"
                >
                    {copied ? 'Lien copié ✓' : 'Copier le lien de suivi du client (s’il l’a perdu)'}
                </button>
            </div>

            <div className="space-y-1 rounded-2xl border border-gray-100 bg-white p-4">
                <p className="mb-1 text-sm font-bold text-gray-800">Client</p>
                <Line k="Représentant" v={c.contactName} /><Line k="E-mail" v={c.email} /><Line k="Téléphone" v={c.phone} />
                <Line k="NPI" v={c.npi} /><Line k="IFU" v={c.ifu || 'non communiqué'} /><Line k="Ville" v={c.city} /><Line k="Adresse" v={c.address} />
                <Line k="Activité" v={c.activity} /><Line k="Site" v={c.website} /><Line k="Réseaux" v={c.socials} />
                <p className="pt-2 text-sm text-gray-400">Produits à promouvoir</p>
                <p className="whitespace-pre-wrap text-sm text-gray-800">{c.products}</p>
                {c.message && (<><p className="pt-2 text-sm text-gray-400">Message à mettre en avant</p><p className="whitespace-pre-wrap text-sm text-gray-800">{c.message}</p></>)}
            </div>

            <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
                <p className="text-sm font-bold text-gray-800">Paiements</p>
                {sub.payments.length === 0 ? <p className="text-sm text-gray-400">Aucun paiement.</p> : (
                    <ul className="divide-y divide-gray-100 text-sm">
                        {sub.payments.map((p) => (
                            <li key={p.id} className="flex justify-between py-1.5">
                                <span>{formatFcfa(p.amount)} <span className="text-xs text-gray-400">· {formatDate(p.approvedAt || p.createdAt)}{p.method ? ` · ${p.method}` : ''}</span></span>
                                <span className="text-xs font-semibold text-gray-600">{p.status}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
                <p className="text-sm font-bold text-gray-800">Charte</p>
                <select
                    value={sub.charterStatus} disabled={busy}
                    onChange={(e) => run(() => subscriptionService.adminUpdate(sub.id, { charterStatus: e.target.value }))}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
                >
                    {Object.entries(CHARTER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
            </div>

            <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
                <p className="text-sm font-bold text-gray-800">Commercial et commission</p>
                {sub.representative ? (
                    <>
                        <p className="text-sm text-gray-700">{sub.representative.name} <span className="text-xs text-gray-400">{sub.representative.email}</span></p>
                        <p className="text-sm text-gray-700">
                            {formatFcfa(sub.commissionAmount)} ({sub.commissionRate} %){sub.isRenewal ? ' · renouvellement' : ' · première vente'} —
                            <strong> {COMMISSION[sub.commissionStatus]}</strong>
                        </p>
                        {sub.status === 'complete' && sub.commissionAmount > 0 && (
                            <div className="flex gap-2">
                                {sub.commissionStatus === 'acquise' ? (
                                    <button disabled={busy} onClick={() => run(() => subscriptionService.adminUpdate(sub.id, { commissionStatus: 'payee' }))} className="rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-ink disabled:opacity-50">Marquer comme payée</button>
                                ) : sub.commissionStatus === 'payee' ? (
                                    <button disabled={busy} onClick={() => run(() => subscriptionService.adminUpdate(sub.id, { commissionStatus: 'acquise' }))} className="rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50">Annuler le paiement</button>
                                ) : null}
                            </div>
                        )}
                    </>
                ) : <p className="text-sm text-gray-400">Souscription sans commercial (lien direct).</p>}
            </div>

            <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
                <p className="text-sm font-bold text-gray-800">Note interne</p>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand" />
                <button disabled={busy || note === sub.adminNote} onClick={() => run(() => subscriptionService.adminUpdate(sub.id, { adminNote: note }))} className="rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-ink disabled:opacity-50">Enregistrer la note</button>
            </div>

            <div className="rounded-2xl border border-red-100 bg-white p-4">
                {sub.status === 'annulee' ? (
                    <button disabled={busy} onClick={() => run(() => subscriptionService.adminSetCancelled(sub.id, false))} className="rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50">Réactiver cette souscription</button>
                ) : (
                    <button
                        disabled={busy}
                        onClick={() => { if (window.confirm('Annuler cette souscription ? Les paiements déjà reçus ne sont pas remboursés automatiquement (à faire depuis FedaPay).')) run(() => subscriptionService.adminSetCancelled(sub.id, true)); }}
                        className="rounded-xl border border-red-200 px-3.5 py-2 text-sm font-semibold text-red-600 disabled:opacity-50"
                    >
                        Annuler cette souscription
                    </button>
                )}
            </div>
        </div>
    );
}

// ───────── Commerciaux ─────────
function Affiliates({ onChanged }: { onChanged: () => void }) {
    const [list, setList] = useState<AdminAffiliate[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const load = useCallback(() => {
        subscriptionService.adminAffiliates().then((r) => setList(r.affiliates)).catch((e) => setError(e.message || 'Chargement impossible.'));
    }, []);
    useEffect(load, [load]);

    const pay = async (a: AdminAffiliate) => {
        if (!window.confirm(`Marquer ${formatFcfa(a.commissionDue)} comme payés à ${a.name || a.email} ?\nFais d'abord le virement : cette action enregistre seulement qu'il a été fait.`)) return;
        setBusy(a.affiliateId); setError(null);
        try { await subscriptionService.adminPayCommissions(a.affiliateId); load(); onChanged(); }
        catch (e: any) { setError(e.message || 'Action impossible.'); }
        setBusy(null);
    };

    if (error && !list) return <p className="text-sm text-red-500">{error}</p>;
    if (!list) return <p className="text-sm text-gray-400">Chargement…</p>;
    if (list.length === 0) return <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-400">Aucun client apporté par un commercial pour l’instant.</div>;
    return (
        <div className="space-y-2">
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            {list.map((a) => (
                <div key={a.affiliateId} className="space-y-2 rounded-2xl border border-gray-100 bg-white p-3.5">
                    <div>
                        <p className="text-sm font-bold text-gray-800">{a.name || 'Sans nom'}</p>
                        <p className="text-xs text-gray-400">{a.email}</p>
                    </div>
                    <p className="text-xs text-gray-500">{a.clients} client{a.clients > 1 ? 's' : ''} · {a.complete} soldé{a.complete > 1 ? 's' : ''} · {a.pending} en attente</p>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="rounded-xl bg-gray-50 p-2"><p className="font-bold text-gray-800">{formatFcfa(a.commissionPending)}</p><p className="text-gray-400">après solde</p></div>
                        <div className="rounded-xl bg-brand-tint p-2"><p className="font-bold text-gray-800">{formatFcfa(a.commissionDue)}</p><p className="text-gray-500">à payer</p></div>
                        <div className="rounded-xl bg-gray-50 p-2"><p className="font-bold text-gray-800">{formatFcfa(a.commissionPaid)}</p><p className="text-gray-400">payées</p></div>
                    </div>
                    {a.commissionDue > 0 && (
                        <button disabled={busy === a.affiliateId} onClick={() => pay(a)} className="w-full rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-ink disabled:opacity-50">
                            {busy === a.affiliateId ? 'Enregistrement…' : `Marquer ${formatFcfa(a.commissionDue)} comme payés`}
                        </button>
                    )}
                </div>
            ))}
        </div>
    );
}

// ───────── Section principale ─────────
export const ConsoleSubscriptions = () => {
    const [rows, setRows] = useState<AdminRow[] | null>(null);
    const [totals, setTotals] = useState<AdminTotals | null>(null);
    const [truncated, setTruncated] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<'list' | 'affiliates'>('list');
    const [openId, setOpenId] = useState<string | null>(null);
    const [status, setStatus] = useState('');
    const [offer, setOffer] = useState('');
    const [q, setQ] = useState('');

    const load = useCallback(() => {
        subscriptionService.adminList()
            .then((r) => { setRows(r.subscriptions); setTotals(r.totals); setTruncated(r.truncated); setError(null); })
            .catch((e) => setError(e.message || 'Chargement impossible.'));
    }, []);
    useEffect(load, [load]);

    const filtered = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return (rows || []).filter((r) =>
            (!status || r.status === status) && (!offer || r.offer === offer) &&
            (!needle || [r.businessName, r.contactName, r.email, r.phone, r.affiliateName].some((x) => x.toLowerCase().includes(needle))));
    }, [rows, status, offer, q]);

    if (openId) return <Detail id={openId} onBack={() => setOpenId(null)} onChanged={load} />;
    if (error && !rows) return <p className="text-sm text-red-500">{error}</p>;
    if (!rows || !totals) return <p className="text-sm text-gray-400">Chargement…</p>;

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <Stat label="Souscriptions actives" value={totals.count} />
                <Stat label="Soldées / en attente" value={`${totals.complete} / ${totals.pending}`} />
                <Stat label="Encaissé" value={formatFcfa(totals.collected)} />
                <Stat label="Reste à encaisser" value={formatFcfa(totals.outstanding)} />
                <Stat label="Commissions à payer" value={formatFcfa(totals.commissionsDue)} />
                <Stat label="Commissions après solde" value={formatFcfa(totals.commissionsPending)} />
                <Stat label="Commissions payées" value={formatFcfa(totals.commissionsPaid)} />
            </div>
            {truncated && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-700">Seules les 500 souscriptions les plus récentes sont chargées.</p>}

            <div className="flex gap-1">
                {([['list', `Souscriptions (${rows.length})`], ['affiliates', 'Commerciaux']] as const).map(([id, label]) => (
                    <button key={id} onClick={() => setTab(id)} className={`rounded-xl px-3.5 py-2 text-sm font-semibold ${tab === id ? 'bg-brand text-ink' : 'text-gray-600 hover:bg-gray-100'}`}>{label}</button>
                ))}
            </div>

            {tab === 'affiliates' ? <Affiliates onChanged={load} /> : (
                <>
                    <div className="flex flex-wrap gap-2">
                        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (entreprise, contact, e-mail, commercial…)" className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-brand" />
                        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                            <option value="">Tous statuts</option>
                            <option value="en_attente">En attente</option><option value="complete">Complètes</option><option value="annulee">Annulées</option>
                        </select>
                        <select value={offer} onChange={(e) => setOffer(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                            <option value="">Toutes offres</option>
                            {OFFERS.map((o) => <option key={o.key} value={o.key}>{o.code} · {o.name}</option>)}
                        </select>
                        <button onClick={() => exportCsv(filtered)} disabled={filtered.length === 0} className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50">Exporter CSV</button>
                    </div>
                    {filtered.length === 0 ? (
                        <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-400">Aucune souscription ne correspond.</div>
                    ) : (
                        <div className="space-y-2">
                            {filtered.map((r) => (
                                <button key={r.id} onClick={() => setOpenId(r.id)} className="w-full space-y-1.5 rounded-2xl border border-gray-100 bg-white p-3.5 text-left hover:border-brand">
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="truncate text-sm font-bold text-gray-800">{r.businessName}</p>
                                        <Badge status={r.status} />
                                    </div>
                                    <p className="text-xs text-gray-500">{r.offerLabel} · {formatFcfa(r.paidAmount)} / {formatFcfa(r.price)} · {formatDate(r.createdAt)}</p>
                                    <p className="text-xs text-gray-400">
                                        {r.affiliateName ? `Via ${r.affiliateName}` : 'Lien direct'} · charte : {CHARTER[r.charterStatus] || r.charterStatus}
                                        {r.commissionAmount > 0 ? ` · commission ${COMMISSION[r.commissionStatus].toLowerCase()}` : ''}
                                    </p>
                                </button>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};