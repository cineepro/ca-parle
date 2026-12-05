// src/features/adReminders/AdReminderCard.tsx — Vanessa
// Profil : la personne peut arrêter (ou ré-autoriser) les rappels sur les publicités. Les rappels ne partent
// de toute façon que pour les offres qu'elle a elle-même acceptées (« oui » à Vanessa).
import { useEffect, useState } from 'react';
import { adReminderService } from './adReminderService';

export const AdReminderCard = () => {
    const [optOut, setOptOut] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        adReminderService.getOptOut().then(setOptOut).catch(() => setOptOut(null));
    }, []);

    if (optOut === null) return null; // réglage indisponible : on n'affiche rien plutôt qu'un bouton qui ne marche pas

    const toggle = async () => {
        setBusy(true); setError(null);
        try { setOptOut(await adReminderService.setOptOut(!optOut)); }
        catch { setError('Réglage impossible pour le moment. Réessaie dans un instant.'); }
        setBusy(false);
    };

    return (
        <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-sm font-bold text-gray-800">Rappels sur les publicités</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                        {optOut
                            ? 'Tu ne recevras plus de rappels sur les publicités. Vanessa te demandera de nouveau ton accord avant tout nouveau rappel.'
                            : 'Vanessa ne te rappelle une offre que si tu le lui as demandé (« oui »). Tu peux tout arrêter ici, ou en lui écrivant « stop ».'}
                    </p>
                </div>
                <button
                    type="button" role="switch" aria-checked={!optOut} aria-label="Rappels sur les publicités" disabled={busy} onClick={toggle}
                    className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${optOut ? 'bg-gray-300' : 'bg-brand'}`}
                >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${optOut ? 'left-0.5' : 'left-[22px]'}`} />
                </button>
            </div>
            {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
        </div>
    );
};
