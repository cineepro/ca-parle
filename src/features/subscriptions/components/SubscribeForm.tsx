// src/features/subscriptions/components/SubscribeForm.tsx — Vanessa
// Formulaire de souscription : informations du client → montant du 1er versement → paiement FedaPay.
import { useState } from 'react';
import { formatFcfa, getOffer, saveSubscription, type OfferKey, OFFERS, CAMPAIGN, isLaunchPeriod, minStartDay, formatDay } from '../config';
import { subscriptionService, type ClientForm } from '../subscriptionService';

const EMPTY: ClientForm = {
    businessName: '', contactName: '', email: '', phone: '', npi: '', ifu: '', city: '', address: '',
    activity: '', products: '', message: '', website: '', socials: '',
};

type PayMode = 'half' | 'full' | 'custom';

interface Props {
    offer: OfferKey | null;
    onOfferChange: (key: OfferKey) => void;
    affiliateCode?: string;
}

const input = 'w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-brand';
const label = 'mb-1 block text-xs font-semibold text-gray-700';

export function SubscribeForm({ offer, onOfferChange, affiliateCode }: Props) {
    const [form, setForm] = useState<ClientForm>(EMPTY);
    const [mode, setMode] = useState<PayMode>('half');
    const [custom, setCustom] = useState('');
    const [accept, setAccept] = useState(false);
    const [startDate, setStartDate] = useState('');
    const launch = isLaunchPeriod();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const selected = offer ? getOffer(offer) : undefined;
    const price = selected?.price ?? 0;
    const min = Math.ceil(price / 2);
    const amount = mode === 'full' ? price : mode === 'half' ? min : Number(custom) || 0;

    const set = (k: keyof ClientForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setForm((f) => ({ ...f, [k]: e.target.value }));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selected || saving) return;
        if (!accept) { setError('Coche la case pour accepter la charte.'); return; }
        if (amount < min || amount > price) { setError(`Le premier versement doit être entre ${formatFcfa(min)} et ${formatFcfa(price)}.`); return; }
        setSaving(true);
        setError(null);
        try {
            const r = await subscriptionService.startPayment({
                offer: selected.key, amount, affiliateCode, acceptCharter: true, client: form,
                ...(!launch && startDate ? { startDate } : {}),
            });
            saveSubscription({ id: r.subscriptionId, token: r.accessToken, businessName: form.businessName });
            window.location.href = r.paymentUrl; // page de paiement FedaPay
        } catch (err: any) {
            setError(err.message || 'Impossible de lancer le paiement.');
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit} className="space-y-5 rounded-2xl border border-gray-100 bg-white p-4 sm:p-5">
            <div>
                <h2 className="text-lg font-bold text-gray-800">Je souscris</h2>
                <p className="text-xs text-gray-400">Les champs marqués * sont obligatoires. Aucun compte Vanessa n’est nécessaire.</p>
            </div>

            <fieldset className="space-y-2">
                <legend className={label}>Offre *</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {OFFERS.map((o) => (
                        <button
                            key={o.key}
                            type="button"
                            onClick={() => onOfferChange(o.key)}
                            className={`rounded-xl border px-3 py-2 text-left ${offer === o.key ? 'border-brand bg-brand-tint' : 'border-gray-200 bg-white'}`}
                        >
                            <span className="block text-sm font-bold text-gray-800">{o.code} · {o.name}</span>
                            <span className="block text-xs text-gray-500">{formatFcfa(o.price)}</span>
                        </button>
                    ))}
                </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
                <div>
                    <label className={label} htmlFor="f-business">Nom de l’entreprise ou de la marque *</label>
                    <input id="f-business" className={input} value={form.businessName} onChange={set('businessName')} required maxLength={120} />
                </div>
                <div>
                    <label className={label} htmlFor="f-contact">Nom du représentant *</label>
                    <input id="f-contact" className={input} value={form.contactName} onChange={set('contactName')} required maxLength={100} autoComplete="name" />
                </div>
                <div>
                    <label className={label} htmlFor="f-email">E-mail *</label>
                    <input id="f-email" type="email" className={input} value={form.email} onChange={set('email')} required autoComplete="email" />
                </div>
                <div>
                    <label className={label} htmlFor="f-phone">Téléphone (WhatsApp) *</label>
                    <input id="f-phone" type="tel" className={input} value={form.phone} onChange={set('phone')} required autoComplete="tel" />
                </div>
                <div>
                    <label className={label} htmlFor="f-npi">NPI (numéro personnel d’identification) *</label>
                    <input id="f-npi" inputMode="numeric" className={input} value={form.npi} onChange={set('npi')} required maxLength={20} />
                </div>
                <div>
                    <label className={label} htmlFor="f-ifu">IFU (facultatif)</label>
                    <input id="f-ifu" inputMode="numeric" className={input} value={form.ifu} onChange={set('ifu')} maxLength={20} />
                </div>
                <div>
                    <label className={label} htmlFor="f-city">Ville *</label>
                    <input id="f-city" className={input} value={form.city} onChange={set('city')} required maxLength={100} />
                </div>
                <div>
                    <label className={label} htmlFor="f-address">Adresse ou quartier (utile pour l’offre R)</label>
                    <input id="f-address" className={input} value={form.address} onChange={set('address')} maxLength={200} />
                </div>
                <div className="sm:col-span-2">
                    <label className={label} htmlFor="f-activity">Domaine d’activité</label>
                    <input id="f-activity" className={input} value={form.activity} onChange={set('activity')} maxLength={100} placeholder="Restauration, mode, jus naturels, services…" />
                </div>
            </div>

            <div className="space-y-3">
                <div>
                    <label className={label} htmlFor="f-products">Vos produits ou services à promouvoir *</label>
                    <textarea
                        id="f-products" rows={4} className={input} value={form.products} onChange={set('products')} required maxLength={2000}
                        placeholder="Que vendez-vous ? Prix, avantages, ce qui vous distingue, horaires, où vous trouver…"
                    />
                    <p className="mt-1 text-xs text-gray-400">Plus Vanessa en sait, mieux elle parle de vous.</p>
                </div>
                <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-sm font-semibold text-gray-800">Début de votre campagne</p>
                    {launch ? (
                        <p className="mt-1 text-xs text-gray-600">
                            Toutes les campagnes de lancement de Vanessa 2 démarrent <strong>le {CAMPAIGN.startDateLabel}</strong>, quelle que soit votre date de souscription.
                        </p>
                    ) : (
                        <>
                            <label className="mt-1 block text-xs text-gray-600" htmlFor="f-start">Date de début souhaitée (facultatif)</label>
                            <input id="f-start" type="date" className={input} value={startDate} min={minStartDay()} onChange={(e) => setStartDate(e.target.value)} />
                            <p className="mt-1 text-xs text-gray-400">Au plus tôt le {formatDay(minStartDay())}. Sans choix, votre campagne démarre dès que possible.</p>
                        </>
                    )}
                </div>
                <div>
                    <label className={label} htmlFor="f-message">Message ou promotion à mettre en avant</label>
                    <textarea id="f-message" rows={2} className={input} value={form.message} onChange={set('message')} maxLength={1000} placeholder="Ex. : -10 % pour tout le mois de janvier" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                        <label className={label} htmlFor="f-web">Site web</label>
                        <input id="f-web" className={input} value={form.website} onChange={set('website')} maxLength={200} />
                    </div>
                    <div>
                        <label className={label} htmlFor="f-soc">Pages réseaux sociaux</label>
                        <input id="f-soc" className={input} value={form.socials} onChange={set('socials')} maxLength={300} />
                    </div>
                </div>
            </div>

            <fieldset className="space-y-2">
                <legend className={label}>Premier paiement *</legend>
                {!selected ? (
                    <p className="text-sm text-gray-400">Choisis d’abord une offre.</p>
                ) : (
                    <>
                        <div className="grid gap-2 sm:grid-cols-3">
                            {([
                                ['half', 'La moitié', formatFcfa(min), 'Le solde plus tard'],
                                ['full', 'La totalité', formatFcfa(price), 'Rien d’autre à payer'],
                                ['custom', 'Autre montant', `de ${formatFcfa(min)} à ${formatFcfa(price)}`, 'Le solde plus tard'],
                            ] as [PayMode, string, string, string][]).map(([m, t, a, s]) => (
                                <label key={m} className={`cursor-pointer rounded-xl border px-3 py-2 ${mode === m ? 'border-brand bg-brand-tint' : 'border-gray-200'}`}>
                                    <input type="radio" name="paymode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
                                    <span className="block text-sm font-bold text-gray-800">{t}</span>
                                    <span className="block text-xs text-gray-600">{a}</span>
                                    <span className="block text-[11px] text-gray-400">{s}</span>
                                </label>
                            ))}
                        </div>
                        {mode === 'custom' && (
                            <input
                                type="number" inputMode="numeric" min={min} max={price} step={500} value={custom}
                                onChange={(e) => setCustom(e.target.value)} className={input} placeholder={`Entre ${min} et ${price}`}
                            />
                        )}
                        <p className="text-xs text-gray-400">
                            Le premier versement ne peut pas être inférieur à la moitié du prix. Vous pourrez régler le solde depuis votre page de suivi.
                        </p>
                    </>
                )}
            </fieldset>

            <label className="flex items-start gap-2.5 text-sm text-gray-700">
                <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-1" />
                <span>J’ai lu la charte ci-dessus et j’en accepte les conditions. Je recevrai la version complétée à signer après mon paiement.</span>
            </label>

            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}

            <button
                type="submit"
                disabled={saving || !selected || !accept}
                className="w-full rounded-xl bg-brand px-4 py-3 text-sm font-bold text-ink hover:bg-brand-hover disabled:opacity-50"
            >
                {saving ? 'Ouverture du paiement…' : selected ? `Payer ${formatFcfa(amount)} avec FedaPay` : 'Choisis une offre'}
            </button>
            <p className="text-center text-[11px] text-gray-400">Paiement sécurisé par FedaPay (mobile money, carte). Vos données de paiement ne passent jamais par nos serveurs.</p>
        </form>
    );
}