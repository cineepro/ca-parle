import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicHttpUrl, isSameHost, assertSafeDiscoveredLink } from '../src/ssrfGuard.js';

test('assertPublicHttpUrl refuse les adresses privées/locales explicites (pas de DNS)', async () => {
    for (const url of [
        'http://127.0.0.1/',
        'http://169.254.169.254/latest/meta-data/',
        'http://10.0.0.5/secret',
        'http://192.168.1.1/',
        'http://[::1]/',
        'http://[fe80::1]/',
        'http://[fc00::1]/',
    ]) {
        const r = await assertPublicHttpUrl(url);
        assert.equal(r.ok, false, `devrait refuser ${url}`);
    }
});

test('assertPublicHttpUrl refuse les schémas non http(s)', async () => {
    const r = await assertPublicHttpUrl('file:///etc/passwd');
    assert.equal(r.ok, false);
});

test('assertPublicHttpUrl refuse une URL malformée', async () => {
    const r = await assertPublicHttpUrl('pas-une-url');
    assert.equal(r.ok, false);
});

test('assertPublicHttpUrl accepte une adresse IPv4 publique explicite', async () => {
    // 8.8.8.8 (Google DNS) : adresse publique connue, pas de dépendance réseau réelle ici
    // puisqu'aucune résolution DNS n'est nécessaire (c'est déjà une IP).
    const r = await assertPublicHttpUrl('http://8.8.8.8/');
    assert.equal(r.ok, true);
});

test('isSameHost compare uniquement le nom d\'hôte, insensible à la casse', () => {
    assert.equal(isSameHost('https://Exemple.bj/page', 'https://exemple.bj/liste'), true);
    assert.equal(isSameHost('https://autre.bj/page', 'https://exemple.bj/liste'), false);
    assert.equal(isSameHost('pas-une-url', 'https://exemple.bj/liste'), false);
});

test('assertSafeDiscoveredLink refuse un lien qui change de site même si l\'IP serait publique', async () => {
    const r = await assertSafeDiscoveredLink('http://8.8.8.8/', 'https://exemple.bj/liste');
    assert.equal(r.ok, false);
    assert.match(r.reason, /Lien hors du site suivi/);
});

test('assertSafeDiscoveredLink refuse un lien interne même sur le même hôte nominal', async () => {
    // Cas réaliste : un site qui publie par erreur (ou suite à une compromission)
    // un lien relatif/absolu vers une adresse interne connue.
    const r = await assertSafeDiscoveredLink('http://169.254.169.254/', 'http://169.254.169.254/liste');
    assert.equal(r.ok, false);
});
