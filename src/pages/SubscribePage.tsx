// src/pages/SubscribePage.tsx — Vanessa
// Espace public de souscription publicitaire (routes /souscrire et /souscrire/:code).
// :code = lien personnel d'un commercial (utilisateur Vanessa) : il s'affiche comme représentant d'ASILLIA.
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { OfferCards } from '@/features/subscriptions/components/OfferCards';
import { CharterReader } from '@/features/subscriptions/components/CharterReader';
import { SubscribeForm } from '@/features/subscriptions/components/SubscribeForm';
import { CAMPAIGN, daysUntilDeadline, savedSubscriptions, type OfferKey } from '@/features/subscriptions/config';
import { subscriptionService } from '@/features/subscriptions/subscriptionService';

type Rep = { name: string; email: string } | null;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-800">{title}</h2>
        {children}
    </section>
);

export default function SubscribePage() {
    const { code } = useParams();
    const [rep, setRep] = useState<Rep>(null);
    const [repError, setRepError] = useState<string | null>(null);
    const [offer, setOffer] = useState<OfferKey | null>(null);
    const formRef = useRef<HTMLDivElement>(null);
    const saved = savedSubscriptions();
    const days = daysUntilDeadline();

    useEffect(() => {
        if (!code) return;
        subscriptionService.representative(code)
            .then((r) => setRep(r.representative))
            .catch((e: any) => setRepError(e.message || 'Lien commercial invalide.'));
    }, [code]);

    const choose = (key: OfferKey) => {
        setOffer(key);
        setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    };

    return (
        <div className="min-h-screen bg-gray-50 px-4 py-8">
            <div className="mx-auto max-w-3xl space-y-8">
                {/* Hero */}
                <header className="space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-ochre">ASILLIA · Vanessa</p>
                    <h1 className="text-2xl font-bold leading-tight text-gray-800 sm:text-3xl">
                        Faites parler de votre marque par Vanessa, l’assistante que les Béninois utilisent chaque jour
                    </h1>
                    <p className="text-sm leading-relaxed text-gray-600">
                        Vanessa est une assistante virtuelle à la personnalité béninoise, qui parle comme nous. Plus de 6 000 utilisateurs actifs discutent avec elle au quotidien.
                        Ici, la publicité n’est pas un bandeau agaçant : c’est une vraie discussion.
                    </p>
                </header>

                {/* Représentant */}
                {code && (
                    <div className={`rounded-2xl border p-4 text-sm ${repError ? 'border-red-200 bg-red-50 text-red-700' : 'border-brand bg-brand-tint text-gray-800'}`}>
                        {repError ? (
                            <p>{repError} Tu peux quand même souscrire ci-dessous.</p>
                        ) : rep ? (
                            <>
                                <p className="text-xs font-semibold uppercase tracking-wide text-ochre">Votre représentant ASILLIA</p>
                                <p className="mt-1 font-bold">{rep.name}</p>
                                <p className="text-xs text-gray-600">{rep.email} · c’est lui qui signera la charte avec vous.</p>
                            </>
                        ) : (
                            <p className="text-gray-500">Chargement de votre représentant…</p>
                        )}
                    </div>
                )}

                {/* Reprise */}
                {saved.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4">
                        <p className="text-sm font-bold text-gray-800">Reprendre une souscription</p>
                        {saved.map((s) => (
                            <Link key={s.id} to={`/souscription/${s.id}?t=${s.token}`} className="block rounded-xl bg-gray-50 px-3 py-2 text-sm font-semibold text-ochre hover:underline">
                                {s.businessName || 'Ma souscription'} →
                            </Link>
                        ))}
                    </div>
                )}

                {/* Campagne */}
                <div className="rounded-2xl bg-ink p-5 text-white">
                    <p className="text-xs font-bold uppercase tracking-wide text-brand">Campagne de lancement · Vanessa 2</p>
                    <p className="mt-1 text-base font-bold">Démarrage : {CAMPAIGN.startLabel}</p>
                    <p className="mt-1 text-sm text-white/80">
                        Paiement complet avant le <strong>{CAMPAIGN.deadlineLabel}</strong>
                        {days > 0 ? ` — il reste ${days} jour${days > 1 ? 's' : ''}.` : days === 0 ? ' — c’est aujourd’hui !' : ' — la date est passée : contactez votre représentant pour la suite.'}
                    </p>
                </div>

                <Section title="Comment fonctionne la publicité avec Vanessa">
                    <div className="grid gap-3 sm:grid-cols-3">
                        {[
                            ['Dans les conversations', 'Vanessa ajoute votre publicité à la fin de ses messages, en pleine discussion. Et si quelqu’un veut en savoir plus, elle en parle avec lui, explique et éclaircit : on ne convainc jamais mieux qu’en discutant, à l’aise.'],
                            ['Dans l’Espace Ragots', 'Un espace de commérages très fréquenté, conçu pour que les utilisateurs reviennent. Vanessa y présente vos produits de façon drôle, au ton de l’espace, pour provoquer des réactions.'],
                            ['Sur Vanessa Tourisme', 'Notre site annexe pour les touristes qui découvrent le Bénin et ont besoin d’aide pour leur séjour. C’est la même IA : toutes vos publicités y sont aussi présentes.'],
                        ].map(([t, d]) => (
                            <div key={t} className="rounded-2xl border border-gray-100 bg-white p-4">
                                <h3 className="text-sm font-bold text-gray-800">{t}</h3>
                                <p className="mt-1.5 text-sm text-gray-600">{d}</p>
                            </div>
                        ))}
                    </div>
                </Section>

                <Section title="Vanessa apprend à connaître le Bénin — et vous recommande">
                    <p className="text-sm leading-relaxed text-gray-600">
                        Pour mieux assister les Béninois, Vanessa doit connaître les entreprises, restaurants et petits coins du pays. Quand un utilisateur lui dit
                        « je suis à Cotonou et j’ai envie de manger », elle peut lui proposer directement votre établissement selon l’endroit où il se trouve.
                        C’est le rôle de l’offre R, à seulement 5 000 FCFA par mois.
                    </p>
                </Section>

                <Section title="La campagne de lancement de Vanessa 2">
                    <p className="text-sm leading-relaxed text-gray-600">
                        La version 2 présente Vanessa comme une personnalité béninoise. Pour l’annoncer, nous mobilisons plus de {CAMPAIGN.posters} affiches sur le terrain, relayées par nos ambassadeurs :
                    </p>
                    <ul className="grid gap-2 sm:grid-cols-2">
                        {CAMPAIGN.channels.map((c) => (
                            <li key={c} className="flex gap-2 rounded-xl border border-gray-100 bg-white px-3 py-2 text-sm text-gray-700"><span aria-hidden className="text-ochre">●</span>{c}</li>
                        ))}
                    </ul>
                    <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 text-sm text-gray-700">
                        <p className="font-bold text-gray-800">Ce que vous gagnez en participant</p>
                        <p>
                            <strong>1.</strong> Les avantages de votre offre, pendant au moins un mois de campagne.<br />
                            <strong>2.</strong> La communication autour de la campagne : votre logo figure sur les affiches (collées et publiées en ligne), mais l’essentiel est le message affiché.
                            Vanessa n’y est pas présentée comme un produit : c’est une personne qui utilise des produits béninois, en précisant leur avantage — les vôtres.
                        </p>
                        <p>
                            En voyant l’image de Vanessa partout (affiches, réseaux sociaux, application) avec vos produits, le public s’y intéresse : vous gagnez en <strong>notoriété</strong>.
                        </p>
                        <p className="text-xs text-gray-400">
                            La campagne est le premier des trois temps du lancement, avec le tournage d’une vidéo dédiée à la marque Vanessa et une campagne de sensibilisation avec U-Report by UNICEF à Sèmè-Podji.
                            ASILLIA s’engage à diffuser et promouvoir ; elle ne peut pas garantir un volume de ventes.
                        </p>
                    </div>
                </Section>

                <Section title="Nos offres">
                    <OfferCards selected={offer} onSelect={choose} />
                </Section>

                <Section title="Comment souscrire, étape par étape">
                    <ol className="space-y-2 text-sm text-gray-700">
                        {[
                            'Choisissez votre offre et remplissez vos informations (NPI obligatoire, IFU facultatif) ainsi que celles de vos produits.',
                            'Payez avec FedaPay : en une fois, ou la moitié (ou plus) maintenant et le solde plus tard, avant le ' + CAMPAIGN.deadlineLabel + '.',
                            'Votre page de suivi indique « en attente » avec le montant restant, puis « complète » dès que tout est payé.',
                            'À chaque paiement, la charte est complétée automatiquement avec vos informations : téléchargez-la, signez-la et renvoyez-la à seriquicinee@gmail.com.',
                            'Votre représentant ASILLIA la signe à son tour et vous la renvoie.',
                        ].map((t, i) => (
                            <li key={i} className="flex gap-3 rounded-xl border border-gray-100 bg-white px-3 py-2.5">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-ink">{i + 1}</span>
                                <span>{t}</span>
                            </li>
                        ))}
                    </ol>
                </Section>

                <Section title="Notre accord">
                    <CharterReader />
                </Section>

                <div ref={formRef} className="scroll-mt-4">
                    <SubscribeForm offer={offer} onOfferChange={setOffer} affiliateCode={code} />
                </div>

                <footer className="pb-6 text-center text-xs text-gray-400">
                    ASILLIA · Questions : seriquicinee@gmail.com
                </footer>
            </div>
        </div>
    );
}