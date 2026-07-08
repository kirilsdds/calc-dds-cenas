import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStore } from '@netlify/blobs';

const STORE_KEY = 'database';
const __dirname = dirname(fileURLToPath(import.meta.url));
const SEED_PATH = join(__dirname, '../../sample/materials.json');

function now() {
    return new Date().toISOString();
}

function buildPrices(priceM2, priceSheet, provider) {
    return [{
        raw_part: `${priceM2.toFixed(2)} €/m²`,
        value: priceM2,
        unit: 'm2',
        provider,
        price_per_m2: priceM2,
        price_per_sheet: priceSheet
    }];
}

function rowToMaterial(material, groupName = null) {
    const priceM2 = material.price_per_m2 || 0;
    const priceSheet = material.price_per_sheet ?? null;
    const provider = material.provider || 'Unknown';

    return {
        id: material.id,
        group_id: material.group_id ?? null,
        group_name: groupName,
        name: material.name,
        width_mm: material.width_mm ?? null,
        height_mm: material.height_mm ?? null,
        area_m2: material.area_m2 ?? null,
        provider,
        price_per_m2: priceM2,
        price_per_sheet: priceSheet,
        price_raw: material.price_raw || '',
        prices: buildPrices(priceM2, priceSheet, provider)
    };
}

function primaryPriceFromSeed(item) {
    const prices = item.prices || [];
    if (!prices.length) {
        return { provider: 'Unknown', price_per_m2: 0, price_per_sheet: null };
    }
    const kviller = prices.find(p => p.provider === 'Kviller');
    const primary = kviller || prices[0];
    return {
        provider: primary.provider || 'Unknown',
        price_per_m2: primary.price_per_m2 || 0,
        price_per_sheet: primary.price_per_sheet ?? null
    };
}

export function normalizeMaterial(data) {
    const width = data.width_mm ? parseInt(data.width_mm, 10) : null;
    const height = data.height_mm ? parseInt(data.height_mm, 10) : null;
    const area = width && height
        ? Math.round((width * height) / 1_000_000 * 10000) / 10000
        : null;

    let priceM2 = parseFloat(data.price_per_m2);
    let priceSheet = data.price_per_sheet;
    if (Number.isNaN(priceM2)) priceM2 = 0;
    if (priceSheet === '' || priceSheet === undefined) priceSheet = null;
    else if (priceSheet !== null) priceSheet = parseFloat(priceSheet);

    if (area) {
        if (priceSheet === null && priceM2 > 0) {
            priceSheet = Math.round(priceM2 * area * 100) / 100;
        } else if (priceM2 === 0 && priceSheet > 0) {
            priceM2 = Math.round((priceSheet / area) * 100) / 100;
        }
    }

    const provider = (data.provider || '').trim() || 'Unknown';
    const name = (data.name || '').trim();
    const priceRaw = area && priceSheet !== null
        ? `${priceM2.toFixed(2)} €/m² / ${priceSheet.toFixed(2)} €/loksne`
        : `${priceM2.toFixed(2)} €/m²`;

    return {
        id: data.id || crypto.randomUUID(),
        group_id: data.group_id || null,
        name,
        width_mm: width,
        height_mm: height,
        area_m2: area,
        provider,
        price_per_m2: priceM2,
        price_per_sheet: priceSheet,
        price_raw: priceRaw,
        created_at: data.created_at || now(),
        updated_at: now()
    };
}

async function blobStore() {
    return getStore('prices');
}

async function loadRaw() {
    const store = await blobStore();
    const data = await store.get(STORE_KEY, { type: 'json' });
    return data || { materials: [], groups: [] };
}

async function saveRaw(data) {
    const store = await blobStore();
    await store.setJSON(STORE_KEY, data);
}

function groupNameById(groups, groupId) {
    if (!groupId) return null;
    return groups.find(g => g.id === groupId)?.name || null;
}

function sortMaterials(materials, groups) {
    return [...materials].sort((a, b) => {
        const groupA = groupNameById(groups, a.group_id) || a.name;
        const groupB = groupNameById(groups, b.group_id) || b.name;
        const byGroup = groupA.localeCompare(groupB, 'lv', { sensitivity: 'base' });
        if (byGroup !== 0) return byGroup;
        return a.name.localeCompare(b.name, 'lv', { sensitivity: 'base' });
    });
}

function getGroupVariants(materials, groups, groupId) {
    return materials
        .filter(m => m.group_id === groupId)
        .sort((a, b) => {
            const areaDiff = (b.area_m2 || 0) - (a.area_m2 || 0);
            if (areaDiff !== 0) return areaDiff;
            return a.name.localeCompare(b.name, 'lv', { sensitivity: 'base' });
        })
        .map(m => rowToMaterial(m, groupNameById(groups, groupId)));
}

async function seedFromJson() {
    const seedItems = JSON.parse(readFileSync(SEED_PATH, 'utf8'));
    const groups = [];
    const materials = [];
    const groupCache = new Map();

    for (const item of seedItems) {
        const price = primaryPriceFromSeed(item);
        const groupName = (item.group_name || '').trim();
        let groupId = null;

        if (groupName) {
            if (!groupCache.has(groupName)) {
                const id = crypto.randomUUID();
                const timestamp = now();
                const group = { id, name: groupName, created_at: timestamp, updated_at: timestamp };
                groupCache.set(groupName, id);
                groups.push(group);
            }
            groupId = groupCache.get(groupName);
        }

        materials.push(normalizeMaterial({
            name: item.name,
            group_id: groupId,
            width_mm: item.width_mm,
            height_mm: item.height_mm,
            provider: price.provider,
            price_per_m2: price.price_per_m2,
            price_per_sheet: price.price_per_sheet
        }));
    }

    await saveRaw({ materials, groups });
    return materials.length;
}

export async function ensureSeeded() {
    const data = await loadRaw();
    if (!data.materials.length) {
        return seedFromJson();
    }
    return data.materials.length;
}

export async function listMaterials() {
    await ensureSeeded();
    const data = await loadRaw();
    return sortMaterials(data.materials, data.groups).map(m =>
        rowToMaterial(m, groupNameById(data.groups, m.group_id))
    );
}

export async function getMaterial(materialId) {
    await ensureSeeded();
    const data = await loadRaw();
    const material = data.materials.find(m => m.id === materialId);
    if (!material) return null;
    return rowToMaterial(material, groupNameById(data.groups, material.group_id));
}

export async function listGroups() {
    await ensureSeeded();
    const data = await loadRaw();
    return [...data.groups]
        .sort((a, b) => a.name.localeCompare(b.name, 'lv', { sensitivity: 'base' }))
        .map(group => {
            const variants = getGroupVariants(data.materials, data.groups, group.id);
            return {
                id: group.id,
                name: group.name,
                variant_count: variants.length,
                variants
            };
        });
}

export async function getGroup(groupId) {
    await ensureSeeded();
    const data = await loadRaw();
    const group = data.groups.find(g => g.id === groupId);
    if (!group) return null;
    const variants = getGroupVariants(data.materials, data.groups, groupId);
    return {
        id: group.id,
        name: group.name,
        variant_count: variants.length,
        variants
    };
}

export async function createGroup(payload) {
    const name = (payload.name || '').trim();
    if (!name) throw new Error('Group name is required');

    await ensureSeeded();
    const data = await loadRaw();
    const timestamp = now();
    const group = {
        id: crypto.randomUUID(),
        name,
        created_at: timestamp,
        updated_at: timestamp
    };
    data.groups.push(group);
    await saveRaw(data);
    return getGroup(group.id);
}

export async function updateGroup(groupId, payload) {
    const name = (payload.name || '').trim();
    if (!name) throw new Error('Group name is required');

    await ensureSeeded();
    const data = await loadRaw();
    const group = data.groups.find(g => g.id === groupId);
    if (!group) return null;
    group.name = name;
    group.updated_at = now();
    await saveRaw(data);
    return getGroup(groupId);
}

export async function deleteGroup(groupId) {
    await ensureSeeded();
    const data = await loadRaw();
    const index = data.groups.findIndex(g => g.id === groupId);
    if (index === -1) return false;
    data.groups.splice(index, 1);
    data.materials.forEach(m => {
        if (m.group_id === groupId) m.group_id = null;
    });
    await saveRaw(data);
    return true;
}

export async function createMaterial(payload) {
    if (!(payload.name || '').trim()) throw new Error('Name is required');

    await ensureSeeded();
    const data = await loadRaw();
    const material = normalizeMaterial(payload);
    data.materials.push(material);
    await saveRaw(data);
    return getMaterial(material.id);
}

export async function updateMaterial(materialId, payload) {
    await ensureSeeded();
    const data = await loadRaw();
    const existing = data.materials.find(m => m.id === materialId);
    if (!existing) return null;

    const material = normalizeMaterial({
        ...payload,
        id: materialId,
        created_at: existing.created_at
    });
    const index = data.materials.findIndex(m => m.id === materialId);
    data.materials[index] = material;
    await saveRaw(data);
    return getMaterial(materialId);
}

export async function deleteMaterial(materialId) {
    await ensureSeeded();
    const data = await loadRaw();
    const before = data.materials.length;
    data.materials = data.materials.filter(m => m.id !== materialId);
    if (data.materials.length === before) return false;
    await saveRaw(data);
    return true;
}
