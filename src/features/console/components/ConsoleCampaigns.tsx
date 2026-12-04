// src/features/console/components/ConsoleCampaigns.tsx — Vanessa
// Console : campagnes publicitaires (une souscription payée devient une campagne qui s'allume et s'éteint toute seule).
// Réservé aux modérateurs (la Function manage-campaigns refuse tout autre compte, même si l'écran était contourné).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDate } from '@/features/subscriptions/config';
import { subscriptionService, type AdminRow } from '@/features/subscriptions/subscriptionService';
import { campaignService, type Campaign, type CampaignStatus, type CampaignTotals } from '@/features/campaigns/campaignService';

// Début de la campagne de lancement de Vanessa 2 (modifiable à chaque création).
const DEFAULT_START = '2026-12-28';
const AD_OFFERS = ['M', 'MH', 'N'];
const LINE_MAX = 300;

const STATUS: Record<CampaignStatus, { label: string; cls: string }> = {
    active: { label: 'En diffusion', cls: 'bg-green-50 text-green-700' },
    planifiee: { label: 'Planifiée', cls: 'bg-blue-50 text-blue-700' },
    brouillon: { label: 'Brouillon', cls: 'bg-gray-100 text-gray-500' },
    pause: { label: 'En pause', cls: 'bg-amber-50 text-amber-700' },
    expiree: { label: 'Terminée', cls: 'bg-gray-100 text-gray-500' },
    annulee: { label: 'Annulée', cls: 'bg-red-50 text-red-600' },
};
const OFFER_LABEL: Record<string, string> = { M: 'Standard mensuel', MH: 'Standard hebdomadaire', N: 'Premium', R: 'Référence locale' };

const Stat = ({ label, value }: { label: string; value: string | number }) => (
    <div className="rounded-2xl border border-gray-100 bg-white p-3.5">
        <p className="text-xl font-bold text-ink">{value}</p>
        <p className="mt-0.5 text-xs text-gray-500">{label}</p>
    </div>
);
const Badge = ({ status }: { status: CampaignStatus }) => (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[status].cls}`}>{STATUS[status].label}</span>
);
// Jour béninois (UTC+1) d'un instant ISO, au format AAAA-MM-JJ pour <input type="date">.
const beninDay = (iso: string) => (iso ? new Date(Date.parse(iso) + 3600000).toISOString().slice(0, 10) : '');
const btnPrimary = 'rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-ink disabled:opacity-50';
const btnGhost = 'rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50';
const field = 'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand';


// ───────── Publication sponsorisée dans l'espace ragots ─────────
function PostPanel({ campaign, onChanged }: { campaign: Campaign; onChanged: (c: Campaign) => void }) {
    const [title, setTitle] = useState(campaign.postTitle);
    const [content, setContent] = useState(campaign.postContent);
    const [hint, setHint] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [info, setInfo] = useState<string | null>(null);
    // Quand un brouillon est généré ou qu'une publication part, on réaffiche ce que le serveur a enregistré.
    useEffect(() => { setTitle(campaign.postTitle); setContent(campaign.postContent); }, [campaign.postTitle, campaign.postContent]);

    const dirty = title !== campaign.postTitle || content !== campaign.postContent;
    const left = campaign.postsAllowed - campaign.postsPublished;
    const canWrite = AD_OFFERS.includes(campaign.offer);

    const run = async (fn: () => Promise<{ campaign: Campaign }>, okMsg: string) => {
        setBusy(true); setError(null); setInfo(null);
        try { onChanged((await fn()).campaign); setInfo(okMsg); } catch (e: any) { setError(e.message || 'Action impossible.'); }
        setBusy(false);
    };

    if (!canWrite) return null;
    return (
        <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <p className="text-sm font-bold text-gray-800">Publication dans les ragots</p>
                    <p className="text-xs text-gray-400">Vanessa rédige un brouillon drôle à partir de la fiche du client. Tu relis, tu corriges, tu publies : rien ne part sans toi.</p>
                </div>
                <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-gray-600">{campaign.postsPublished} / {campaign.postsAllowed} publiées</span>
            </div>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            {info && <p className="rounded-xl bg-green-50 p-3 text-xs text-green-700">{info}</p>}

            <div className="flex flex-wrap gap-2">
                <input value={hint} onChange={(e) => setHint(e.target.value)} maxLength={300} placeholder="Consigne facultative (ex. : insiste sur la livraison)" className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand" aria-label="Consigne pour le brouillon" />
                <button disabled={busy} onClick={() => run(() => campaignService.generatePost(campaign.id, hint), 'Brouillon généré : relis-le avant de publier.')} className={btnGhost}>{busy ? '…' : (content ? 'Régénérer' : 'Générer un brouillon')}</button>
            </div>

            <div className="space-y-1">
                <label htmlFor="ptitle" className="text-xs font-semibold text-gray-600">Titre</label>
                <input id="ptitle" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={field} />
                <label htmlFor="pcontent" className="text-xs font-semibold text-gray-600">Texte</label>
                <textarea id="pcontent" value={content} onChange={(e) => setContent(e.target.value)} rows={5} maxLength={900} className={field} />
                <p className="text-xs text-gray-400">La mention « Publication sponsorisée · {campaign.clientName || 'client'} » et le badge « Sponsorisé » sont ajoutés automatiquement.</p>
            </div>

            <div className="flex flex-wrap gap-2">
                <button disabled={busy || !dirty} onClick={() => run(() => campaignService.update(campaign.id, { postTitle: title, postContent: content }), 'Brouillon enregistré.')} className={btnGhost}>Enregistrer le brouillon</button>
                <button
                    disabled={busy || dirty || !title.trim() || !content.trim() || left <= 0 || campaign.status !== 'active'}
                    onClick={() => { if (window.confirm('Publier maintenant dans le fil des ragots ? Tous les utilisateurs pourront la voir.')) run(() => campaignService.publishPost(campaign.id), 'Publiée dans le fil des ragots.'); }}
                    className={btnPrimary}
                >Publier maintenant</button>
            </div>
            {campaign.status !== 'active' && <p className="text-xs text-amber-600">Publication possible seulement quand la campagne est en diffusion.</p>}
            {campaign.status === 'active' && left <= 0 && <p className="text-xs text-amber-600">Quota atteint pour cette offre.</p>}
            {dirty && <p className="text-xs text-amber-600">Enregistre le brouillon avant de publier.</p>}
        </div>
    );
}

// ───────── Fiche d'une campagne ─────────
function Detail({ campaign, onBack, onChanged }: { campaign: Campaign; onBack: () => void; onChanged: (c: Campaign) => void }) {
    const [adLine, setAdLine] = useState(campaign.adLine);
    const [keywords, setKeywords] = useState(campaign.keywords);
    const [factSheet, setFactSheet] = useState(campaign.factSheet);
    const [startDate, setStartDate] = useState(beninDay(campaign.startsAt));
    const [note, setNote] = useState(campaign.adminNote);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [info, setInfo] = useState<string | null>(null);

    const dirty = adLine !== campaign.adLine || keywords !== campaign.keywords || factSheet !== campaign.factSheet
        || startDate !== beninDay(campaign.startsAt) || note !== campaign.adminNote;

    const run = async (fn: () => Promise<{ campaign: Campaign; backToDraft?: boolean }>, okMsg?: string) => {
        setBusy(true); setError(null); setInfo(null);
        try {
            const r = await fn();
            onChanged(r.campaign);
            setInfo(r.backToDraft ? 'Enregistré. Le texte a changé : la campagne est repassée en brouillon, à approuver à nouveau.' : okMsg || null);
        } catch (e: any) { setError(e.message || 'Action impossible.'); }
        setBusy(false);
    };
    const save = () => run(() => campaignService.update(campaign.id, { adLine, keywords, factSheet, adminNote: note, ...(startDate ? { startDate } : {}) }), 'Enregistré.');
    const live = campaign.status === 'active' || campaign.status === 'planifiee' || campaign.status === 'pause';

    return (
        <div className="space-y-4">
            <button onClick={onBack} className="text-xs font-semibold text-ochre">← Retour à la liste</button>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            {info && <p className="rounded-xl bg-green-50 p-3 text-xs text-green-700">{info}</p>}

            <div className="space-y-1.5 rounded-2xl border border-gray-100 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <p className="font-bold text-gray-800">{campaign.clientName || 'Sans nom'}</p>
                        <p className="text-xs text-gray-400">Offre {campaign.offer} · {OFFER_LABEL[campaign.offer] || ''}</p>
                    </div>
                    <Badge status={campaign.status} />
                </div>
                <p className="text-sm text-gray-700">
                    {campaign.startsAt ? <>Du <strong>{formatDate(campaign.startsAt)}</strong> au <strong>{formatDate(campaign.endsAt)}</strong>
                        {campaign.status === 'active' && campaign.daysLeft !== null && ` · ${Math.max(campaign.daysLeft, 0)} jour(s) restant(s)`}</> : 'Dates non posées.'}
                </p>
                <p className="text-xs text-gray-400">
                    {campaign.impressions} affichage(s) (approximatif){campaign.lastShownAt ? ` · dernier : ${formatDate(campaign.lastShownAt)}` : ''}
                </p>
            </div>

            <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
                <div className="space-y-1">
                    <label className="text-sm font-bold text-gray-800" htmlFor="adline">Ligne de pub</label>
                    <p className="text-xs text-gray-400">Affichée après « PUB : » sous les réponses de Vanessa. Courte, vraie, sans promesse que le client ne tient pas.</p>
                    <textarea id="adline" value={adLine} onChange={(e) => setAdLine(e.target.value)} rows={3} maxLength={LINE_MAX} className={field} />
                    <p className="text-right text-[11px] text-gray-400">{adLine.length} / {LINE_MAX}</p>
                    {adLine.trim() && (
                        <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-700"><span className="text-gray-400">Aperçu : </span>PUB : {adLine.replace(/^\s*PUB\s*:\s*/i, '').replace(/\s+/g, ' ').trim()}</p>
                    )}
                </div>
                <div className="space-y-1">
                    <label className="text-sm font-bold text-gray-800" htmlFor="kw">Mots-clés</label>
                    <p className="text-xs text-gray-400">Séparés par des virgules. Si la personne en parle, cette pub passe en priorité. Ex. : manger, restaurant, poulet</p>
                    <input id="kw" value={keywords} onChange={(e) => setKeywords(e.target.value)} maxLength={300} className={field} />
                </div>
                <div className="space-y-1">
                    <label className="text-sm font-bold text-gray-800" htmlFor="start">Début de la campagne</label>
                    <p className="text-xs text-gray-400">La durée de l’offre (30 jours, ou 7 pour l’hebdomadaire) compte à partir de ce jour, pas du paiement.</p>
                    <input id="start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} />
                </div>
                <div className="space-y-1">
                    <label className="text-sm font-bold text-gray-800" htmlFor="facts">Fiche du client</label>
                    <p className="text-xs text-gray-400">Faits vérifiés (produits, prix, adresse…). Pas encore utilisée dans le chat : elle servira à la discussion autour du produit.</p>
                    <textarea id="facts" value={factSheet} onChange={(e) => setFactSheet(e.target.value)} rows={5} maxLength={3000} className={field} />
                </div>
                <div className="space-y-1">
                    <label className="text-sm font-bold text-gray-800" htmlFor="note">Note interne</label>
                    <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className={field} />
                </div>
                <button disabled={busy || !dirty} onClick={save} className={btnPrimary}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
                {dirty && <p className="text-xs text-amber-600">Modifications non enregistrées : enregistre avant d’approuver.</p>}
            </div>

            <div className="space-y-2.5 rounded-2xl border border-gray-100 bg-white p-4">
                <p className="text-sm font-bold text-gray-800">Diffusion</p>
                {!campaign.approved ? (
                    <>
                        <p className="text-xs text-gray-500">Rien ne s’affiche tant que la campagne n’est pas approuvée. Il faut : souscription entièrement payée, ligne de pub écrite, date de début posée.</p>
                        <button disabled={busy || dirty} onClick={() => run(() => campaignService.approve(campaign.id), 'Campagne approuvée : elle s’affichera à sa date de début.')} className={btnPrimary}>Approuver la campagne</button>
                    </>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {campaign.status === 'pause'
                            ? <button disabled={busy} onClick={() => run(() => campaignService.resume(campaign.id), 'Reprise.')} className={btnPrimary}>Reprendre</button>
                            : live && <button disabled={busy} onClick={() => run(() => campaignService.pause(campaign.id), 'Mise en pause : plus aucune pub tant que tu ne reprends pas.')} className={btnGhost}>Mettre en pause</button>}
                        <button disabled={busy} onClick={() => run(() => campaignService.unapprove(campaign.id))} className={btnGhost}>Retirer (retour brouillon)</button>
                    </div>
                )}
                {campaign.approved && campaign.status !== 'annulee' && (
                    <div className="flex items-center gap-2 border-t border-gray-100 pt-2.5">
                        <span className="text-xs text-gray-500">Renouvellement :</span>
                        {[7, 30].map((d) => (
                            <button key={d} disabled={busy} onClick={() => { if (window.confirm(`Prolonger de ${d} jours ? À faire seulement si le client a payé le renouvellement.`)) run(() => campaignService.extend(campaign.id, d), `Prolongée de ${d} jours.`); }} className={btnGhost}>+ {d} jours</button>
                        ))}
                    </div>
                )}
            </div>

            {campaign.approved && <PostPanel campaign={campaign} onChanged={onChanged} />}

            {campaign.status !== 'annulee' && (
                <div className="rounded-2xl border border-red-100 bg-white p-4">
                    <button disabled={busy} onClick={() => { if (window.confirm('Annuler cette campagne ? Elle cesse de s’afficher immédiatement. La souscription et les paiements ne sont pas touchés.')) run(() => campaignService.cancel(campaign.id)); }} className="rounded-xl border border-red-200 px-3.5 py-2 text-sm font-semibold text-red-600 disabled:opacity-50">Annuler la campagne</button>
                </div>
            )}
        </div>
    );
}

// ───────── Souscriptions sans campagne ─────────
function Pending({ campaigns, onCreated }: { campaigns: Campaign[]; onCreated: (c: Campaign) => void }) {
    const [subs, setSubs] = useState<AdminRow[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [start, setStart] = useState(DEFAULT_START);

    useEffect(() => {
        subscriptionService.adminList().then((r) => setSubs(r.subscriptions)).catch((e) => setError(e.message || 'Chargement impossible.'));
    }, []);

    const todo = useMemo(() => {
        const used = new Set(campaigns.map((c) => c.subscriptionId));
        return (subs || []).filter((s) => AD_OFFERS.includes(s.offer) && (s.status === 'complete' || s.status === 'en_attente') && !used.has(s.id));
    }, [subs, campaigns]);

    const create = async (s: AdminRow) => {
        setBusy(s.id); setError(null);
        try { onCreated((await campaignService.createFromSubscription(s.id, start)).campaign); }
        catch (e: any) { setError(e.message || 'Création impossible.'); }
        setBusy(null);
    };

    if (error && !subs) return <p className="text-sm text-red-500">{error}</p>;
    if (!subs) return <p className="text-sm text-gray-400">Chargement…</p>;
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-white p-3.5">
                <label htmlFor="newstart" className="text-sm text-gray-700">Début de la campagne :</label>
                <input id="newstart" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="rounded-xl border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            {todo.length === 0 ? (
                <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-400">Toutes les souscriptions M, M’ et N ont déjà leur campagne.</div>
            ) : todo.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-3.5">
                    <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-gray-800">{s.businessName}</p>
                        <p className="text-xs text-gray-500">{s.offerLabel} · {s.status === 'complete' ? 'soldée' : 'paiement en cours'} · {formatDate(s.createdAt)}</p>
                    </div>
                    <button disabled={busy === s.id || !start} onClick={() => create(s)} className={btnPrimary}>{busy === s.id ? '…' : 'Créer la campagne'}</button>
                </div>
            ))}
        </div>
    );
}

// ───────── Section principale ─────────
export const ConsoleCampaigns = () => {
    const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
    const [totals, setTotals] = useState<CampaignTotals | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<'list' | 'todo'>('list');
    const [openId, setOpenId] = useState<string | null>(null);
    const [status, setStatus] = useState('');
    const [q, setQ] = useState('');

    const load = useCallback(() => {
        campaignService.list().then((r) => { setCampaigns(r.campaigns); setTotals(r.totals); setError(null); })
            .catch((e) => setError(e.message || 'Chargement impossible.'));
    }, []);
    useEffect(load, [load]);

    const filtered = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return (campaigns || []).filter((c) => (!status || c.status === status) && (!needle || c.clientName.toLowerCase().includes(needle)));
    }, [campaigns, status, q]);

    if (error && !campaigns) return <p className="text-sm text-red-500">{error}</p>;
    if (!campaigns || !totals) return <p className="text-sm text-gray-400">Chargement…</p>;

    const open = openId ? campaigns.find((c) => c.id === openId) : null;
    if (open) return <Detail key={open.id} campaign={open} onBack={() => setOpenId(null)} onChanged={(c) => setCampaigns((list) => (list || []).map((x) => (x.id === c.id ? c : x)))} />;

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
                <Stat label="En diffusion" value={totals.active} />
                <Stat label="Planifiées" value={totals.planned} />
                <Stat label="Brouillons à valider" value={totals.drafts} />
                <Stat label="Finissent sous 5 jours" value={totals.endingSoon} />
                <Stat label="Affichages (approx.)" value={totals.impressions} />
            </div>

            <div className="flex gap-1">
                {([['list', `Campagnes (${campaigns.length})`], ['todo', 'Souscriptions à transformer']] as const).map(([id, label]) => (
                    <button key={id} onClick={() => setTab(id)} className={`rounded-xl px-3.5 py-2 text-sm font-semibold ${tab === id ? 'bg-brand text-ink' : 'text-gray-600 hover:bg-gray-100'}`}>{label}</button>
                ))}
            </div>

            {tab === 'todo' ? (
                <Pending campaigns={campaigns} onCreated={(c) => { setCampaigns((l) => [c, ...(l || [])]); setOpenId(c.id); setTab('list'); load(); }} />
            ) : (
                <>
                    <div className="flex flex-wrap gap-2">
                        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un client…" className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-brand" />
                        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                            <option value="">Tous statuts</option>
                            {(Object.keys(STATUS) as CampaignStatus[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
                        </select>
                    </div>
                    {filtered.length === 0 ? (
                        <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-400">
                            {campaigns.length === 0 ? 'Aucune campagne. Va dans « Souscriptions à transformer » pour en créer une.' : 'Aucune campagne ne correspond.'}
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {filtered.map((c) => (
                                <button key={c.id} onClick={() => setOpenId(c.id)} className="w-full space-y-1.5 rounded-2xl border border-gray-100 bg-white p-3.5 text-left hover:border-brand">
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="truncate text-sm font-bold text-gray-800">{c.clientName || 'Sans nom'}</p>
                                        <Badge status={c.status} />
                                    </div>
                                    <p className="text-xs text-gray-500">
                                        Offre {c.offer} · {c.startsAt ? `${formatDate(c.startsAt)} → ${formatDate(c.endsAt)}` : 'dates non posées'}
                                        {c.status === 'active' && c.daysLeft !== null && c.daysLeft <= 5 ? ` · fin dans ${Math.max(c.daysLeft, 0)} j` : ''}
                                    </p>
                                    <p className="truncate text-xs text-gray-400">{c.adLine ? `PUB : ${c.adLine}` : 'Ligne de pub à écrire'}</p>
                                </button>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};
