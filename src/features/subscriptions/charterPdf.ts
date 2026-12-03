// src/features/subscriptions/charterPdf.ts — Vanessa
// Génère la charte en PDF, complétée avec les informations du client et ses paiements.
// Appelé à chaque téléchargement : le document reflète toujours le dernier état des paiements.
import { jsPDF } from 'jspdf';
import { ASILLIA, formatDate, formatFcfa } from './config';
import { buildCharter, charterRef, CHARTER_VERSION } from './charter';
import type { SubscriptionView } from './subscriptionService';

// Les polices PDF standard ne connaissent pas certains signes typographiques : on les remplace.
const clean = (s: string) =>
    s
        .replace(/[\u2019\u2018]/g, "'")
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/\u2026/g, '...')
        .replace(/[\u202F\u00A0]/g, ' ')
        .replace(/\u2022/g, '-')
        .replace(/\u0153/g, 'oe')
        .replace(/\u0152/g, 'Oe');

const PAYMENT_LABEL: Record<string, string> = {
    approved: 'Confirmé', pending: 'En cours', declined: 'Refusé', canceled: 'Annulé', refunded: 'Remboursé', anomalie: 'À vérifier',
};
const STATUS_LABEL: Record<string, string> = {
    complete: 'COMPLÈTE', en_attente: 'EN ATTENTE', brouillon: 'NON CONFIRMÉE', annulee: 'ANNULÉE',
};

export function buildCharterPdf(sub: SubscriptionView): { blob: Blob; fileName: string } {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, M = 18, TEXT_W = W - 2 * M;
    let y = M;

    const ensure = (h: number) => { if (y + h > H - 20) { doc.addPage(); y = M; } };
    const write = (text: string, opts: { size?: number; bold?: boolean; gap?: number; indent?: number; color?: number } = {}) => {
        const { size = 10, bold = false, gap = 1.6, indent = 0, color = 30 } = opts;
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(size);
        doc.setTextColor(color);
        const lines = doc.splitTextToSize(clean(text), TEXT_W - indent) as string[];
        const lh = size * 0.42;
        for (const line of lines) { ensure(lh); doc.text(line, M + indent, y); y += lh; }
        y += gap;
    };

    // ── En-tête ──
    write('CHARTE DE PARTENARIAT PUBLICITAIRE', { size: 16, bold: true, gap: 1 });
    write('ASILLIA - Vanessa, assistante virtuelle béninoise', { size: 10, color: 90, gap: 4 });
    write(`Référence : ${charterRef(sub)}   |   Version du modèle : ${CHARTER_VERSION}`, { size: 9, color: 90, gap: 0.5 });
    write(`Mise à jour le ${formatDate(new Date().toISOString())}   |   Souscription : ${STATUS_LABEL[sub.status] || sub.status}`, { size: 9, color: 90, gap: 1 });
    write(`Payé : ${formatFcfa(sub.paidAmount)} sur ${formatFcfa(sub.price)}${sub.remaining > 0 ? `   |   Reste à payer : ${formatFcfa(sub.remaining)}` : ''}`, { size: 9, bold: true, color: 30, gap: 3 });
    doc.setDrawColor(200);
    doc.line(M, y, W - M, y);
    y += 5;

    // ── Articles ──
    for (const s of buildCharter(sub)) {
        ensure(14);
        write(s.title, { size: 11, bold: true, gap: 1.2 });
        for (const p of s.paragraphs) write(p, { size: 10, gap: 1.6, indent: p.startsWith('•') ? 3 : 0 });
        y += 1.5;
    }

    // ── Annexe : paiements ──
    ensure(30);
    write('Annexe - Situation des paiements', { size: 11, bold: true, gap: 2 });
    const colX = [M, M + 38, M + 90, M + 130];
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(30);
    ['Date', 'Montant', 'Moyen', 'État'].forEach((t, i) => doc.text(t, colX[i], y));
    y += 5;
    doc.setFont('helvetica', 'normal');
    const rows = [...sub.payments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (rows.length === 0) { doc.text('Aucun paiement enregistré.', M, y); y += 5; }
    for (const p of rows) {
        ensure(6);
        doc.text(clean(formatDate(p.approvedAt || p.createdAt)), colX[0], y);
        doc.text(clean(formatFcfa(p.amount)), colX[1], y);
        doc.text(clean(p.method || '-'), colX[2], y);
        doc.text(clean(PAYMENT_LABEL[p.status] || p.status), colX[3], y);
        y += 5;
    }
    ensure(14);
    y += 2;
    write(`Total confirmé : ${formatFcfa(sub.paidAmount)}   |   Prix de l'offre : ${formatFcfa(sub.price)}   |   Solde : ${formatFcfa(sub.remaining)}`, { size: 9, bold: true });
    y += 4;

    // ── Signatures ──
    ensure(70);
    write('Signatures', { size: 11, bold: true, gap: 2 });
    write(`Fait à ......................................., le ......../......../..........`, { size: 10, gap: 6 });
    const boxTop = y;
    const boxW = (TEXT_W - 8) / 2;
    const boxH = 42;
    doc.setDrawColor(150);
    doc.rect(M, boxTop, boxW, boxH);
    doc.rect(M + boxW + 8, boxTop, boxW, boxH);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(30);
    doc.text('Pour le Client', M + 3, boxTop + 6);
    doc.text(`Pour ${ASILLIA.name} (le représentant)`, M + boxW + 11, boxTop + 6);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text(clean(sub.client.contactName), M + 3, boxTop + 11);
    doc.text(clean(sub.client.businessName), M + 3, boxTop + 16);
    doc.text(clean(sub.representative?.name || 'Représentant désigné'), M + boxW + 11, boxTop + 11);
    if (sub.representative?.email) doc.text(clean(sub.representative.email), M + boxW + 11, boxTop + 16);
    doc.setTextColor(120);
    doc.text('Signature :', M + 3, boxTop + 26);
    doc.text('Signature :', M + boxW + 11, boxTop + 26);
    y = boxTop + boxH + 6;
    write(`Renvoyer la charte signée à ${ASILLIA.contactEmail}.`, { size: 9, color: 90 });

    // ── Pied de page ──
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(130);
        doc.text(clean(`Charte ${charterRef(sub)} - ${sub.client.businessName}`), M, H - 10);
        doc.text(`Page ${i}/${pages}`, W - M, H - 10, { align: 'right' });
    }

    const safe = sub.client.businessName.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'client';
    return { blob: doc.output('blob'), fileName: `Charte-ASILLIA-${safe}.pdf` };
}

export function downloadCharter(sub: SubscriptionView) {
    const { blob, fileName } = buildCharterPdf(sub);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}