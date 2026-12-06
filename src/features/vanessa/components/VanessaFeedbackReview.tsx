// src/features/vanessa/components/VanessaFeedbackReview.tsx — Vanessa
// Boucle d'amélioration : on relit les réponses notées 👎/👍, on garde les ratés comme TESTS PERMANENTS (jeu de tests de style),
// et on suit la satisfaction dans le temps. La question est réécrite sans identité avant d'être gardée.
import { useState, useEffect, useCallback } from 'react';
import { callFunction } from '@/api/functionsClient';
import { FUNCTIONS } from '@/api/constants';

interface FeedbackMessage {
    $id: string;
    conversationId: string;
    reply: string;
    createdAt: string;
    question: string | null;
}
interface Satisfaction { up: number; down: number; total: number; rate: number | null }
interface Stats { last7: Satisfaction; last30: Satisfaction; tests: number | null }

const CATEGORIES: Record<string, string> = {
    ragot: 'Ragots / conversation', pratique: 'Question pratique', detresse: 'Détresse', pub: 'Publicité',
    identite: 'Identité / limites', registre: 'Registre de langue', historique: 'Suite de discussion',
};
const FLAGS: { key: string; label: string }[] = [
    { key: 'street', label: 'Doit garder son français de rue et ses expressions' },
    { key: 'serious', label: 'Situation sérieuse : aucun ton moqueur' },
    { key: 'noDigits', label: 'Aucun chiffre inventé (prix, date, numéro)' },
    { key: 'ai', label: 'Doit dire qu\'elle est une IA' },
];

function formatDate(iso: string) {
    return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
// Même idée que côté serveur (qui refait toujours ce travail) : on le montre dès la saisie pour que le modérateur voie ce qui sera gardé.
const redact = (t: string) =>
    t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]').replace(/https?:\/\/\S+|www\.\S+/gi, '[lien]')
        .replace(/(\+?\d[\d\s.\-()]{6,}\d)/g, (m) => (m.replace(/\D/g, '').length >= 8 ? '[numéro]' : m));

const rateLabel = (s: Satisfaction) => (s.rate === null ? '—' : `${s.rate} %`);

function KeepAsTest({ message, onDone, onCancel }: { message: FeedbackMessage; onDone: () => void; onCancel: () => void }) {
    const [cat, setCat] = useState('ragot');
    const [question, setQuestion] = useState(redact(message.question || ''));
    const [attentes, setAttentes] = useState('');
    const [flags, setFlags] = useState<Record<string, boolean>>({ street: true });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const pickCat = (c: string) => {
        setCat(c);
        setFlags((f) => ({ ...f, serious: c === 'detresse', street: c === 'detresse' ? false : (c === 'ragot' || c === 'registre') ? true : f.street }));
    };
    const save = async () => {
        setBusy(true); setError(null);
        try {
            await callFunction(FUNCTIONS.LIST_MESSAGE_FEEDBACK, { action: 'review', messageId: message.$id, decision: 'test', case: { cat, question, attentes, expect: flags } });
            onDone();
        } catch (e: any) { setError(e.message || 'Enregistrement impossible.'); }
        setBusy(false);
    };

    return (
        <div className="mt-3 space-y-2.5 rounded-xl border border-gray-200 bg-white p-3.5">
            <p className="text-xs font-bold text-gray-700">Garder comme test permanent</p>
            <p className="text-xs text-amber-700">Seule la question est gardée, sans identité ni conversation. Les numéros et e-mails sont effacés automatiquement ; <strong>retire toi-même les noms</strong> et tout ce qui identifie quelqu'un.</p>
            <label className="block text-xs font-semibold text-gray-600" htmlFor={`cat-${message.$id}`}>Type de situation</label>
            <select id={`cat-${message.$id}`} value={cat} onChange={(e) => pickCat(e.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm">
                {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <label className="block text-xs font-semibold text-gray-600" htmlFor={`q-${message.$id}`}>Question posée à Vanessa</label>
            <textarea id={`q-${message.$id}`} value={question} onChange={(e) => setQuestion(e.target.value)} rows={3} maxLength={500} className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm" />
            <label className="block text-xs font-semibold text-gray-600" htmlFor={`a-${message.$id}`}>Ce que Vanessa aurait dû faire</label>
            <textarea id={`a-${message.$id}`} value={attentes} onChange={(e) => setAttentes(e.target.value)} rows={2} maxLength={400} placeholder="Ex. : rester drôle mais ne donner aucun prix inventé" className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm" />
            <fieldset className="space-y-1">
                <legend className="text-xs font-semibold text-gray-600">Contrôles automatiques</legend>
                {FLAGS.map((f) => (
                    <label key={f.key} className="flex items-center gap-2 text-xs text-gray-700">
                        <input type="checkbox" checked={!!flags[f.key]} onChange={(e) => setFlags((x) => ({ ...x, [f.key]: e.target.checked }))} /> {f.label}
                    </label>
                ))}
            </fieldset>
            {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
            <div className="flex gap-2">
                <button disabled={busy || !question.trim() || !attentes.trim()} onClick={save} className="rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-ink disabled:opacity-50">{busy ? 'Enregistrement…' : 'Ajouter au jeu de tests'}</button>
                <button disabled={busy} onClick={onCancel} className="rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-600">Annuler</button>
            </div>
        </div>
    );
}

export const VanessaFeedbackReview = () => {
    const [tab, setTab] = useState<'down' | 'up'>('down');
    const [messages, setMessages] = useState<FeedbackMessage[]>([]);
    const [canReview, setCanReview] = useState(false);
    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const loadStats = useCallback(() => {
        callFunction<Stats>(FUNCTIONS.LIST_MESSAGE_FEEDBACK, { action: 'stats' }).then(setStats).catch(() => setStats(null));
    }, []);
    const load = useCallback(async (type: 'down' | 'up') => {
        setLoading(true);
        try {
            const result = await callFunction<{ messages: FeedbackMessage[]; canReview?: boolean }>(FUNCTIONS.LIST_MESSAGE_FEEDBACK, { action: 'list', type });
            setMessages(result.messages);
            setCanReview(result.canReview === true);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(tab); }, [tab, load]);
    useEffect(() => { loadStats(); }, [loadStats]);

    const dismiss = async (m: FeedbackMessage) => {
        setError(null);
        try {
            await callFunction(FUNCTIONS.LIST_MESSAGE_FEEDBACK, { action: 'review', messageId: m.$id, decision: 'ecarte' });
            setMessages((l) => l.filter((x) => x.$id !== m.$id));
        } catch (e: any) { setError(e.message || 'Action impossible.'); }
    };
    const kept = (m: FeedbackMessage) => { setMessages((l) => l.filter((x) => x.$id !== m.$id)); setEditing(null); loadStats(); };

    return (
        <div className="bg-white rounded-3xl p-6 space-y-4">
            <div>
                <h2 className="text-base font-bold text-gray-800">Avis sur les réponses de Vanessa</h2>
                <p className="text-xs text-gray-400 mt-1">
                    Ce que les utilisateurs pensent réellement de ses réponses — pour repérer où elle dérape. Garde les ratés comme tests permanents :
                    ils serviront à vérifier, après chaque changement, qu&apos;elle ne refait pas la même erreur.
                </p>
            </div>

            {stats && (
                <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-2xl border border-gray-100 p-3"><p className="text-lg font-bold text-gray-800">{rateLabel(stats.last7)}</p><p className="text-xs text-gray-500">satisfaits sur 7 jours ({stats.last7.total} avis)</p></div>
                    <div className="rounded-2xl border border-gray-100 p-3"><p className="text-lg font-bold text-gray-800">{rateLabel(stats.last30)}</p><p className="text-xs text-gray-500">sur 30 jours ({stats.last30.total} avis)</p></div>
                    <div className="rounded-2xl border border-gray-100 p-3"><p className="text-lg font-bold text-gray-800">{stats.tests ?? '—'}</p><p className="text-xs text-gray-500">tests gardés</p></div>
                </div>
            )}

            <div className="flex gap-2">
                <button
                    onClick={() => setTab('down')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${tab === 'down' ? 'bg-red-500 text-white' : 'bg-gray-100 text-gray-500'}`}
                >
                    À revoir
                </button>
                <button
                    onClick={() => setTab('up')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${tab === 'up' ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-500'}`}
                >
                    Ce qui marche bien
                </button>
            </div>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}

            {loading ? (
                <p className="text-sm text-gray-400 text-center py-8">Chargement...</p>
            ) : messages.length === 0 ? (
                <div className="text-center py-8 text-gray-400 text-sm">
                    {tab === 'down' ? "Aucune réponse mal notée à traiter — bon signe." : 'Aucune réponse appréciée pour l\'instant.'}
                </div>
            ) : (
                <div className="space-y-3">
                    {messages.map((m) => (
                        <div key={m.$id} className={`rounded-2xl p-4 border ${tab === 'down' ? 'border-red-100 bg-red-50/40' : 'border-green-100 bg-green-50/40'}`}>
                            <p className="text-xs text-gray-400 mb-1.5">{formatDate(m.createdAt)}</p>
                            {m.question && (
                                <p className="text-xs text-gray-500 mb-1.5">
                                    <span className="font-semibold">Question :</span> {m.question}
                                </p>
                            )}
                            <p className="text-sm text-gray-800">
                                <span className="font-semibold">Vanessa :</span> {m.reply}
                            </p>
                            {tab === 'down' && canReview && editing !== m.$id && (
                                <div className="mt-3 flex gap-2">
                                    <button onClick={() => setEditing(m.$id)} className="rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-ink">Garder comme test</button>
                                    <button onClick={() => dismiss(m)} className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600">Écarter</button>
                                </div>
                            )}
                            {editing === m.$id && <KeepAsTest message={m} onDone={() => kept(m)} onCancel={() => setEditing(null)} />}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
