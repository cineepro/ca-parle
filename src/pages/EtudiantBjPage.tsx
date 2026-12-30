// src/pages/EtudiantBjPage.tsx — Vanessa
// Accès à l'inscription/réinscription universitaire (etudiant.bj, portail du MESRS).
//
// IMPORTANT, volontaire : on affiche le VRAI site tel quel dans une iframe plein écran.
// Vanessa n'intercepte, ne lit et ne stocke RIEN de ce qui s'y tape (NPI, mot de passe,
// code SMS) — tout se passe directement entre l'étudiant et le site officiel, exactement
// comme s'il l'avait ouvert dans un nouvel onglet. Si etudiant.bj refuse un jour d'être
// affiché en iframe (politique de sécurité de leur côté, probable pour un portail d'identité
// nationale), le bouton "Ouvrir dans un nouvel onglet" reste le repli : il est TOUJOURS
// visible, pas seulement en cas d'échec, pour ne jamais laisser quelqu'un bloqué devant
// un cadre vide sans issue.
import { Link } from 'react-router-dom';
import { GraduationCap, ExternalLink } from 'lucide-react';

const ETUDIANT_BJ_URL = 'https://etudiant.bj/';

export default function EtudiantBjPage() {
    return (
        <div className="min-h-screen bg-gray-50 flex flex-col">
            <div className="flex items-center gap-3 px-4 py-3 bg-white border-b border-gray-100 shrink-0">
                <Link to="/accueil" className="text-gray-400 hover:text-gray-600" aria-label="Retour">←</Link>
                <h1 className="text-base font-bold text-gray-800 flex-1 min-w-0 truncate">
                    <GraduationCap className="inline-block w-[1.1em] h-[1.1em] align-[-0.18em] mr-1.5 shrink-0" aria-hidden="true" />
                    Inscription UAC — etudiant.bj
                </h1>
                <a
                    href={ETUDIANT_BJ_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 flex items-center gap-1.5 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-full px-3 py-1.5 transition-colors"
                >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Nouvel onglet
                </a>
            </div>

            <p className="text-xs text-gray-400 text-center px-4 py-1.5 bg-cream border-b border-gray-100 shrink-0">
                C'est le vrai site du Ministère (MESRS) affiché ici — connecte-toi directement dessus avec ton NPI.
                Vanessa ne voit jamais ton mot de passe ni tes codes SMS.
            </p>

            <iframe
                src={ETUDIANT_BJ_URL}
                title="etudiant.bj — inscription universitaire"
                className="flex-1 w-full border-0"
                // Pas de `sandbox` : le site a besoin de son propre JS, de cookies et de
                // redirections OIDC pour la connexion — un bac à sable restrictif casserait
                // justement la connexion qu'on cherche à préserver intacte.
            />
        </div>
    );
}
