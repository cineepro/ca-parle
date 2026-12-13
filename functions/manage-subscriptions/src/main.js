// functions/manage-subscriptions/src/main.js — Vanessa
// Souscriptions publicitaires ASILLIA, paiement FedaPay (dépôts uniquement, aucun retrait), suivi des commerciaux.
//
//   PUBLIC (aucun compte, "Execute access : Any") :
//     { action: 'affiliate_public', code }                         → nom + e-mail du représentant
//     { action: 'start_payment', offer, amount, affiliateCode, acceptCharter, client: {...} }
//     { action: 'get_subscription', id, token }                    → état, paiements, données de la charte
//     { action: 'pay_balance', id, token, amount }                 → nouveau versement
//   CONNECTÉ (tout utilisateur Vanessa) :
//     { action: 'affiliate_report' }                               → mon code, mes clients, mes commissions
//   CONSOLE (utilisateurs avec isModerator = true) :
//     { action: 'admin_list', includeDrafts? }                     → toutes les souscriptions + totaux
//     { action: 'admin_get', id }                                  → fiche complète (re-synchronisée avec FedaPay) + lien de suivi
//     { action: 'admin_update', id, charterStatus?, commissionStatus?, adminNote? }
//     { action: 'admin_set_cancelled', id, cancelled }             → annuler / réactiver une souscription
//     { action: 'admin_affiliates' }                               → commerciaux : clients, commissions à payer
//     { action: 'admin_pay_commissions', affiliateId }             → marque « payée » toutes les commissions acquises d'un commercial
//   WEBHOOK FedaPay : requête avec l'en-tête X-FEDAPAY-SIGNATURE (la Function se reconnaît toute seule).
//
// Principe de sécurité : on ne croit JAMAIS ce que dit le navigateur (montants) ni le contenu d'un webhook.
// Le statut d'un paiement est toujours relu auprès de l'API FedaPay avant d'être enregistré.
import { Client, Databases, Query, ID } from 'node-appwrite';
import { Resend } from 'resend';
import {
    OFFERS, CHARTER_VERSION, PENDING_LOCK_MINUTES, MAX_DRAFTS_PER_EMAIL_PER_HOUR,
    validateClient, checkAmount, statusFor, commissionFor, commissionStatusFor,
    generateCode, cleanCode, generateToken, safeEqual, mapFedapayStatus, verifyFedapaySignature,
    sumApproved, escapeHtml, splitName, minFirstPayment,
} from './logic.js';
import { resolveStartDate, validateDesiredStart } from './campaignDates.js';

class UserError extends Error {}
const action_for_log = (req) => { try { return (req.bodyJson ?? JSON.parse(req.body || '{}')).action || 'action ?'; } catch { return 'action ?'; } };

const nowIso = () => new Date().toISOString();
const minutesAgoIso = (m) => new Date(Date.now() - m * 60000).toISOString();

export default async ({ req, res, log, error }) => {
    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const DB = process.env.DATABASE_ID;
    const USERS = process.env.COLLECTION_USERS;
    const AFFILIATES = process.env.COLLECTION_SUB_AFFILIATES;
    const SUBS = process.env.COLLECTION_SUB_SUBSCRIPTIONS;
    const PAYS = process.env.COLLECTION_SUB_PAYMENTS;
    const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
    const FEDAPAY_BASE = process.env.FEDAPAY_ENV === 'live' ? 'https://api.fedapay.com/v1' : 'https://sandbox-api.fedapay.com/v1';
    const FROM = process.env.SUBSCRIPTION_FROM_EMAIL || process.env.FROM_EMAIL;
    const resend = process.env.RESEND_API_KEY && FROM ? new Resend(process.env.RESEND_API_KEY) : null;

    // ───────────── FedaPay ─────────────
    const fedapay = async (method, path, body) => {
        const r = await fetch(FEDAPAY_BASE + path, {
            method,
            headers: {
                Authorization: `Bearer ${process.env.FEDAPAY_SECRET_KEY}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: body ? JSON.stringify(body) : undefined,
        });
        const raw = await r.text();
        let json = {};
        try { json = JSON.parse(raw); } catch { /* réponse non JSON */ }
        if (!r.ok) throw new Error(`FedaPay ${method} ${path} → ${r.status} ${raw.slice(0, 300)}`);
        return json;
    };
    const pickTx = (j) => j['v1/transaction'] ?? j.transaction ?? j;

    // ───────────── Accès base ─────────────
    const listPayments = async (subscriptionId) =>
        (await databases.listDocuments(DB, PAYS, [Query.equal('subscriptionId', subscriptionId), Query.orderAsc('createdAt'), Query.limit(100)])).documents;

    /** Charge une souscription à partir de son identifiant ET de son jeton secret. */
    const loadSub = async (id, token) => {
        const bad = new UserError('Lien de souscription invalide.');
        if (!id || !token) throw bad;
        const sub = await databases.getDocument(DB, SUBS, String(id)).catch(() => null);
        if (!sub || !safeEqual(sub.accessToken, token)) throw bad;
        return sub;
    };

    const accessLink = (sub) => `${SITE_URL}/souscription/${sub.$id}?t=${sub.accessToken}`;

    // ───────────── E-mail (facultatif : sans Resend, rien n'est envoyé) ─────────────
    const mail = async (to, subject, html) => {
        if (!resend) return;
        try { await resend.emails.send({ from: FROM, to, subject, html }); } catch (e) { error(`mail: ${e.message}`); }
    };
    const mailReceipt = async (sub, amount) => {
        const rest = Math.max(0, sub.price - sub.paidAmount);
        const done = sub.status === 'complete';
        await mail(
            sub.email,
            done ? 'ASILLIA — souscription entièrement réglée' : 'ASILLIA — paiement reçu',
            `<p>Bonjour ${escapeHtml(sub.contactName)},</p>
             <p>Nous avons bien reçu <strong>${amount} FCFA</strong> pour l’offre « ${escapeHtml(OFFERS[sub.offer]?.label || sub.offer)} » (${escapeHtml(sub.businessName)}).</p>
             <p>${done ? 'Votre souscription est <strong>complète</strong>.' : `Il reste <strong>${rest} FCFA</strong> à régler pour que la souscription soit complète.`}</p>
             <p>Suivez votre souscription, téléchargez votre charte à jour, puis signez-la et renvoyez-la à seriquicinee@gmail.com :</p>
             <p><a href="${accessLink(sub)}">Ouvrir ma souscription</a></p>
             <p style="color:#666;font-size:12px">Gardez cet e-mail : ce lien est personnel.</p>`
        );
    };

    // ───────────── Synchronisation des paiements ─────────────
    /** Relit une transaction chez FedaPay et met à jour NOTRE paiement. Retourne true s'il vient d'être approuvé. */
    const syncPayment = async (payment) => {
        if (!payment.fedapayTransactionId) return false;
        const tx = pickTx(await fedapay('GET', `/transactions/${payment.fedapayTransactionId}`));
        let next = mapFedapayStatus(tx.status);
        // Anti-fraude : un paiement approuvé pour un autre montant n'est jamais compté.
        if (next === 'approved' && Number(tx.amount) !== payment.amount) {
            error(`Montant incohérent pour le paiement ${payment.$id}: FedaPay=${tx.amount}, attendu=${payment.amount}`);
            next = 'anomalie';
        }
        if (next === payment.status) return false;
        await databases.updateDocument(DB, PAYS, payment.$id, {
            status: next,
            method: String(tx.mode || tx.payment_method?.mode || '').slice(0, 40),
            approvedAt: next === 'approved' ? nowIso() : payment.approvedAt || '',
        });
        return next === 'approved' && payment.status !== 'approved';
    };

    /** Recalcule la souscription à partir de TOUS ses paiements confirmés (idempotent). */
    const recompute = async (subId) => {
        const sub = await databases.getDocument(DB, SUBS, subId);
        const payments = await listPayments(subId);
        const paid = sumApproved(payments);
        const status = statusFor({ price: sub.price, paid, current: sub.status });
        const commissionStatus = commissionStatusFor({ amount: sub.commissionAmount, status, current: sub.commissionStatus });
        return databases.updateDocument(DB, SUBS, subId, {
            paidAmount: paid,
            status,
            commissionStatus,
            completedAt: status === 'complete' ? sub.completedAt || nowIso() : '',
            updatedAt: nowIso(),
        });
    };

    /** Synchronise les paiements encore ouverts d'une souscription puis la recalcule. */
    const syncSubscription = async (subId) => {
        const payments = await listPayments(subId);
        const approvedNow = [];
        for (const p of payments.filter((x) => x.status === 'pending')) {
            try { if (await syncPayment(p)) approvedNow.push(p.amount); } catch (e) { error(`sync ${p.$id}: ${e.message}`); }
        }
        const sub = await recompute(subId);
        for (const amount of approvedNow) await mailReceipt(sub, amount);
        return sub;
    };

    // Date de démarrage effective (les anciennes souscriptions, sans le champ, sont calculées avec la même règle).
    const effectiveStart = (sub) => sub.startDate || resolveStartDate({ createdAt: sub.createdAt }).startDate;

    const view = async (sub) => {
        const payments = await listPayments(sub.$id);
        const paid = sumApproved(payments);
        const rep = sub.affiliateId
            ? { name: sub.affiliateName || '', email: sub.affiliateEmail || '' }
            : null;
        return {
            id: sub.$id,
            offer: sub.offer,
            offerLabel: OFFERS[sub.offer]?.label || sub.offer,
            price: sub.price,
            paidAmount: paid,
            remaining: Math.max(0, sub.price - paid),
            minFirstPayment: minFirstPayment(sub.price),
            status: sub.status,
            charterVersion: sub.charterVersion,
            charterStatus: sub.charterStatus || 'a_signer',
            createdAt: sub.createdAt,
            completedAt: sub.completedAt || '',
            startDate: effectiveStart(sub),
            representative: rep,
            client: {
                businessName: sub.businessName, contactName: sub.contactName, email: sub.email, phone: sub.phone,
                npi: sub.npi, ifu: sub.ifu || '', city: sub.city, address: sub.address || '', activity: sub.activity || '',
                products: sub.products, message: sub.message || '', website: sub.website || '', socials: sub.socials || '',
            },
            payments: payments.map((p) => ({
                id: p.$id, amount: p.amount, status: p.status, method: p.method || '', createdAt: p.createdAt, approvedAt: p.approvedAt || '',
            })),
        };
    };

    /** Ouvre un paiement FedaPay pour une souscription et renvoie son adresse de paiement. */
    const openPayment = async (sub, amount) => {
        const { firstname, lastname } = splitName(sub.contactName);
        const tx = pickTx(await fedapay('POST', '/transactions', {
            description: `ASILLIA - ${OFFERS[sub.offer].label} - ${sub.businessName}`.slice(0, 250),
            amount,
            currency: { iso: 'XOF' },
            callback_url: `${accessLink(sub)}&retour=1`,
            customer: { firstname, lastname, email: sub.email },
            custom_metadata: { subscriptionId: sub.$id },
        }));
        const token = await fedapay('POST', `/transactions/${tx.id}/token`);
        if (!token.url) throw new Error('FedaPay : adresse de paiement absente');
        const payment = await databases.createDocument(DB, PAYS, ID.unique(), {
            subscriptionId: sub.$id,
            amount,
            status: 'pending',
            fedapayTransactionId: String(tx.id),
            fedapayReference: String(tx.reference || '').slice(0, 60),
            method: '',
            createdAt: nowIso(),
            approvedAt: '',
        });
        return { paymentId: payment.$id, paymentUrl: token.url };
    };

    const requireConfigured = () => {
        if (!SUBS || !PAYS || !AFFILIATES || !process.env.FEDAPAY_SECRET_KEY || !SITE_URL) {
            throw new UserError('Les souscriptions ne sont pas encore activées.');
        }
    };

    // ───────────── 1. Webhook FedaPay ─────────────
    const signature = req.headers['x-fedapay-signature'];
    if (signature) {
        try {
            const raw = req.bodyText ?? req.bodyRaw ?? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));
            const secret = process.env.FEDAPAY_WEBHOOK_SECRET;
            // La signature est vérifiée pour information (journal), mais elle ne bloque pas : on ne se fie jamais au contenu du
            // webhook, on relit toujours la transaction auprès de l'API FedaPay (plus bas). Un faux webhook ne peut donc rien changer.
            if (secret && !verifyFedapaySignature(raw, signature, secret)) {
                error('Webhook FedaPay : signature non reconnue (traité quand même, la transaction est relue via l’API)');
            }
            const body = JSON.parse(raw || '{}');
            const txId = String(body.entity?.id ?? body.object?.id ?? body.id ?? '');
            if (!txId) return res.json({ ok: true });
            const found = await databases.listDocuments(DB, PAYS, [Query.equal('fedapayTransactionId', txId), Query.limit(1)]);
            const payment = found.documents[0];
            if (!payment) { log(`Webhook : transaction ${txId} inconnue`); return res.json({ ok: true }); }
            const approved = await syncPayment(payment);
            const sub = await recompute(payment.subscriptionId);
            if (approved) await mailReceipt(sub, payment.amount);
            return res.json({ ok: true });
        } catch (err) {
            error(`webhook: ${err.message}`);
            return res.json({ ok: false }, 500); // FedaPay réessaiera
        }
    }

    // ───────────── 2. Actions appelées par le site ─────────────
    try {
        const body = req.bodyJson ?? JSON.parse(req.body || '{}');
        const { action } = body;

        // ───────────── Console : actions réservées aux modérateurs ─────────────
        if (typeof action === 'string' && action.startsWith('admin_')) {
            const callerId = req.headers['x-appwrite-user-id'];
            if (!callerId) return res.json({ success: false, error: 'Connexion requise.' });
            const caller = await databases.getDocument(DB, USERS, callerId).catch(() => null);
            if (!caller || caller.isModerator !== true || caller.isBanned) {
                return res.json({ success: false, error: 'Action réservée aux modérateurs.' });
            }
            requireConfigured();

            const adminRow = (s) => ({
                id: s.$id, offer: s.offer, offerLabel: OFFERS[s.offer]?.label || s.offer, price: s.price, paidAmount: s.paidAmount,
                status: s.status, businessName: s.businessName, contactName: s.contactName, email: s.email, phone: s.phone,
                city: s.city, affiliateId: s.affiliateId || '', affiliateName: s.affiliateName || '', affiliateEmail: s.affiliateEmail || '',
                isRenewal: s.isRenewal === true, commissionAmount: s.commissionAmount || 0, commissionRate: s.commissionRate || 0,
                commissionStatus: s.commissionStatus || 'aucune', charterStatus: s.charterStatus || 'a_signer',
                adminNote: s.adminNote || '', createdAt: s.createdAt, completedAt: s.completedAt || '', startDate: effectiveStart(s),
            });
            const listAll = async (queries) => {
                const out = [];
                let cursor;
                for (let i = 0; i < 5; i++) { // 5 x 100 = 500 souscriptions maximum
                    const page = await databases.listDocuments(DB, SUBS, [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])]);
                    out.push(...page.documents);
                    if (page.documents.length < 100) break;
                    cursor = page.documents[page.documents.length - 1].$id;
                }
                return out;
            };

            if (action === 'admin_list') {
                const base = [Query.orderDesc('createdAt')];
                if (body.includeDrafts !== true) base.push(Query.notEqual('status', 'brouillon'));
                const docs = await listAll(base);
                const rows = docs.map(adminRow);
                const live = rows.filter((r) => r.status !== 'annulee' && r.status !== 'brouillon');
                const sum = (arr, f) => arr.reduce((n, r) => n + f(r), 0);
                return res.json({
                    success: true,
                    subscriptions: rows,
                    totals: {
                        count: live.length,
                        complete: live.filter((r) => r.status === 'complete').length,
                        pending: live.filter((r) => r.status === 'en_attente').length,
                        collected: sum(live, (r) => r.paidAmount),
                        outstanding: sum(live, (r) => Math.max(0, r.price - r.paidAmount)),
                        commissionsDue: sum(live.filter((r) => r.commissionStatus === 'acquise'), (r) => r.commissionAmount),
                        commissionsPending: sum(live.filter((r) => r.commissionStatus === 'en_attente'), (r) => r.commissionAmount),
                        commissionsPaid: sum(live.filter((r) => r.commissionStatus === 'payee'), (r) => r.commissionAmount),
                    },
                    truncated: docs.length >= 500,
                });
            }

            if (action === 'admin_get') {
                const loaded = await databases.getDocument(DB, SUBS, String(body.id || '')).catch(() => null);
                if (!loaded) throw new UserError('Souscription introuvable.');
                const fresh = await syncSubscription(loaded.$id);
                return res.json({
                    success: true,
                    subscription: { ...(await view(fresh)), adminNote: fresh.adminNote || '', commissionStatus: fresh.commissionStatus || 'aucune',
                        commissionAmount: fresh.commissionAmount || 0, commissionRate: fresh.commissionRate || 0, isRenewal: fresh.isRenewal === true,
                        affiliateId: fresh.affiliateId || '', accessLink: accessLink(fresh) },
                });
            }

            if (action === 'admin_update') {
                const sub = await databases.getDocument(DB, SUBS, String(body.id || '')).catch(() => null);
                if (!sub) throw new UserError('Souscription introuvable.');
                const patch = { updatedAt: nowIso() };
                if (body.charterStatus !== undefined) {
                    if (!['a_signer', 'client_signee', 'complete'].includes(body.charterStatus)) throw new UserError('Statut de charte invalide.');
                    patch.charterStatus = body.charterStatus;
                }
                if (body.commissionStatus !== undefined) {
                    // Seuls les passages acquise <-> payee sont manuels : « en attente » et « aucune » découlent du paiement.
                    if (!['acquise', 'payee'].includes(body.commissionStatus)) throw new UserError('Statut de commission invalide.');
                    if (sub.status !== 'complete') throw new UserError('La commission n’est due qu’une fois la souscription soldée.');
                    if (!(sub.commissionAmount > 0)) throw new UserError('Cette souscription n’a pas de commission.');
                    patch.commissionStatus = body.commissionStatus;
                    patch.commissionPaidAt = body.commissionStatus === 'payee' ? nowIso() : '';
                }
                if (body.adminNote !== undefined) patch.adminNote = String(body.adminNote).slice(0, 1000);
                await databases.updateDocument(DB, SUBS, sub.$id, patch);
                return res.json({ success: true });
            }

            if (action === 'admin_set_cancelled') {
                const sub = await databases.getDocument(DB, SUBS, String(body.id || '')).catch(() => null);
                if (!sub) throw new UserError('Souscription introuvable.');
                if (body.cancelled === true) {
                    await databases.updateDocument(DB, SUBS, sub.$id, {
                        status: 'annulee', updatedAt: nowIso(),
                        commissionStatus: sub.commissionStatus === 'payee' ? 'payee' : 'aucune',
                    });
                } else {
                    await databases.updateDocument(DB, SUBS, sub.$id, { status: 'brouillon', updatedAt: nowIso() });
                    await recompute(sub.$id); // retrouve le bon statut d'après les paiements confirmés
                    if (sub.commissionAmount > 0 && sub.commissionStatus === 'aucune') {
                        const again = await databases.getDocument(DB, SUBS, sub.$id);
                        await databases.updateDocument(DB, SUBS, sub.$id, {
                            commissionStatus: commissionStatusFor({ amount: sub.commissionAmount, status: again.status, current: 'aucune' }),
                        });
                    }
                }
                return res.json({ success: true });
            }

            if (action === 'admin_affiliates') {
                const docs = await listAll([Query.notEqual('status', 'brouillon'), Query.notEqual('affiliateId', ''), Query.orderDesc('createdAt')]);
                const byId = new Map();
                for (const s of docs) {
                    if (s.status === 'annulee') continue;
                    const a = byId.get(s.affiliateId) || {
                        affiliateId: s.affiliateId, name: s.affiliateName || '', email: s.affiliateEmail || '',
                        clients: 0, complete: 0, pending: 0, commissionPending: 0, commissionDue: 0, commissionPaid: 0,
                    };
                    a.clients += 1;
                    if (s.status === 'complete') a.complete += 1;
                    if (s.status === 'en_attente') a.pending += 1;
                    if (s.commissionStatus === 'en_attente') a.commissionPending += s.commissionAmount || 0;
                    if (s.commissionStatus === 'acquise') a.commissionDue += s.commissionAmount || 0;
                    if (s.commissionStatus === 'payee') a.commissionPaid += s.commissionAmount || 0;
                    byId.set(s.affiliateId, a);
                }
                const affiliates = [...byId.values()].sort((x, y) => y.commissionDue - x.commissionDue || y.clients - x.clients);
                return res.json({ success: true, affiliates });
            }

            if (action === 'admin_pay_commissions') {
                const affiliateId = String(body.affiliateId || '');
                if (!affiliateId) throw new UserError('Commercial manquant.');
                const due = await databases.listDocuments(DB, SUBS, [
                    Query.equal('affiliateId', affiliateId), Query.equal('commissionStatus', 'acquise'), Query.limit(100),
                ]);
                let total = 0;
                for (const s of due.documents) {
                    await databases.updateDocument(DB, SUBS, s.$id, { commissionStatus: 'payee', commissionPaidAt: nowIso(), updatedAt: nowIso() });
                    total += s.commissionAmount || 0;
                }
                return res.json({ success: true, count: due.documents.length, total, more: due.total > due.documents.length });
            }

            return res.json({ success: false, error: `Action inconnue : ${action}` });
        }

        // — Représentant (public) —
        if (action === 'affiliate_public') {
            const code = cleanCode(body.code);
            if (!code) throw new UserError('Lien commercial invalide.');
            const aff = (await databases.listDocuments(DB, AFFILIATES, [Query.equal('code', code), Query.limit(1)])).documents[0];
            const user = aff ? await databases.getDocument(DB, USERS, aff.userId).catch(() => null) : null;
            if (!user || user.isBanned) throw new UserError('Ce lien commercial n’est plus disponible.');
            return res.json({ success: true, representative: { name: user.name || '', email: user.email || '', code } });
        }

        // — Première souscription + premier paiement (public) —
        if (action === 'start_payment') {
            requireConfigured();
            const offer = String(body.offer || '');
            if (!OFFERS[offer]) throw new UserError('Offre inconnue.');
            if (body.acceptCharter !== true) throw new UserError('Tu dois accepter la charte pour continuer.');
            const v = validateClient(body.client);
            if (v.error) throw new UserError(v.error);
            const c = v.client;
            // Date de démarrage : fixée au 28/12 pour la campagne de lancement, choisie par le client ensuite (règle : campaignDates.js).
            const desiredStart = String(body.startDate ?? body.client?.startDate ?? '').trim();
            const startErr = validateDesiredStart(desiredStart, { createdAt: nowIso() });
            if (startErr) throw new UserError(startErr);
            const start = resolveStartDate({ desired: desiredStart, createdAt: nowIso() });
            const price = OFFERS[offer].price;
            const amount = Number(body.amount);
            const chk = checkAmount({ price, paid: 0, amount });
            if (chk.error) throw new UserError(chk.error);

            // Anti-spam : pas plus de quelques brouillons par heure et par adresse.
            const drafts = await databases.listDocuments(DB, SUBS, [
                Query.equal('email', c.email), Query.equal('status', 'brouillon'), Query.greaterThan('createdAt', minutesAgoIso(60)), Query.limit(1),
            ]);
            if (drafts.total >= MAX_DRAFTS_PER_EMAIL_PER_HOUR) throw new UserError('Trop de tentatives. Réessaie dans une heure.');

            // Renouvellement = ce client a déjà une souscription soldée.
            const previous = await databases.listDocuments(DB, SUBS, [
                Query.equal('email', c.email), Query.equal('status', 'complete'), Query.orderDesc('createdAt'), Query.limit(5),
            ]);
            const isRenewal = previous.total > 0;

            // Représentant : celui du lien utilisé ; sinon celui de la souscription précédente. Jamais le client lui-même.
            let aff = null;
            const code = cleanCode(body.affiliateCode);
            if (code) {
                const a = (await databases.listDocuments(DB, AFFILIATES, [Query.equal('code', code), Query.limit(1)])).documents[0];
                if (a) aff = await databases.getDocument(DB, USERS, a.userId).catch(() => null);
            } else if (isRenewal) {
                const prev = previous.documents.find((d) => d.affiliateId);
                if (prev) aff = await databases.getDocument(DB, USERS, prev.affiliateId).catch(() => null);
            }
            if (aff && (aff.isBanned || String(aff.email || '').toLowerCase() === c.email)) aff = null;

            const commission = aff ? commissionFor(offer, isRenewal) : { amount: 0, rate: 0 };
            const newSub = {
                ...c,
                offer,
                price,
                paidAmount: 0,
                status: 'brouillon',
                accessToken: generateToken(),
                affiliateId: aff?.$id || '',
                affiliateName: aff ? String(aff.name || '').slice(0, 100) : '',
                affiliateEmail: aff ? String(aff.email || '').slice(0, 254) : '',
                affiliateCode: aff ? code || '' : '',
                isRenewal,
                commissionAmount: commission.amount,
                commissionRate: commission.rate,
                commissionStatus: commission.amount > 0 ? 'en_attente' : 'aucune',
                charterVersion: CHARTER_VERSION,
                charterStatus: 'a_signer',
                acceptedAt: nowIso(),
                createdAt: nowIso(),
                updatedAt: nowIso(),
                completedAt: '',
            };
            // Sécurité : si le champ « startDate » n'existe pas encore dans la base (script setupSubscriptionStart.mjs pas encore lancé),
            // on enregistre quand même la souscription SANS ce champ plutôt que de bloquer un client qui veut payer.
            let sub;
            try {
                sub = await databases.createDocument(DB, SUBS, ID.unique(), { ...newSub, startDate: start.startDate });
            } catch (createErr) {
                if (!/startDate|unknown attribute|invalid document structure/i.test(String(createErr.message))) throw createErr;
                sub = await databases.createDocument(DB, SUBS, ID.unique(), newSub);
                error('startDate absent de la collection : souscription créée sans date de démarrage — lancer scripts/setupSubscriptionStart.mjs');
            }
            try {
                const { paymentUrl } = await openPayment(sub, amount);
                return res.json({ success: true, subscriptionId: sub.$id, accessToken: sub.accessToken, paymentUrl });
            } catch (e) {
                await databases.deleteDocument(DB, SUBS, sub.$id).catch(() => {});
                error(`start_payment: ${e.message}`);
                throw new UserError('Le paiement n’a pas pu être ouvert. Réessaie dans un instant.');
            }
        }

        // — Lecture d'une souscription (public, par lien secret) —
        if (action === 'get_subscription') {
            requireConfigured();
            const sub = await loadSub(body.id, body.token);
            const fresh = await syncSubscription(sub.$id);
            return res.json({ success: true, subscription: await view(fresh) });
        }

        // — Nouveau versement (public, par lien secret) —
        if (action === 'pay_balance') {
            requireConfigured();
            const loaded = await loadSub(body.id, body.token);
            if (loaded.status === 'annulee') throw new UserError('Cette souscription a été annulée.');
            const sub = await syncSubscription(loaded.$id);
            const payments = await listPayments(sub.$id);
            const since = minutesAgoIso(PENDING_LOCK_MINUTES);
            const reserved = payments.filter((p) => p.status === 'pending' && p.createdAt > since).reduce((n, p) => n + p.amount, 0);
            const amount = Number(body.amount);
            const chk = checkAmount({ price: sub.price, paid: sub.paidAmount, reserved, amount });
            if (chk.error) throw new UserError(chk.error);
            try {
                const { paymentUrl } = await openPayment(sub, amount);
                return res.json({ success: true, paymentUrl });
            } catch (e) {
                error(`pay_balance: ${e.message}`);
                throw new UserError('Le paiement n’a pas pu être ouvert. Réessaie dans un instant.');
            }
        }

        // — Espace du commercial (compte Vanessa) —
        if (action === 'affiliate_report') {
            const callerId = req.headers['x-appwrite-user-id'];
            if (!callerId) return res.json({ success: false, error: 'Connecte-toi pour voir ton suivi.' });
            if (!AFFILIATES || !SUBS) throw new UserError('Le suivi commercial n’est pas encore activé.');
            const caller = await databases.getDocument(DB, USERS, callerId);
            if (caller.isBanned) return res.json({ success: false, error: 'Compte suspendu.' });

            // Un code par utilisateur, créé à la première visite (l'identifiant du document = celui du compte).
            let aff = await databases.getDocument(DB, AFFILIATES, callerId).catch(() => null);
            if (!aff) {
                for (let i = 0; i < 5 && !aff; i++) {
                    const code = generateCode(8);
                    const clash = await databases.listDocuments(DB, AFFILIATES, [Query.equal('code', code), Query.limit(1)]);
                    if (clash.total === 0) {
                        aff = await databases.createDocument(DB, AFFILIATES, callerId, { userId: callerId, code, createdAt: nowIso() });
                    }
                }
                if (!aff) throw new UserError('Impossible de créer ton lien pour le moment.');
            }

            const subs = await databases.listDocuments(DB, SUBS, [
                Query.equal('affiliateId', callerId), Query.notEqual('status', 'brouillon'), Query.orderDesc('createdAt'), Query.limit(200),
            ]);
            // On ne renvoie au commercial que ce qui sert au suivi : jamais l'e-mail, le téléphone, le NPI ni l'IFU du client.
            const rows = subs.documents.map((s) => ({
                id: s.$id, businessName: s.businessName, city: s.city, offer: s.offer, offerLabel: OFFERS[s.offer]?.label || s.offer,
                price: s.price, paidAmount: s.paidAmount, status: s.status, isRenewal: s.isRenewal === true,
                commissionRate: s.commissionRate || 0, commissionAmount: s.commissionAmount || 0, commissionStatus: s.commissionStatus || 'aucune',
                createdAt: s.createdAt, completedAt: s.completedAt || '',
            }));
            const sumBy = (st) => rows.filter((r) => r.commissionStatus === st).reduce((n, r) => n + r.commissionAmount, 0);
            return res.json({
                success: true,
                code: aff.code,
                totals: {
                    clients: rows.length,
                    complete: rows.filter((r) => r.status === 'complete').length,
                    pending: rows.filter((r) => r.status === 'en_attente').length,
                    commissionPending: sumBy('en_attente'),
                    commissionAcquired: sumBy('acquise'),
                    commissionPaid: sumBy('payee'),
                },
                subscriptions: rows,
                truncated: subs.total > 200,
            });
        }

        return res.json({ success: false, error: `Action inconnue : ${action}` });
    } catch (err) {
        if (err instanceof UserError) return res.json({ success: false, error: err.message });
        error(`${action_for_log(req)} → ${err.stack || err.message}`);
        const detail = process.env.DEBUG_SUBSCRIPTIONS === 'true' ? ` [détail technique : ${err.message}]` : '';
        return res.json({ success: false, error: `Une erreur est survenue. Réessaie dans un instant.${detail}` });
    }
};