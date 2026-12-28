import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReminderText, noteSummary, beninDayKey } from '../src/logic.js';

test('noteSummary : utilise le titre quand il y en a un', () => {
    assert.equal(noteSummary({ title: 'Facture SBEE', content: 'peu importe' }), 'Facture SBEE');
});

test('noteSummary : sinon le début du contenu, tronqué', () => {
    assert.equal(noteSummary({ title: '', content: 'x'.repeat(100) }), `${'x'.repeat(80)}…`);
});

test('buildReminderText : contient le résumé de la note', () => {
    const text = buildReminderText({ $id: 'n1', title: 'Payer le loyer', content: '', recurrence: 'aucune' });
    assert.match(text, /Payer le loyer/);
});

test('buildReminderText : même note → même gabarit (stable, pas aléatoire)', () => {
    const note = { $id: 'n42', title: 'Appeler maman', recurrence: 'aucune' };
    assert.equal(buildReminderText(note), buildReminderText(note));
});

test('buildReminderText : ajoute la checklist non cochée', () => {
    const text = buildReminderText({ $id: 'n2', title: 'Programme du jour', recurrence: 'aucune', itemsParsed: [{ text: 'Marché', done: true }, { text: 'Lessive', done: false }] });
    assert.match(text, /☐ Lessive/);
    assert.ok(!text.includes('☐ Marché'));
});

test('buildReminderText : rien de spécial si aucune case à cocher', () => {
    const text = buildReminderText({ $id: 'n3', title: 'Simple', recurrence: 'aucune', itemsParsed: [] });
    assert.ok(!text.includes('☐'));
});

test('beninDayKey : convertit bien en jour calendaire du Bénin (UTC+1)', () => {
    // 23h50 UTC le 15 = 00h50 le 16 à Cotonou.
    assert.equal(beninDayKey('2026-12-15T23:50:00.000Z'), '2026-12-16');
});
