// src/features/subscriptions/components/CharterReader.tsx — Vanessa
// Charte en version standard (champs du client laissés en pointillés), à lire avant de souscrire.
import { useMemo } from 'react';
import { buildCharter, CHARTER_VERSION } from '../charter';

export function CharterReader({ defaultOpen = false }: { defaultOpen?: boolean }) {
    const sections = useMemo(() => buildCharter(null), []);
    return (
        <details open={defaultOpen} className="group rounded-2xl border border-gray-100 bg-white">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5">
                <span>
                    <span className="block text-sm font-bold text-gray-800">Lire la charte (version standard)</span>
                    <span className="block text-xs text-gray-400">Droits et devoirs de chacun · version {CHARTER_VERSION}</span>
                </span>
                <span aria-hidden className="text-gray-400 transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <div className="max-h-[28rem] space-y-4 overflow-y-auto border-t border-gray-100 px-4 py-4 text-sm leading-relaxed text-gray-700">
                <p className="rounded-xl bg-brand-tint px-3 py-2 text-xs text-gray-700">
                    Les pointillés seront remplis automatiquement avec vos informations et vos paiements. Vous téléchargerez ensuite la charte,
                    la signerez et nous la renverrez par e-mail.
                </p>
                {sections.map((s) => (
                    <section key={s.title} className="space-y-1.5">
                        <h3 className="font-bold text-gray-800">{s.title}</h3>
                        {s.paragraphs.map((p, i) => (
                            <p key={i} className={p.startsWith('•') ? 'pl-3' : ''}>{p}</p>
                        ))}
                    </section>
                ))}
            </div>
        </details>
    );
}