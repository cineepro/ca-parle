// src/features/campaigns/campaignReportPdf.ts — Vanessa
// Rapport de campagne destiné au CLIENT, en PDF. Chiffres globaux uniquement : jamais d'identité ni de contenu de conversation.
import { jsPDF } from 'jspdf';
import { ASILLIA } from '@/features/subscriptions/config';
import type { ClientReport } from './campaignService';

// Les polices PDF standard ne connaissent pas certains signes typographiques : on les remplace.
const clean = (s: string) =>
    s.replace(/[\u2019\u2018]/g, "'").replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[\u202F\u00A0]/g, ' ')
        .replace(/\u2022/g, '-').replace(/\u0153/g, 'oe').replace(/\u0152/g, 'Oe').replace(/[^\x00-\xFF]/g, '');

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'client';

export function buildReportPdf(r: ClientReport): { blob: Blob; fileName: string } {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, M = 18, TEXT_W = W - 2 * M;
    let y = M;
    const ensure = (h: number) => { if (y + h > H - 20) { doc.addPage(); y = M; } };
    const write = (text: string, o: { size?: number; bold?: boolean; gap?: number; color?: number } = {}) => {
        const { size = 10, bold = false, gap = 1.6, color = 30 } = o;
        doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color);
        const lh = size * 0.42;
        for (const line of doc.splitTextToSize(clean(text), TEXT_W) as string[]) { ensure(lh); doc.text(line, M, y); y += lh; }
        y += gap;
    };

    write('RAPPORT DE CAMPAGNE', { size: 16, bold: true, gap: 1 });
    write('ASILLIA - Vanessa, assistante virtuelle béninoise', { size: 10, color: 90, gap: 4 });
    write(r.clientName || 'Client', { size: 13, bold: true, gap: 1 });
    write(`Offre ${r.offerLabel}   |   Du ${r.startDay} au ${r.endDay}`, { size: 10, color: 60, gap: 1 });
    write(r.statusLine, { size: 10, bold: true, color: r.provisional ? 150 : 30, gap: 1 });
    write(`Établi le ${r.generatedDay}`, { size: 9, color: 90, gap: 2 });
    doc.setDrawColor(200); doc.line(M, y, W - M, y); y += 6;

    write('Chiffres clés', { size: 12, bold: true, gap: 2 });
    for (const f of r.figures) {
        ensure(8);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(60);
        const labelLines = doc.splitTextToSize(clean(f.label), TEXT_W - 45) as string[];
        doc.text(labelLines, M, y);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(20);
        doc.text(clean(String(f.value)), W - M, y, { align: 'right' });
        y += Math.max(6.5, labelLines.length * 4.6);
        doc.setDrawColor(235); doc.line(M, y - 3.2, W - M, y - 3.2);
    }
    y += 4;

    if (r.posts.length > 0) {
        ensure(24);
        write('Publications dans l\'espace ragots', { size: 12, bold: true, gap: 2 });
        const colX = [M, M + 95, M + 125, M + 150];
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(30);
        ['Publication', 'Vues', 'Réactions', 'Commentaires'].forEach((t, i) => doc.text(clean(t), colX[i], y));
        y += 5;
        doc.setFont('helvetica', 'normal');
        for (const p of r.posts) {
            ensure(6);
            const title = clean(`${p.publishedDay} - ${p.title}`);
            doc.text((doc.splitTextToSize(title, 90) as string[])[0], colX[0], y);
            doc.text(String(p.views), colX[1], y); doc.text(String(p.reactions), colX[2], y); doc.text(String(p.comments), colX[3], y);
            y += 5;
        }
        y += 4;
    }

    ensure(30);
    write('Comment lire ces chiffres', { size: 11, bold: true, gap: 1.5 });
    for (const n of r.notes) write(`- ${n}`, { size: 9, color: 70, gap: 1.2 });
    y += 3;
    write(`Une question sur ce rapport ? ${ASILLIA.contactEmail}`, { size: 9, color: 90, gap: 0 });

    return { blob: doc.output('blob'), fileName: `rapport-vanessa-${slug(r.clientName)}-${new Date().toISOString().slice(0, 10)}.pdf` };
}
