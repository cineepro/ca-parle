// src/pages/NotesPage.tsx — Vanessa
// « Mon cahier » : l'espace de notes personnel. Vanessa s'en sert comme unique base de
// connaissances quand le connecteur « Mon cahier » est actif dans le chat.
//
// Tout ce que Vanessa peut faire depuis la discussion (ajouter un rappel, une récurrence,
// une liste à cocher, marquer une note faite) est éditable ici de la même façon — mêmes
// champs, même Function (`manage-notes`) : aucune note « spéciale » selon qui l'a écrite.
import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
    notesService,
    NOTE_MAX_TITLE,
    NOTE_MAX_CONTENT,
    NOTE_MAX_ITEMS,
    NOTE_MAX_ITEM_CHARS,
    NOTE_RECURRENCES,
    type UserNote,
    type NoteItem,
    type NoteRecurrence,
} from '@/features/notes/services/notesService';

function formatDate(iso: string) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// <input type="datetime-local"> veut une heure locale "YYYY-MM-DDTHH:mm", sans le Z/offset.
function isoToLocalInput(iso: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function localInputToIso(local: string): string | null {
    if (!local) return null;
    const d = new Date(local);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

type StatusFilter = 'tous' | 'ouvert' | 'fait';

export default function NotesPage() {
    const [notes, setNotes] = useState<UserNote[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('tous');

    // Une seule zone d'édition à la fois : `editingId === 'new'` = nouvelle note.
    const [editingId, setEditingId] = useState<string | null>(null);
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [items, setItems] = useState<NoteItem[]>([]);
    const [newItemText, setNewItemText] = useState('');
    const [rappelLocal, setRappelLocal] = useState(''); // datetime-local
    const [rappelPhrase, setRappelPhrase] = useState(''); // ex: "jeudi à 15h"
    const [detecting, setDetecting] = useState(false);
    const [detectMsg, setDetectMsg] = useState<string | null>(null);
    const [recurrence, setRecurrence] = useState<NoteRecurrence>('aucune');
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

    const load = async () => {
        setLoading(true);
        setLoadError(null);
        try {
            setNotes(await notesService.list());
        } catch (err: any) {
            setLoadError(err.message || 'Impossible de charger ton cahier.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const resetForm = () => {
        setTitle(''); setContent(''); setItems([]); setNewItemText('');
        setRappelLocal(''); setRappelPhrase(''); setDetectMsg(null); setRecurrence('aucune');
        setFormError(null);
    };
    const openNew = () => { setEditingId('new'); resetForm(); };
    const openEdit = (n: UserNote) => {
        setEditingId(n.$id);
        setTitle(n.title);
        setContent(n.content);
        setItems(n.items || []);
        setNewItemText('');
        setRappelLocal(isoToLocalInput(n.rappelAt));
        setRappelPhrase('');
        setDetectMsg(null);
        setRecurrence(n.recurrence || 'aucune');
        setFormError(null);
    };
    const closeForm = () => { setEditingId(null); setFormError(null); };

    const handleDetect = async () => {
        if (!rappelPhrase.trim()) return;
        setDetecting(true);
        setDetectMsg(null);
        try {
            const suggestion = await notesService.detectDate(rappelPhrase.trim());
            if (suggestion) {
                setRappelLocal(isoToLocalInput(suggestion.rappelAt));
                setDetectMsg(`Compris : « ${suggestion.matchedText} ». Vérifie la date ci-dessous.`);
            } else {
                setDetectMsg("Pas trouvé de date là-dedans — règle l'heure toi-même ci-dessous.");
            }
        } catch {
            setDetectMsg("Erreur pendant la détection — règle l'heure toi-même ci-dessous.");
        } finally {
            setDetecting(false);
        }
    };

    const addItem = () => {
        const text = newItemText.trim().slice(0, NOTE_MAX_ITEM_CHARS);
        if (!text || items.length >= NOTE_MAX_ITEMS) return;
        setItems((prev) => [...prev, { text, done: false }]);
        setNewItemText('');
    };
    const toggleItem = (idx: number) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, done: !it.done } : it)));
    const removeItem = (idx: number) => setItems((prev) => prev.filter((_, i) => i !== idx));

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() && !content.trim()) return;
        setSaving(true);
        setFormError(null);
        try {
            const patch = {
                title,
                content,
                items,
                rappelAt: localInputToIso(rappelLocal),
                recurrence,
            };
            if (editingId === 'new') {
                const created = await notesService.create(patch);
                setNotes((prev) => [created, ...prev]);
            } else if (editingId) {
                const updated = await notesService.update(editingId, patch);
                // La note modifiée remonte en tête : c'est la plus récente.
                setNotes((prev) => [updated, ...prev.filter((n) => n.$id !== editingId)]);
            }
            closeForm();
        } catch (err: any) {
            setFormError(err.message || "Impossible d'enregistrer la note.");
        } finally {
            setSaving(false);
        }
    };

    const handleToggleDone = async (n: UserNote) => {
        const previous = notes;
        const optimisticDone = n.status !== 'fait';
        setNotes((prev) => prev.map((x) => (x.$id === n.$id ? { ...x, status: optimisticDone ? 'fait' : 'ouvert' } : x)));
        try {
            const updated = await notesService.complete(n.$id, optimisticDone);
            setNotes((prev) => prev.map((x) => (x.$id === n.$id ? updated : x)));
        } catch {
            setNotes(previous);
        }
    };

    const handleDelete = async (id: string) => {
        const previous = notes;
        setNotes((prev) => prev.filter((n) => n.$id !== id));
        setConfirmDeleteId(null);
        if (editingId === id) closeForm();
        try {
            await notesService.remove(id);
        } catch {
            setNotes(previous); // échec réel côté serveur : on remet la note
        }
    };

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        let list = notes;
        if (statusFilter !== 'tous') list = list.filter((n) => n.status === statusFilter);
        if (q) list = list.filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
        // Les notes avec un rappel à venir remontent en premier, triées par échéance ; le reste suit par date de modification.
        return [...list].sort((a, b) => {
            if (a.rappelAt && b.rappelAt) return a.rappelAt.localeCompare(b.rappelAt);
            if (a.rappelAt) return -1;
            if (b.rappelAt) return 1;
            return String(b.updatedAt).localeCompare(String(a.updatedAt));
        });
    }, [notes, search, statusFilter]);

    const form = (
        <form onSubmit={handleSave} className="bg-white rounded-3xl p-5 space-y-3 border border-gray-100">
            <input
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, NOTE_MAX_TITLE))}
                placeholder="Titre (optionnel)"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <textarea
                value={content}
                onChange={(e) => setContent(e.target.value.slice(0, NOTE_MAX_CONTENT))}
                placeholder="Écris ce que tu veux garder : un rendez-vous, une idée, un numéro, une tâche..."
                rows={6}
                autoFocus
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand resize-y"
            />
            <p className="text-xs text-gray-300 text-right -mt-2">{content.length} / {NOTE_MAX_CONTENT}</p>

            {/* Programme / checklist */}
            <div className="space-y-1.5">
                <p className="text-xs font-semibold text-gray-500">Programme (optionnel)</p>
                {items.map((it, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                        <input type="checkbox" checked={it.done} onChange={() => toggleItem(idx)} className="shrink-0" />
                        <span className={`flex-1 text-sm break-words ${it.done ? 'line-through text-gray-300' : 'text-gray-700'}`}>{it.text}</span>
                        <button type="button" onClick={() => removeItem(idx)} className="text-xs text-red-400 hover:text-red-600 shrink-0">✕</button>
                    </div>
                ))}
                {items.length < NOTE_MAX_ITEMS && (
                    <div className="flex items-center gap-2">
                        <input
                            value={newItemText}
                            onChange={(e) => setNewItemText(e.target.value.slice(0, NOTE_MAX_ITEM_CHARS))}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }}
                            placeholder="+ étape (ex: payer le loyer)"
                            className="flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                        />
                        <button type="button" onClick={addItem} className="text-xs font-semibold text-gray-500 bg-gray-100 rounded-lg px-2.5 py-1.5 shrink-0">Ajouter</button>
                    </div>
                )}
            </div>

            {/* Rappel */}
            <div className="space-y-1.5 border-t border-gray-100 pt-3">
                <p className="text-xs font-semibold text-gray-500">Rappel (optionnel)</p>
                <div className="flex items-center gap-2">
                    <input
                        value={rappelPhrase}
                        onChange={(e) => setRappelPhrase(e.target.value)}
                        placeholder="Écris en français : jeudi à 15h, dans 2 jours..."
                        className="flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    <button
                        type="button"
                        onClick={handleDetect}
                        disabled={detecting || !rappelPhrase.trim()}
                        className="text-xs font-semibold text-gray-500 bg-gray-100 rounded-lg px-2.5 py-1.5 shrink-0 disabled:opacity-50"
                    >
                        {detecting ? '...' : 'Détecter'}
                    </button>
                </div>
                {detectMsg && <p className="text-xs text-gray-400">{detectMsg}</p>}
                <div className="flex items-center gap-2">
                    <input
                        type="datetime-local"
                        value={rappelLocal}
                        onChange={(e) => setRappelLocal(e.target.value)}
                        className="flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    {rappelLocal && (
                        <button type="button" onClick={() => setRappelLocal('')} className="text-xs font-semibold text-red-400 hover:text-red-600 shrink-0">
                            Retirer
                        </button>
                    )}
                </div>
                {rappelLocal && (
                    <select
                        value={recurrence}
                        onChange={(e) => setRecurrence(e.target.value as NoteRecurrence)}
                        className="w-full rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                    >
                        {NOTE_RECURRENCES.map((r) => (
                            <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                    </select>
                )}
            </div>

            {formError && <p className="text-xs text-red-500">{formError}</p>}
            <div className="flex gap-2">
                <button
                    type="submit"
                    disabled={saving || (!title.trim() && !content.trim())}
                    className="flex-1 bg-brand hover:bg-brand-hover text-ink font-semibold text-sm py-2.5 rounded-xl disabled:opacity-50"
                >
                    {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
                <button type="button" onClick={closeForm} className="px-4 py-2.5 text-sm font-semibold text-gray-500 bg-gray-100 rounded-xl">
                    Annuler
                </button>
            </div>
        </form>
    );

    const statusTabs: { value: StatusFilter; label: string }[] = [
        { value: 'tous', label: 'Toutes' },
        { value: 'ouvert', label: 'En cours' },
        { value: 'fait', label: 'Faites' },
    ];

    return (
        <div className="min-h-screen bg-gray-50 px-4 py-8">
            <div className="max-w-2xl mx-auto space-y-4">
                <div className="flex items-center gap-3">
                    <Link to="/accueil" className="text-gray-400 hover:text-gray-600" aria-label="Retour">←</Link>
                    <h1 className="text-xl font-bold text-gray-800">📒 Mon cahier</h1>
                </div>
                <p className="text-sm text-gray-400 -mt-2">
                    Note ici tout ce que tu veux garder. C'est privé : toi seul(e) vois ton cahier. Dans le chat,
                    touche la pastille « Mon cahier » pour que Vanessa te rappelle ce que tu as noté, ou demande-lui
                    directement de noter ou de cocher quelque chose pour toi — elle écrit ici, et tu peux toujours
                    tout changer depuis cette page. Vanessa ne peut rien supprimer : seulement toi.
                </p>

                {editingId === 'new' ? form : (
                    <button
                        onClick={openNew}
                        className="w-full bg-brand hover:bg-brand-hover text-ink font-semibold text-sm py-3 rounded-2xl transition-colors"
                    >
                        + Nouvelle note
                    </button>
                )}

                <div className="flex items-center gap-2">
                    {statusTabs.map((t) => (
                        <button
                            key={t.value}
                            onClick={() => setStatusFilter(t.value)}
                            className={`text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
                                statusFilter === t.value ? 'bg-brand text-ink' : 'bg-gray-100 text-gray-500'
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {notes.length > 3 && (
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Rechercher dans mes notes"
                        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                )}

                {loading ? (
                    <p className="text-sm text-gray-400 text-center py-8">Chargement...</p>
                ) : loadError ? (
                    <div className="text-center py-8 space-y-2">
                        <p className="text-sm text-red-500">{loadError}</p>
                        <button onClick={load} className="text-xs font-semibold text-gray-500 bg-gray-100 rounded-full px-3 py-1.5">Réessayer</button>
                    </div>
                ) : notes.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-8">Ton cahier est vide pour l'instant.</p>
                ) : filtered.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-8">Aucune note ne correspond.</p>
                ) : (
                    <div className="space-y-2">
                        {filtered.map((n) =>
                            editingId === n.$id ? (
                                <div key={n.$id}>{form}</div>
                            ) : (
                                <div key={n.$id} className={`bg-white rounded-2xl border p-4 ${n.status === 'fait' ? 'border-gray-100 opacity-60' : 'border-gray-100'}`}>
                                    <div className="flex items-start justify-between gap-2 mb-1">
                                        <p className={`text-sm font-semibold break-words min-w-0 ${n.status === 'fait' ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                                            {n.title || 'Sans titre'}
                                        </p>
                                        <span className="text-xs text-gray-300 shrink-0">{formatDate(n.updatedAt)}</span>
                                    </div>
                                    {n.content && <p className="text-sm text-gray-600 whitespace-pre-wrap break-words">{n.content}</p>}

                                    {n.items && n.items.length > 0 && (
                                        <ul className="mt-2 space-y-1">
                                            {n.items.map((it, idx) => (
                                                <li key={idx} className={`text-xs flex items-center gap-1.5 ${it.done ? 'line-through text-gray-300' : 'text-gray-600'}`}>
                                                    <span>{it.done ? '☑' : '☐'}</span>
                                                    <span className="break-words">{it.text}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    {n.rappelAt && (
                                        <p className="text-xs text-brand-hover font-semibold mt-2">
                                            ⏰ {formatDate(n.rappelAt)}
                                            {n.recurrence !== 'aucune' && (n.recurrence === 'quotidien' ? ' · tous les jours' : ' · toutes les semaines')}
                                        </p>
                                    )}

                                    <div className="flex items-center gap-3 mt-3 flex-wrap">
                                        <button onClick={() => handleToggleDone(n)} className="text-xs font-semibold text-gray-500 hover:text-gray-700">
                                            {n.status === 'fait' ? '↺ Rouvrir' : '✓ Marquer fait'}
                                        </button>
                                        <button onClick={() => openEdit(n)} className="text-xs font-semibold text-gray-500 hover:text-gray-700">Modifier</button>
                                        {confirmDeleteId === n.$id ? (
                                            <span className="flex items-center gap-2 text-xs">
                                                <span className="text-red-500">Supprimer cette note ?</span>
                                                <button onClick={() => handleDelete(n.$id)} className="font-semibold text-red-500 hover:text-red-700">Oui</button>
                                                <button onClick={() => setConfirmDeleteId(null)} className="font-semibold text-gray-400 hover:text-gray-600">Non</button>
                                            </span>
                                        ) : (
                                            <button onClick={() => setConfirmDeleteId(n.$id)} className="text-xs font-semibold text-red-400 hover:text-red-600">Supprimer</button>
                                        )}
                                    </div>
                                </div>
                            )
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
