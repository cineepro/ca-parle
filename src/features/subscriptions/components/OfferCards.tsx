// src/features/subscriptions/components/OfferCards.tsx — Vanessa
import { OFFERS, formatFcfa, type OfferKey } from '../config';

interface Props {
    selected?: OfferKey | null;
    onSelect?: (key: OfferKey) => void;
}

export function OfferCards({ selected, onSelect }: Props) {
    return (
        <div className="grid gap-3 sm:grid-cols-2">
            {OFFERS.map((o) => {
                const active = selected === o.key;
                return (
                    <div
                        key={o.key}
                        className={`relative flex flex-col rounded-2xl border bg-white p-4 ${active ? 'border-brand ring-2 ring-brand' : 'border-gray-100'}`}
                    >
                        {o.highlight && (
                            <span className="absolute -top-2.5 right-4 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-bold text-ink">
                                Le plus complet
                            </span>
                        )}
                        <div className="flex items-start justify-between gap-2">
                            <div>
                                <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-brand-tint px-2 text-sm font-bold text-ochre">{o.code}</span>
                                <h3 className="mt-1.5 text-base font-bold text-gray-800">{o.name}</h3>
                            </div>
                            <div className="text-right">
                                <p className="text-lg font-bold text-gray-800">{formatFcfa(o.price)}</p>
                                <p className="text-xs text-gray-400">pour {o.period}</p>
                            </div>
                        </div>
                        <p className="mt-2 text-sm text-gray-600">{o.summary}</p>
                        <ul className="mt-3 flex-1 space-y-1.5 text-sm text-gray-700">
                            {o.features.map((f) => (
                                <li key={f} className="flex gap-2">
                                    <span aria-hidden className="mt-0.5 text-ochre">✓</span>
                                    <span>{f}</span>
                                </li>
                            ))}
                        </ul>
                        {onSelect && (
                            <button
                                type="button"
                                onClick={() => onSelect(o.key)}
                                className={`mt-4 w-full rounded-xl px-4 py-2.5 text-sm font-semibold ${active ? 'bg-ink text-white' : 'bg-brand text-ink hover:bg-brand-hover'}`}
                            >
                                {active ? 'Offre choisie ✓' : `Choisir l’offre ${o.code}`}
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
}