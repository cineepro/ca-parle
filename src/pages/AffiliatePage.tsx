// src/pages/AffiliatePage.tsx — Vanessa
// Suivi du commercial : son lien, ses clients, l'état de leurs paiements et ses commissions.
import { Link } from 'react-router-dom';
import { LinkActions, useAffiliateReport } from '@/features/subscriptions/components/AffiliateLinkCard';
import { OFFERS, commissionRate, formatDate, formatFcfa } from '@/features/subscriptions/config';
import type { AffiliateRow, CommissionStatus, SubscriptionStatus } from '@/features/subscriptions/subscriptionService';

const STATUS: Record<SubscriptionStatus, { label: string; cls: string }> = {
    complete: { label: 'Soldée', cls: 'bg-green-50 text-green-700' },
    en_attente: { label: 'En attente', cls: 'bg-amber-50 text-amber-700' },
    brouillon: { label: 'Non confirmée', cls: 'bg-gray-100 text-gray-500' },
    annulee: { label: 'Annulée', cls: 'bg-red-50 text-red-600' },
};
const COMMISSION: Record<CommissionStatus, string> = {
    aucune: '—', en_attente: 'Après solde', acquise: 'Acquise (à recevoir)', payee: 'Payée',
};

function Row({ r }: { r: AffiliateRow }) {
    const pct = r.price > 0 ? Math.min(100, Math.round((r.paidAmount / r.price) * 100)) : 0;
    const st = STATUS[r.status];
    return (
        <li className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-gray-800">{r.businessName}</p>
                    <p className="text-xs text-gray-400">{r.city} · {r.offerLabel}{r.isRenewal ? ' · renouvellement' : ''} · {formatDate(r.createdAt)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
            </div>
            <div>
                <div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-brand" style={{ width: `${pct}%` }} /></div>
                <p className="mt-1 text-xs text-gray-500">{formatFcfa(r.paidAmount)} payés sur {formatFcfa(r.price)} ({pct} %)</p>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-xs">
                <span className="text-gray-500">Ta commission : <strong className="text-gray-800">{formatFcfa(r.commissionAmount)}</strong> ({r.commissionRate} %)</span>
                <span className="font-semibold text-ochre">{COMMISSION[r.commissionStatus]}</span>
            </div>
        </li>
    );
}

export default function AffiliatePage() {
    const { report, error } = useAffiliateReport();

    return (
        <div className="min-h-screen bg-gray-50 px-4 py-8">
            <div className="mx-auto max-w-2xl space-y-5">
                <div className="flex items-center gap-3">
                    <Link to="/profil" className="text-gray-400 hover:text-gray-600">←</Link>
                    <div>
                        <h1 className="text-xl font-bold text-gray-800">Mon suivi commercial</h1>
                        <p className="text-xs text-gray-400">Les entreprises qui ont souscrit via ton lien, et tes commissions.</p>
                    </div>
                </div>

                {error && <p className="text-sm text-red-500">{error}</p>}
                {!report && !error && <p className="text-sm text-gray-400">Chargement…</p>}

                {report && (
                    <>
                        <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
                            <h2 className="text-sm font-bold text-gray-800">Ton lien personnel</h2>
                            <LinkActions code={report.code} />
                            <p className="text-xs text-gray-400">
                                Quand quelqu’un ouvre ce lien, ton nom d’utilisateur et ton e-mail s’affichent comme représentant d’ASILLIA. C’est ce qui permet de savoir d’où vient le client.
                            </p>
                        </section>

                        <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {[
                                ['Clients', String(report.totals.clients)],
                                ['Soldés', String(report.totals.complete)],
                                ['En attente de solde', String(report.totals.pending)],
                                ['Commissions après solde', formatFcfa(report.totals.commissionPending)],
                                ['Commissions acquises', formatFcfa(report.totals.commissionAcquired)],
                                ['Commissions payées', formatFcfa(report.totals.commissionPaid)],
                            ].map(([t, v]) => (
                                <div key={t} className="rounded-2xl border border-gray-100 bg-white px-3 py-3">
                                    <p className="text-base font-bold text-gray-800">{v}</p>
                                    <p className="text-[11px] text-gray-400">{t}</p>
                                </div>
                            ))}
                        </section>

                        <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
                            <h2 className="text-sm font-bold text-gray-800">Tes pourcentages</h2>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="text-gray-400">
                                        <tr><th className="py-1 pr-2 font-semibold">Offre</th><th className="py-1 pr-2 font-semibold">1re vente</th><th className="py-1 font-semibold">Renouvellement</th></tr>
                                    </thead>
                                    <tbody className="text-gray-700">
                                        {OFFERS.map((o) => (
                                            <tr key={o.key} className="border-t border-gray-100">
                                                <td className="py-1.5 pr-2 font-semibold">{o.code} · {o.name}</td>
                                                <td className="py-1.5 pr-2">{commissionRate(o, false)} % · {formatFcfa(o.commission.first)}</td>
                                                <td className="py-1.5">{commissionRate(o, true)} % · {formatFcfa(o.commission.renewal)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <p className="text-xs text-gray-400">
                                Une commission devient « acquise » quand le client a tout soldé. Le paiement des commissions est fait par l’équipe ASILLIA.
                            </p>
                        </section>

                        <section className="space-y-3">
                            <h2 className="text-sm font-bold text-gray-800">Tes clients</h2>
                            {report.subscriptions.length === 0 ? (
                                <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-400">
                                    Aucun client pour l’instant. Partage ton lien à des entrepreneurs de ton entourage : restaurants, boutiques, marques…
                                </p>
                            ) : (
                                <ul className="space-y-3">{report.subscriptions.map((r) => <Row key={r.id} r={r} />)}</ul>
                            )}
                            {report.truncated && <p className="text-xs text-gray-400">Seuls les 200 clients les plus récents sont affichés.</p>}
                        </section>
                    </>
                )}
            </div>
        </div>
    );
}