// src/pages/SubscriptionStatusPage.tsx — Vanessa
// Page de suivi du client (route /souscription/:id?t=<jeton>) : statut, paiements, solde à régler, charte à télécharger.
// Elle est protégée par le jeton secret du lien, pas par un compte.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ASILLIA, MIN_INSTALLMENT, formatDate, formatDay, formatFcfa, savedSubscriptions, saveSubscription } from '@/features/subscriptions/config';
import { subscriptionService, type SubscriptionView } from '@/features/subscriptions/subscriptionService';
import { downloadCharter } from '@/features/subscriptions/charterPdf';

const PAY_LABEL: Record<string, { text: string; cls: string }> = {
    approved: { text: 'Confirmé', cls: 'text-green-700' },
    pending: { text: 'En cours', cls: 'text-amber-700' },
    declined: { text: 'Refusé', cls: 'text-red-500' },
    canceled: { text: 'Annulé', cls: 'text-gray-400' },
    refunded: { text: 'Remboursé', cls: 'text-gray-400' },
    anomalie: { text: 'À vérifier', cls: 'text-red-500' },
};

export default function SubscriptionStatusPage() {
    const { id = '' } = useParams();
    const [params] = useSearchParams();
    const token = params.get('t') || savedSubscriptions().find((s) => s.id === id)?.token || '';
    const justBack = params.get('retour') === '1';

    const [sub, setSub] = useState<SubscriptionView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [amount, setAmount] = useState('');
    const [paying, setPaying] = useState(false);
    const [payError, setPayError] = useState<string | null>(null);
    const tries = useRef(0);

    const load = useCallback(async () => {
        try {
            const r = await subscriptionService.get(id, token);
            setSub(r.subscription);
            setError(null);
            saveSubscription({ id, token, businessName: r.subscription.client.businessName });
            return r.subscription;
        } catch (e: any) {
            setError(e.message || 'Impossible de charger cette souscription.');
            return null;
        }
    }, [id, token]);

    useEffect(() => { load(); }, [load]);

    // Au retour de FedaPay, la confirmation peut arriver quelques secondes après : on revérifie un peu.
    useEffect(() => {
        if (!sub) return;
        const waiting = sub.payments.some((p) => p.status === 'pending');
        if (!waiting || !justBack || tries.current >= 8) return;
        const t = setTimeout(() => { tries.current += 1; load(); }, 4000);
        return () => clearTimeout(t);
    }, [sub, justBack, load]);

    if (error) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
                <div className="max-w-sm space-y-3 text-center">
                    <p className="text-sm text-red-500">{error}</p>
                    <p className="text-xs text-gray-400">Utilise le lien reçu par e-mail ou celui affiché après ton paiement.</p>
                    <Link to="/souscrire" className="text-sm font-semibold text-ochre hover:underline">Aller à l’espace de souscription</Link>
                </div>
            </div>
        );
    }
    if (!sub) return <div className="flex min-h-screen items-center justify-center bg-gray-50 text-sm text-gray-400">Chargement…</div>;

    const pct = Math.min(100, Math.round((sub.paidAmount / sub.price) * 100));
    const first = sub.paidAmount === 0;
    const minPay = first ? sub.minFirstPayment : Math.min(MIN_INSTALLMENT, sub.remaining);
    const hasPending = sub.payments.some((p) => p.status === 'pending');
    const canDownload = sub.status === 'en_attente' || sub.status === 'complete';

    const badge =
        sub.status === 'complete' ? { text: 'Complète', cls: 'bg-green-50 text-green-700' }
        : sub.status === 'en_attente' ? { text: `En attente · reste ${formatFcfa(sub.remaining)}`, cls: 'bg-amber-50 text-amber-700' }
        : sub.status === 'annulee' ? { text: 'Annulée', cls: 'bg-red-50 text-red-600' }
        : { text: 'Paiement non confirmé', cls: 'bg-gray-100 text-gray-500' };

    const pay = async (value: number) => {
        setPaying(true);
        setPayError(null);
        try {
            const r = await subscriptionService.payBalance(id, token, value);
            window.location.href = r.paymentUrl;
        } catch (e: any) {
            setPayError(e.message || 'Impossible d’ouvrir le paiement.');
            setPaying(false);
        }
    };

    return (
        <div className="min-h-screen bg-gray-50 px-4 py-8">
            <div className="mx-auto max-w-2xl space-y-5">
                <header className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-ochre">ASILLIA · Ma souscription</p>
                    <h1 className="text-xl font-bold text-gray-800">{sub.client.businessName}</h1>
                    <p className="text-sm text-gray-500">{sub.offerLabel}</p>
                    {sub.startDate && <p className="text-sm text-gray-700">Début de la campagne : <strong>{formatDay(sub.startDate)}</strong></p>}
                </header>

                {justBack && hasPending && (
                    <p className="rounded-xl bg-brand-tint px-3 py-2 text-sm text-gray-700">Nous vérifions votre paiement auprès de FedaPay, un instant…</p>
                )}

                {/* Statut */}
                <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`rounded-full px-3 py-1 text-xs font-bold ${badge.cls}`}>{badge.text}</span>
                        <span className="text-xs text-gray-400">Souscrit le {formatDate(sub.createdAt)}</span>
                    </div>
                    <div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
                        <p className="mt-1.5 text-sm text-gray-700"><strong>{formatFcfa(sub.paidAmount)}</strong> payés sur {formatFcfa(sub.price)} ({pct} %)</p>
                    </div>
                    {sub.status === 'complete' && <p className="text-sm text-green-700">Tout est réglé. Il ne reste qu’à signer la charte (voir plus bas).</p>}
                </section>

                {/* Régler */}
                {sub.status !== 'complete' && sub.status !== 'annulee' && (
                    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
                        <h2 className="text-sm font-bold text-gray-800">{first ? 'Finaliser mon premier paiement' : 'Régler le solde'}</h2>
                        <p className="text-xs text-gray-400">
                            {first ? `Le premier versement doit être d’au moins ${formatFcfa(sub.minFirstPayment)} (la moitié du prix). ` : ''}
                            Date limite pour participer à la campagne de lancement : dimanche 20 décembre 2026.
                        </p>
                        <div className="flex flex-col gap-2 sm:flex-row">
                            <button
                                onClick={() => pay(sub.remaining)} disabled={paying}
                                className="flex-1 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-ink hover:bg-brand-hover disabled:opacity-50"
                            >
                                {paying ? 'Ouverture…' : `Payer ${first ? 'la totalité' : 'tout le solde'} (${formatFcfa(sub.remaining)})`}
                            </button>
                        </div>
                        <form
                            onSubmit={(e) => { e.preventDefault(); const v = Number(amount); if (v) pay(v); }}
                            className="flex gap-2"
                        >
                            <input
                                type="number" inputMode="numeric" min={minPay} max={sub.remaining} step={500} value={amount}
                                onChange={(e) => setAmount(e.target.value)} placeholder={`Autre montant (min. ${minPay})`}
                                className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand"
                            />
                            <button type="submit" disabled={paying || !amount} className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 disabled:opacity-50">
                                Payer
                            </button>
                        </form>
                        {payError && <p role="alert" className="text-sm text-red-500">{payError}</p>}
                    </section>
                )}

                {/* Charte */}
                <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
                    <h2 className="text-sm font-bold text-gray-800">Ma charte à signer</h2>
                    {!canDownload ? (
                        <p className="text-sm text-gray-500">La charte sera disponible dès que votre premier versement (au moins la moitié du prix) sera confirmé.</p>
                    ) : (
                        <>
                            <ol className="space-y-1.5 text-sm text-gray-700">
                                <li><strong>1.</strong> Téléchargez la charte : elle est déjà remplie avec vos informations et vos paiements.</li>
                                <li><strong>2.</strong> Signez-la (à la main puis scan/photo, ou signature électronique).</li>
                                <li><strong>3.</strong> Renvoyez-la à <a className="font-semibold text-ochre" href={`mailto:${ASILLIA.contactEmail}`}>{ASILLIA.contactEmail}</a>.</li>
                                <li><strong>4.</strong> Votre représentant ASILLIA{sub.representative ? ` (${sub.representative.name})` : ''} la signe à son tour et vous la renvoie.</li>
                            </ol>
                            <button onClick={() => downloadCharter(sub)} className="w-full rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
                                Télécharger ma charte (PDF)
                            </button>
                            {sub.status === 'en_attente' && (
                                <p className="text-xs text-gray-400">Après chaque nouveau paiement, retéléchargez la charte : elle est mise à jour avec le solde.</p>
                            )}
                        </>
                    )}
                </section>

                {/* Représentant */}
                {sub.representative && (
                    <section className="rounded-2xl border border-gray-100 bg-white p-4 text-sm">
                        <h2 className="text-sm font-bold text-gray-800">Mon représentant ASILLIA</h2>
                        <p className="mt-1 text-gray-700">{sub.representative.name}</p>
                        <p className="text-xs text-gray-400">{sub.representative.email}</p>
                    </section>
                )}

                {/* Historique */}
                <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
                    <h2 className="text-sm font-bold text-gray-800">Mes paiements</h2>
                    {sub.payments.length === 0 ? (
                        <p className="text-sm text-gray-400">Aucun paiement pour l’instant.</p>
                    ) : (
                        <ul className="divide-y divide-gray-100 text-sm">
                            {sub.payments.map((p) => (
                                <li key={p.id} className="flex items-center justify-between py-2">
                                    <span className="text-gray-700">{formatFcfa(p.amount)} <span className="text-xs text-gray-400">· {formatDate(p.approvedAt || p.createdAt)}</span></span>
                                    <span className={`text-xs font-semibold ${PAY_LABEL[p.status]?.cls || ''}`}>{PAY_LABEL[p.status]?.text || p.status}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <button onClick={load} className="text-xs font-semibold text-ochre hover:underline">Actualiser</button>
                </section>

                <p className="pb-6 text-center text-xs text-gray-400">
                    Gardez ce lien : il est personnel et vous permet de revenir à tout moment. · <Link to="/souscrire" className="underline">Espace de souscription</Link>
                </p>
            </div>
        </div>
    );
}