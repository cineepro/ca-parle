// functions/sync-connector-sources/src/main.js — Vanessa
// Déclencheur : PLANIFIÉ (cron), ex. "0 6 * * *" pour 6h chaque matin.
//
// Un connecteur (ex: "Gouvernance") peut regrouper PLUSIEURS sites —
// gouv.bj, assemblee-nationale.bj, presidence.bj... chacun avec sa propre
// adresse et son propre sélecteur, suivis indépendamment (collection
// `connector_sources`, un document par site). Toutes les notes produites,
// quel que soit le site d'origine, sont rattachées au même connecteur
// parent — c'est lui qui apparaît comme pastille dans le chat, jamais les
// sites individuels.
//
// Trois stratégies par site, choisies automatiquement :
//   - un sélecteur CSS renseigné -> page de liste (HTML ou PDF, voir plus bas)
//   - sinon, un flux RSS valide -> lecture RSS classique
//   - sinon -> toute la page traitée comme un seul bloc de texte
//
// ⚠️ RIEN n'est automatiquement utilisable par Vanessa — chaque note
// ingérée doit être activée manuellement dans /moderation après relecture,
// exactement comme le principe déjà en place pour le lexique et les
// ressources d'urgence. Cette Function ne fait que PROPOSER, jamais publier.
//
// 🧹 Anti-doublons : avant de créer un brouillon, on compare le texte du résumé aux notes déjà présentes du même
// connecteur (actives ou non). Une information déjà connue n'est PAS recréée (voir dedupe.js). Sans cela, la même
// actualité reparaissant sous une autre adresse était résumée à nouveau, avec d'autres mots.
import { Client, Databases, Query, ID } from 'node-appwrite';
import { createHash } from 'crypto';
import Parser from 'rss-parser';
import { convert as htmlToText } from 'html-to-text';
import { tokensOf, similarity, looksLikeFailedSummary, cleanSummary, NEAR_DUPLICATE_THRESHOLD } from './dedupe.js';
import { assertPublicHttpUrl, assertSafeDiscoveredLink } from './ssrfGuard.js';

const FETCH_USER_AGENT = 'VanessaConnecteurs/1.0 (kinemaplus.com)';

const MAX_ITEMS_PER_SOURCE_PER_RUN = 5; // limite l'explosion de coût si un site publie beaucoup d'un coup
const MAX_HASHES_KEPT = 300; // taille de l'historique de déduplication conservé par site

// Budget de temps INTERNE, volontairement bien en-dessous du timeout réel
// configuré côté Appwrite. Dès qu'on l'approche, on arrête proprement le
// travail restant (on ne le tente pas, on ne le perd pas) plutôt que de se
// faire tuer par la plateforme en plein milieu d'un item — ce qui évite un
// statut "Failed" et permet de reprendre exactement là où on s'est arrêté
// au prochain run planifié. Partagé entre TOUS les sites de TOUS les
// connecteurs d'un même run, pas remis à zéro à chaque site.
const SOFT_TIME_BUDGET_MS = 45_000;

function hashOf(value) {
    return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function appendHashes(existing, newOnes) {
    const merged = [...(existing || []), ...newOnes];
    return merged.slice(-MAX_HASHES_KEPT);
}

function looksLikePdf(url, contentType) {
    return /\.pdf(\?|$)/i.test(url) || (contentType || '').toLowerCase().includes('application/pdf');
}

// Chargement différé (pas d'import statique en tête de fichier) : si le
// module n'est pas réellement installé dans le déploiement (dépendance
// ajoutée à package.json mais pas reprise par Appwrite au build), un
// import statique ferait planter TOUT le fichier au chargement — avant
// même la première ligne de la fonction exportée, donc sans AUCUN log
// possible. Ici, l'échec reste localisé à CE site précis et se voit
// clairement dans les journaux.
async function loadOptionalModule(name) {
    try {
        return await import(name);
    } catch (err) {
        throw new Error(`Module "${name}" introuvable au déploiement (${err.message}) — vérifie que le dernier package.json a bien été redéployé avec le code.`);
    }
}

// Extrait le texte d'un document, qu'il s'agisse d'une page HTML normale
// ou d'un PDF — SGG, Cour constitutionnelle et consorts publient leurs
// textes presque exclusivement en PDF, jamais en page web classique.
async function extractText(buffer, contentType, url) {
    if (looksLikePdf(url, contentType)) {
        const { default: pdfParse } = await loadOptionalModule('pdf-parse');
        const data = await pdfParse(Buffer.from(buffer));
        return data.text || '';
    }
    return htmlToText(Buffer.from(buffer).toString('utf-8'), { wordwrap: false });
}

// Résume un texte brut en une note de connaissance courte, dans un
// français neutre (PAS le ton de Vanessa — c'est un fait informatif brut,
// pas une réponse à un utilisateur).
async function summarizeForKnowledge(text, sourceName, ANTHROPIC_API_KEY) {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-api-key': ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
            model: 'claude-haiku-4-5-20251001',
            system: `Tu résumes un document pour "${sourceName}" en 2 à 4 phrases factuelles et neutres, en français — juste l'essentiel à retenir, sans commentaire ni opinion. Réponds uniquement avec le résumé, rien d'autre.`,
            messages: [{ role: 'user', content: text.slice(0, 6000) }],
            max_tokens: 250,
        }),
    });
    if (!response.ok) throw new Error(`Claude a répondu ${response.status}`);
    const data = await response.json();
    const textBlock = data.content?.find((b) => b.type === 'text');
    return textBlock?.text?.trim() || null;
}

// Mots-clés de recherche d'une note (méthode B) : Haiku écrit les termes clés
// ET les mots que les gens emploieraient pour la chercher (synonymes, formes
// verbales/nominales). Ils sont stockés dans l'attribut `keywords` et
// consultés par la recherche de send-message. Jamais bloquant : en cas
// d'échec on renvoie '' et la note est créée sans (rattrapable plus tard
// depuis la Console).
async function generateKeywords(content, ANTHROPIC_API_KEY) {
    if (!ANTHROPIC_API_KEY || !content) return '';
    try {
        const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({
                model: 'claude-haiku-4-5-20251001',
                system: "Tu écris les mots-clés de recherche d'une note de connaissance. Réponds UNIQUEMENT par 6 à 12 mots ou expressions courtes, séparés par des virgules, en minuscules, en français : les termes clés de la note ET les mots que des gens emploieraient pour la chercher — synonymes, formes verbale et nominale (ex : inscription, s'inscrire, pré-inscription), sigles et leur forme développée (ex : uac, université d'abomey-calavi). Aucune phrase, aucun commentaire.",
                messages: [{ role: 'user', content: String(content).slice(0, 2000) }],
                max_tokens: 120,
            }),
        });
        if (!response.ok) return '';
        const data = await response.json();
        const text = data.content?.find((b) => b.type === 'text')?.text || '';
        return text.replace(/["«»\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 450);
    } catch {
        return '';
    }
}

// Création tolérante : si l'attribut `keywords` n'existe pas encore dans
// Appwrite, on recrée la note sans lui plutôt que de perdre la synchronisation.
async function createKnowledgeDoc(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, data, keywords) {
    if (keywords) {
        try {
            return await databases.createDocument(DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, ID.unique(), { ...data, keywords });
        } catch (err) {
            if (!/unknown attribute|invalid document structure/i.test(err.message || '')) throw err;
        }
    }
    return databases.createDocument(DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, ID.unique(), data);
}

// Notes déjà connues PAR CONNECTEUR (actives ou en attente), chargées une seule fois par exécution puis
// complétées au fil des créations : c'est ce qui permet de repérer une information déjà présente.
const knownNotesByConnector = new Map();

async function loadKnownNotes(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, connectorId) {
    if (knownNotesByConnector.has(connectorId)) return knownNotesByConnector.get(connectorId);
    let notes = [];
    try {
        const result = await databases.listDocuments(DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, [
            Query.equal('connectorId', connectorId),
            Query.orderDesc('createdAt'),
            Query.limit(500),
            Query.select(['content']),
        ]);
        notes = result.documents.map((d) => ({ id: d.$id, tokens: tokensOf(d.content) }));
    } catch {
        // Lecture impossible : on continue SANS vérification plutôt que de bloquer toute la synchronisation.
    }
    knownNotesByConnector.set(connectorId, notes);
    return notes;
}

// Renvoie true si une note a été créée, false si le résumé a été écarté (inutilisable ou déjà connu).
async function saveDraftKnowledge(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, connectorId, rawContent, ANTHROPIC_API_KEY, log) {
    const content = cleanSummary(rawContent);
    if (!content || looksLikeFailedSummary(content)) {
        log('    ⚠️ Résumé inutilisable (refus de l\'IA ou code collé) — note non créée.');
        return false;
    }

    const known = await loadKnownNotes(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, connectorId);
    const tokens = tokensOf(content);
    let best = null;
    for (const k of known) {
        const s = similarity(k.tokens, tokens);
        if (s >= NEAR_DUPLICATE_THRESHOLD && (!best || s > best.s)) best = { id: k.id, s };
    }
    if (best) {
        log(`    ♻️ Information déjà présente (note ${best.id}, ressemblance ${best.s.toFixed(2)}) — note non créée.`);
        return false;
    }

    const keywords = await generateKeywords(content, ANTHROPIC_API_KEY);
    const created = await createKnowledgeDoc(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, {
        category: 'actualite',
        content,
        connectorId,
        active: false, // ⚠️ toujours désactivé à la création — relecture humaine obligatoire
        createdAt: new Date().toISOString(),
    }, keywords);
    known.push({ id: created.$id, tokens });
    return true;
}

// Persiste IMMÉDIATEMENT le hash d'un item traité avec succès, au lieu
// d'attendre la fin de la boucle du site. C'est ce qui garantit qu'un
// timeout au milieu du traitement ne fait pas retraiter — donc dupliquer —
// les articles déjà traités avant l'interruption. Opère sur le SITE
// (connector_sources), plus sur le connecteur lui-même.
async function persistHashIncrementally(databases, DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source, newHash) {
    source.processedItemHashes = appendHashes(source.processedItemHashes, [newHash]);
    await databases.updateDocument(DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source.$id, {
        processedItemHashes: source.processedItemHashes,
        lastSyncedAt: new Date().toISOString(),
    });
}

// --- Stratégie RSS ---
async function syncRss(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, COLLECTION_CONNECTOR_SOURCES, source, sourceName, ANTHROPIC_API_KEY, log, timeIsUp) {
    const parser = new Parser();
    const feed = await parser.parseURL(source.url);

    const alreadyProcessed = new Set(source.processedItemHashes || []);
    const newItems = (feed.items || [])
        .filter((item) => item.link && !alreadyProcessed.has(hashOf(item.link)))
        .slice(0, MAX_ITEMS_PER_SOURCE_PER_RUN);

    let newEntries = 0;

    for (const item of newItems) {
        if (timeIsUp()) {
            log(`    ⏱ Budget de temps atteint, article(s) restant(s) reporté(s) au prochain run.`);
            break;
        }
        try {
            log(`    Article : ${item.title || item.link}`);
            let text = item.contentSnippet || item.content || '';
            if (text.length < 300 && item.link) {
                // Timeout court dédié à cette seule requête, pour qu'une
                // page lente ne consomme pas à elle seule tout le budget
                // de temps restant de la fonction.
                const guard = await assertPublicHttpUrl(item.link);
                if (!guard.ok) {
                    log(`    ⛔ Lien ignoré par sécurité (${guard.reason}) : ${item.link}`);
                } else {
                    const controller = new AbortController();
                    const abortTimer = setTimeout(() => controller.abort(), 8_000);
                    try {
                        const pageResponse = await fetch(item.link, { signal: controller.signal, headers: { 'User-Agent': FETCH_USER_AGENT } });
                        if (pageResponse.ok) {
                            text = await extractText(await pageResponse.arrayBuffer(), pageResponse.headers.get('content-type'), item.link);
                        }
                    } finally {
                        clearTimeout(abortTimer);
                    }
                }
            }
            if (text.trim().length < 100) {
                // Pas de contenu exploitable : on marque quand même l'item
                // comme traité pour ne pas retenter indéfiniment la même
                // page trop courte à chaque run.
                await persistHashIncrementally(databases, DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source, hashOf(item.link));
                continue;
            }

            const summary = await summarizeForKnowledge(`${item.title}\n\n${text}`, sourceName, ANTHROPIC_API_KEY);
            if (summary) {
                const created = await saveDraftKnowledge(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, source.connectorId, summary, ANTHROPIC_API_KEY, log);
                if (created) newEntries++;
            }
            // Persisté immédiatement, item par item — plus d'attente de
            // fin de boucle. (Aussi quand le résumé a été écarté comme doublon : inutile de le retenter.)
            await persistHashIncrementally(databases, DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source, hashOf(item.link));
        } catch (err) {
            log(`    Échec sur ${item.link} : ${err.message}`);
            // On NE marque PAS l'item comme traité : un échec réseau
            // ponctuel doit permettre une nouvelle tentative au run suivant.
        }
    }

    return newEntries;
}

// --- Stratégie page unique (toute la page = un seul bloc de texte,
// retraitée seulement si son contenu a changé depuis la dernière
// vérification) ---
async function syncSinglePage(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, COLLECTION_CONNECTOR_SOURCES, source, sourceName, ANTHROPIC_API_KEY, log) {
    const guard = await assertPublicHttpUrl(source.url);
    if (!guard.ok) throw new Error(`Adresse de la source refusée par sécurité (${guard.reason})`);

    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 8_000);
    let response;
    try {
        response = await fetch(source.url, { signal: controller.signal, headers: { 'User-Agent': FETCH_USER_AGENT } });
    } finally {
        clearTimeout(abortTimer);
    }
    if (!response.ok) throw new Error(`Échec du téléchargement (${response.status})`);

    const text = await extractText(await response.arrayBuffer(), response.headers.get('content-type'), source.url);
    if (text.trim().length < 200) return 0;

    const contentHash = hashOf(text);
    const alreadyProcessed = new Set(source.processedItemHashes || []);
    if (alreadyProcessed.has(contentHash)) {
        log('    Page inchangée depuis la dernière vérification.');
        return 0;
    }

    const summary = await summarizeForKnowledge(text, sourceName, ANTHROPIC_API_KEY);
    let newEntries = 0;
    if (summary) {
        const created = await saveDraftKnowledge(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, source.connectorId, summary, ANTHROPIC_API_KEY, log);
        if (created) newEntries = 1;
    }
    await databases.updateDocument(DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source.$id, {
        processedItemHashes: appendHashes(source.processedItemHashes, [contentHash]),
        lastSyncedAt: new Date().toISOString(),
    });

    return newEntries;
}

// --- Stratégie page de liste (gouv.bj, SGG, Cour constitutionnelle... des
// sites sans flux RSS, dont une page liste plusieurs documents distincts) ---
//
// Chaque élément listé est repéré via un sélecteur CSS fourni par le
// modérateur (source.listingSelector), puis visité et résumé
// INDIVIDUELLEMENT. Le document visé peut être une page HTML classique OU
// un PDF direct (SGG, Cour constitutionnelle publient presque uniquement
// des PDF) — extractText() gère les deux de façon transparente.
//
// Pourquoi un sélecteur manuel plutôt qu'une détection automatique : la
// structure d'une page de liste varie trop d'un site à l'autre pour qu'une
// règle unique fonctionne partout sans casser silencieusement. Un
// sélecteur réglé une fois par le modérateur (clic droit → Inspecter sur
// le site visé) est plus lent à mettre en place, mais fiable dans la
// durée.
async function syncListingPage(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, COLLECTION_CONNECTOR_SOURCES, source, sourceName, ANTHROPIC_API_KEY, log, timeIsUp) {
    const cheerio = await loadOptionalModule('cheerio');

    const sourceGuard = await assertPublicHttpUrl(source.url);
    if (!sourceGuard.ok) throw new Error(`Adresse de la source refusée par sécurité (${sourceGuard.reason})`);

    const listResponse = await fetch(source.url, { headers: { 'User-Agent': FETCH_USER_AGENT } });
    if (!listResponse.ok) throw new Error(`Échec du téléchargement de la page de liste (${listResponse.status})`);

    const $ = cheerio.load(await listResponse.text());
    const base = source.url;
    const links = new Set();
    $(source.listingSelector).each((_, el) => {
        // Tolérant à deux cas fréquents : le sélecteur pointe directement
        // sur un <a> (href présent sur l'élément lui-même), OU — le cas le
        // plus courant en pratique via "Inspecter" — sur la carte visuelle
        // qui ENTOURE le lien (une <div>, sans href propre). On cherche
        // alors le premier <a> à l'intérieur.
        const $el = $(el);
        const href = $el.attr('href') || $el.find('a').first().attr('href');
        if (!href) return;
        try {
            links.add(new URL(href, base).toString());
        } catch { /* lien malformé, ignoré */ }
    });
    log(`    ${links.size} lien(s) trouvé(s) avec le sélecteur "${source.listingSelector}".`);

    const alreadyProcessed = new Set(source.processedItemHashes || []);
    const newLinks = [...links]
        .filter((link) => !alreadyProcessed.has(hashOf(link)))
        .slice(0, MAX_ITEMS_PER_SOURCE_PER_RUN);

    let newEntries = 0;
    for (const link of newLinks) {
        if (timeIsUp()) {
            log(`    ⏱ Budget de temps atteint, documents restants reportés au prochain run.`);
            break;
        }
        try {
            log(`    Document : ${link}`);
            // Ce lien vient de la page elle-même (trouvé via le sélecteur du
            // modérateur), pas directement de sa configuration : on vérifie
            // qu'il reste sur le même site ET qu'il ne pointe pas vers une
            // adresse interne, avant de laisser le serveur aller le chercher.
            const linkGuard = await assertSafeDiscoveredLink(link, source.url);
            if (!linkGuard.ok) {
                log(`    ⛔ Lien ignoré par sécurité (${linkGuard.reason})`);
                await persistHashIncrementally(databases, DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source, hashOf(link));
                continue;
            }
            const controller = new AbortController();
            const abortTimer = setTimeout(() => controller.abort(), 12_000); // un peu plus large : un PDF peut être lourd
            let pageResponse;
            try {
                pageResponse = await fetch(link, { signal: controller.signal, headers: { 'User-Agent': FETCH_USER_AGENT } });
            } finally {
                clearTimeout(abortTimer);
            }
            if (!pageResponse.ok) {
                // Lien mort ou inaccessible : on le marque quand même comme
                // traité pour ne pas le retenter indéfiniment à chaque run.
                await persistHashIncrementally(databases, DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source, hashOf(link));
                continue;
            }
            const text = await extractText(await pageResponse.arrayBuffer(), pageResponse.headers.get('content-type'), link);
            if (text.trim().length < 100) {
                await persistHashIncrementally(databases, DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source, hashOf(link));
                continue;
            }

            const summary = await summarizeForKnowledge(text, sourceName, ANTHROPIC_API_KEY);
            if (summary) {
                const created = await saveDraftKnowledge(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, source.connectorId, summary, ANTHROPIC_API_KEY, log);
                if (created) newEntries++;
            }
            await persistHashIncrementally(databases, DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, source, hashOf(link));
        } catch (err) {
            log(`    Échec sur ${link} : ${err.message}`);
            // Pas marqué comme traité : un souci réseau ou un PDF illisible
            // mérite une nouvelle tentative au run suivant, pas un abandon
            // définitif — sauf si l'échec vient d'un module manquant, auquel
            // cas on le laisse remonter pour arrêter net ce site (voir plus bas).
            if (/introuvable au déploiement/.test(err.message)) throw err;
        }
    }

    return newEntries;
}

export default async ({ req, res, log, error }) => {
    log('🚀 Function démarrée.');
    knownNotesByConnector.clear(); // une exécution peut réutiliser le processus de la précédente : on repart de zéro

    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);

    const databases = new Databases(client);
    const DATABASE_ID = process.env.DATABASE_ID;
    const COLLECTION_VANESSA_CONNECTORS = process.env.COLLECTION_VANESSA_CONNECTORS;
    const COLLECTION_CONNECTOR_SOURCES = process.env.COLLECTION_CONNECTOR_SOURCES;
    const COLLECTION_VANESSA_KNOWLEDGE = process.env.COLLECTION_VANESSA_KNOWLEDGE;
    const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

    const startedAt = Date.now();
    const timeIsUp = () => Date.now() - startedAt > SOFT_TIME_BUDGET_MS;

    try {
        const connectorsResult = await databases.listDocuments(DATABASE_ID, COLLECTION_VANESSA_CONNECTORS, [Query.limit(100)]);
        const connectorNameById = new Map(connectorsResult.documents.map((c) => [c.$id, c.name]));

        const sourcesResult = await databases.listDocuments(DATABASE_ID, COLLECTION_CONNECTOR_SOURCES, [Query.limit(200)]);
        const sources = sourcesResult.documents.filter((s) => s.url && connectorNameById.has(s.connectorId));

        log(`${sources.length} site(s) à vérifier, répartis sur ${new Set(sources.map((s) => s.connectorId)).size} connecteur(s).`);

        let totalNewEntries = 0;
        let sourcesChecked = 0;

        for (const source of sources) {
            if (timeIsUp()) {
                log(`⏱ Budget de temps interne atteint (${SOFT_TIME_BUDGET_MS / 1000}s). ${sources.length - sourcesChecked} site(s) restant(s) seront traités au prochain run planifié.`);
                break;
            }

            const connectorName = connectorNameById.get(source.connectorId) || 'Connecteur';
            const sourceName = source.label ? `${connectorName} — ${source.label}` : connectorName;
            log(`Site : ${sourceName} — ${source.url}`);
            log(`  Stratégie : ${source.listingSelector ? `page de liste (sélecteur "${source.listingSelector}")` : 'RSS, puis repli page unique si besoin'}.`);

            let newEntries = 0;
            try {
                // Priorité explicite : un sélecteur de liste configuré par
                // le modérateur l'emporte toujours — c'est un choix
                // délibéré pour CE site précis, pas une détection à deviner.
                if (source.listingSelector) {
                    newEntries = await syncListingPage(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, COLLECTION_CONNECTOR_SOURCES, source, sourceName, ANTHROPIC_API_KEY, log, timeIsUp);
                } else {
                    try {
                        newEntries = await syncRss(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, COLLECTION_CONNECTOR_SOURCES, source, sourceName, ANTHROPIC_API_KEY, log, timeIsUp);
                    } catch {
                        log('    Pas un flux RSS valide, lecture en page unique...');
                        newEntries = await syncSinglePage(databases, DATABASE_ID, COLLECTION_VANESSA_KNOWLEDGE, COLLECTION_CONNECTOR_SOURCES, source, sourceName, ANTHROPIC_API_KEY, log);
                    }
                }
            } catch (err) {
                error(`  Erreur sur ${sourceName} : ${err.message}`);
            }

            totalNewEntries += newEntries;
            sourcesChecked++;
            log(`  -> ${newEntries} nouvelle(s) note(s) en attente de validation.`);
        }

        log(`Terminé. ${totalNewEntries} note(s) créée(s) au total (sur ${sourcesChecked}/${sources.length} site(s) traités), à valider dans /moderation.`);
        return res.json({ success: true, sourcesChecked, totalSources: sources.length, totalNewEntries });
    } catch (err) {
        error(err.message);
        return res.json({ success: false, error: err.message }, 500);
    }
};