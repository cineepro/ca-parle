// src/features/subscriptions/components/AffiliateLinkCard.tsx — Vanessa
// Lien commercial personnel de l'utilisateur (affiché dans le profil) + résumé de ses résultats.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatFcfa, subscribeLink } from '../config';
import { subscriptionService, type AffiliateReport } from '../subscriptionService';

export function useAffiliateReport() {
    const [report, setReport] = useState<AffiliateReport | null>(null);
    const [error, setError] = useState<string | null>(null);
    const load = useCallback(async () => {
        try { setReport(await subscriptionService.affiliateReport()); setError(null); }
        catch (e: any) { setError(e.message || 'Impossible de charger ton lien.'); }
    }, []);
    useEffect(() => { load(); }, [load]);
    return { report, error, reload: load };
}

export function LinkActions({ code }: { code: string }) {
    const [copied, setCopied] = useState(false);
    const link = subscribeLink(code);
    const text = `Fais connaître ton entreprise à toute la communauté Vanessa (campagne de lancement de Vanessa 2) : ${link}`;

    const copy = async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
        catch { window.prompt('Copie ton lien :', link); }
    };
    const share = async () => {
        if (navigator.share) { try { await navigator.share({ title: 'Vanessa — publicité', text, url: link }); return; } catch { /* annulé */ } }
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    };

    return (
        <>
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
                <code className="min-w-0 flex-1 truncate text-xs text-gray-700">{link}</code>
            </div>
            <div className="flex gap-2">
                <button onClick={copy} className="flex-1 rounded-xl bg-brand px-3 py-2 text-sm font-semibold text-ink hover:bg-brand-hover">
                    {copied ? 'Copié ✓' : 'Copier le lien'}
                </button>
                <button onClick={share} className="flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                    Partager
                </button>
            </div>
        </>
    );
}

export function AffiliateLinkCard() {
    const { report, error } = useAffiliateReport();
    return (
        <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
            <div>
                <h2 className="text-sm font-bold text-gray-800">Mon lien commercial</h2>
                <p className="text-xs text-gray-400">
                    Partage-le à des entreprises : quand elles souscrivent via ton lien, ton nom apparaît comme représentant et tu touches une commission.
                </p>
            </div>
            {error && <p className="text-sm text-red-500">{error}</p>}
            {!report && !error && <p className="text-sm text-gray-400">Chargement…</p>}
            {report && (
                <>
                    <LinkActions code={report.code} />
                    <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-gray-50 px-2 py-2"><p className="text-base font-bold text-gray-800">{report.totals.clients}</p><p className="text-[11px] text-gray-400">clients</p></div>
                        <div className="rounded-xl bg-gray-50 px-2 py-2"><p className="text-base font-bold text-gray-800">{report.totals.complete}</p><p className="text-[11px] text-gray-400">soldés</p></div>
                        <div className="rounded-xl bg-gray-50 px-2 py-2"><p className="text-base font-bold text-gray-800">{formatFcfa(report.totals.commissionAcquired + report.totals.commissionPaid)}</p><p className="text-[11px] text-gray-400">commissions</p></div>
                    </div>
                    <Link to="/mon-lien-commercial" className="block text-center text-sm font-semibold text-ochre hover:underline">Voir mon suivi détaillé →</Link>
                </>
            )}
        </section>
    );
}