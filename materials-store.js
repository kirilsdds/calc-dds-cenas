// Materials data store backed by SQLite API

const MaterialStore = {
    materials: [],
    groups: [],
    ready: null,

    init() {
        this.ready = this._loadAll();
        return this.ready;
    },

    async _loadAll() {
        const [materialsRes, groupsRes] = await Promise.all([
            fetch('/api/materials'),
            fetch('/api/groups')
        ]);

        if (!materialsRes.ok || !groupsRes.ok) {
            throw new Error('Neizdevās ielādēt materiālus no datubāzes');
        }

        this.materials = await materialsRes.json();
        this.groups = await groupsRes.json();
        this._notify();
    },

    async _loadFromApi() {
        await this._loadAll();
    },

    getAll() {
        return this.materials;
    },

    getGroups() {
        return this.groups;
    },

    getById(id) {
        return this.materials.find(m => m.id === id) || null;
    },

    getGroupById(id) {
        return this.groups.find(g => g.id === id) || null;
    },

    getVariants(material) {
        if (!material?.group_id) {
            return material ? [material] : [];
        }
        const group = this.getGroupById(material.group_id);
        if (group?.variants?.length) {
            return group.variants;
        }
        return this.materials.filter(m => m.group_id === material.group_id);
    },

    getSearchItems() {
        const items = [];
        const seenGroups = new Set();

        this.groups.forEach(group => {
            if (!group.variants?.length) return;
            seenGroups.add(group.id);
            items.push({
                type: 'group',
                id: group.id,
                name: group.name,
                group,
                variants: group.variants,
                material: group.variants[0]
            });
        });

        this.materials.forEach(material => {
            if (material.group_id && seenGroups.has(material.group_id)) {
                return;
            }
            items.push({
                type: 'material',
                id: material.id,
                name: material.name,
                material,
                variants: [material]
            });
        });

        return items.sort((a, b) => a.name.localeCompare(b.name, 'lv'));
    },

    getPrimaryPrice(material) {
        if (!material.prices || material.prices.length === 0) {
            return {
                provider: material.provider || 'Unknown',
                price_per_m2: material.price_per_m2 || 0,
                price_per_sheet: material.price_per_sheet ?? null
            };
        }
        const kviller = material.prices.find(p => p.provider === 'Kviller');
        const primary = kviller || material.prices[0];
        return {
            provider: primary.provider || 'Unknown',
            price_per_m2: primary.price_per_m2 || 0,
            price_per_sheet: primary.price_per_sheet ?? null
        };
    },

    getPriceOption(material) {
        const primary = this.getPrimaryPrice(material);
        if (material.prices && material.prices.length > 0) {
            const kvillerOpt = material.prices.find(p => p.provider === 'Kviller');
            return kvillerOpt || material.prices[0];
        }
        if (primary.price_per_m2 > 0) {
            return {
                provider: primary.provider,
                price_per_m2: primary.price_per_m2,
                price_per_sheet: primary.price_per_sheet,
                unit: 'm2',
                value: primary.price_per_m2
            };
        }
        return null;
    },

    normalizeMaterial(data) {
        const width = parseInt(data.width_mm, 10) || null;
        const height = parseInt(data.height_mm, 10) || null;
        const area = width && height
            ? Math.round((width * height) / 1000000 * 10000) / 10000
            : null;

        let priceM2 = parseFloat(data.price_per_m2);
        let priceSheet = parseFloat(data.price_per_sheet);

        if (isNaN(priceM2)) priceM2 = 0;
        if (isNaN(priceSheet)) priceSheet = null;

        if (area) {
            if (priceSheet === null && priceM2 > 0) {
                priceSheet = Math.round(priceM2 * area * 100) / 100;
            } else if (priceM2 === 0 && priceSheet > 0) {
                priceM2 = Math.round((priceSheet / area) * 100) / 100;
            }
        }

        const provider = (data.provider || '').trim() || 'Unknown';
        const name = (data.name || '').trim();

        return {
            id: data.id,
            group_id: data.group_id || null,
            name,
            width_mm: width,
            height_mm: height,
            area_m2: area,
            provider,
            price_per_m2: priceM2,
            price_per_sheet: priceSheet,
            price_raw: area
                ? `${priceM2.toFixed(2)} €/m² / ${priceSheet !== null ? priceSheet.toFixed(2) : '—'} €/loksne`
                : `${priceM2.toFixed(2)} €/m²`,
            prices: [{
                raw_part: `${priceM2.toFixed(2)} €/m²`,
                value: priceM2,
                unit: 'm2',
                provider,
                price_per_m2: priceM2,
                price_per_sheet: priceSheet
            }]
        };
    },

    async add(data) {
        const payload = this.normalizeMaterial(data);
        delete payload.id;

        const response = await fetch('/api/materials', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error('Neizdevās pievienot materiālu');
        }

        const material = await response.json();
        await this._loadAll();
        return material;
    },

    async update(id, data) {
        const payload = this.normalizeMaterial({ ...data, id });
        const response = await fetch(`/api/materials/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error('Neizdevās atjaunināt materiālu');
        }

        const material = await response.json();
        await this._loadAll();
        return material;
    },

    async delete(id) {
        const response = await fetch(`/api/materials/${encodeURIComponent(id)}`, {
            method: 'DELETE'
        });

        if (!response.ok) {
            throw new Error('Neizdevās dzēst materiālu');
        }

        await this._loadAll();
        return true;
    },

    async addGroup(name) {
        const response = await fetch('/api/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        });

        if (!response.ok) {
            throw new Error('Neizdevās izveidot grupu');
        }

        const group = await response.json();
        await this._loadAll();
        return group;
    },

    async updateGroup(id, name) {
        const response = await fetch(`/api/groups/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        });

        if (!response.ok) {
            throw new Error('Neizdevās atjaunināt grupu');
        }

        const group = await response.json();
        await this._loadAll();
        return group;
    },

    async deleteGroup(id) {
        const response = await fetch(`/api/groups/${encodeURIComponent(id)}`, {
            method: 'DELETE'
        });

        if (!response.ok) {
            throw new Error('Neizdevās dzēst grupu');
        }

        await this._loadAll();
        return true;
    },

    async resetToDefaults() {
        const response = await fetch('/api/materials/reset', { method: 'POST' });
        if (!response.ok) {
            throw new Error('Neizdevās atjaunot noklusējuma datus');
        }
        await this._loadAll();
    },

    _notify() {
        window.dispatchEvent(new CustomEvent('materials-updated'));
    }
};

MaterialStore.init();
