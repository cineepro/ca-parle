// src/features/stories/components/SponsoredBadge.tsx — Vanessa
// Mention « Sponsorisé » des publications payées par un client (offres publicitaires). Toujours visible, jamais discrète :
// la personne doit savoir qu'il s'agit d'une publicité.
import type { Story } from '../services/storyService';

export const SponsoredBadge = ({ story }: { story: Pick<Story, 'isSponsored' | 'sponsorName'> }) => {
    if (!story.isSponsored) return null;
    return (
        <span className="inline-flex shrink-0 items-center rounded-full border border-gray-300 bg-gray-50 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
            Sponsorisé{story.sponsorName ? ` · ${story.sponsorName}` : ''}
        </span>
    );
};
