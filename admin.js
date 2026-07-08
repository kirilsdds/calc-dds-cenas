// Admin panel for material management

document.addEventListener('DOMContentLoaded', () => {
    const navCalculator = document.getElementById('nav-calculator');
    const navAdmin = document.getElementById('nav-admin');
    const viewCalculator = document.getElementById('view-calculator');
    const viewAdmin = document.getElementById('view-admin');

    const adminSearch = document.getElementById('admin-search');
    const adminList = document.getElementById('admin-material-list');
    const adminForm = document.getElementById('admin-material-form');
    const adminFormTitle = document.getElementById('admin-form-title');
    const adminSaveStatus = document.getElementById('admin-save-status');
    const btnAddMaterial = document.getElementById('btn-add-material');
    const btnDeleteMaterial = document.getElementById('btn-delete-material');
    const btnResetDefaults = document.getElementById('btn-reset-defaults');
    const btnAddGroup = document.getElementById('btn-add-group');
    const adminGroup = document.getElementById('admin-group');
    const adminAreaDisplay = document.getElementById('admin-area-display');

    // Group administration elements
    const adminGroupSelect = document.getElementById('admin-group-select');
    const adminGroupVariants = document.getElementById('admin-group-variants');
    const adminGroupDetailsTitle = document.getElementById('admin-group-details-title');
    const adminGroupDetailsCount = document.getElementById('admin-group-details-count');
    const adminGroupEmptyState = document.getElementById('admin-group-empty-state');
    const adminGroupCandidateMaterial = document.getElementById('admin-group-candidate-material');
    const btnAddMaterialToGroup = document.getElementById('btn-add-material-to-group');
    const btnAddGroupInline = document.getElementById('btn-add-group-inline');

    const formFields = {
        name: document.getElementById('admin-name'),
        width: document.getElementById('admin-width'),
        height: document.getElementById('admin-height'),
        provider: document.getElementById('admin-provider'),
        priceM2: document.getElementById('admin-price-m2'),
        priceSheet: document.getElementById('admin-price-sheet')
    };

    let selectedId = null;
    let isNew = false;
    let saveTimer = null;
    let syncingPrices = false;
    let selectedGroupId = null;

    // View switching
    navCalculator.addEventListener('click', () => switchView('calculator'));
    navAdmin.addEventListener('click', () => switchView('admin'));

    function switchView(view) {
        const isCalc = view === 'calculator';
        viewCalculator.classList.toggle('hidden', !isCalc);
        viewAdmin.classList.toggle('hidden', isCalc);
        navCalculator.classList.toggle('active', isCalc);
        navAdmin.classList.toggle('active', !isCalc);
        if (!isCalc) {
            renderGroupOptions();
            renderMaterialList();
            renderGroupManager();
        }
    }

    function renderGroupOptions() {
        const current = adminGroup.value;
        adminGroup.innerHTML = '<option value="">— Bez grupas —</option>';
        MaterialStore.getGroups().forEach(group => {
            const option = document.createElement('option');
            option.value = group.id;
            option.textContent = `${group.name} (${group.variant_count})`;
            adminGroup.appendChild(option);
        });
        adminGroup.value = current;
    }

    // List rendering
    function renderMaterialList() {
        const query = adminSearch.value.toLowerCase().trim();
        const materials = MaterialStore.getAll().filter(m =>
            !query ||
            m.name.toLowerCase().includes(query) ||
            (m.group_name || '').toLowerCase().includes(query)
        );

        adminList.innerHTML = '';

        if (materials.length === 0) {
            adminList.innerHTML = '<div class="admin-list-empty">Nav atrasts neviens materiāls</div>';
            return;
        }

        materials.forEach(material => {
            const price = MaterialStore.getPrimaryPrice(material);
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'admin-list-item' + (material.id === selectedId ? ' active' : '');
            item.dataset.id = material.id;

            const sizeStr = material.width_mm
                ? `${material.width_mm}×${material.height_mm} mm`
                : '—';

            const groupLabel = material.group_name ? `Grupa: ${material.group_name} · ` : '';

            item.innerHTML = `
                <span class="admin-list-name">${escapeHtml(material.name)}</span>
                <span class="admin-list-meta">${groupLabel}${sizeStr} · ${price.price_per_m2.toFixed(2)} €/m² · ${price.price_per_sheet !== null ? price.price_per_sheet.toFixed(2) + ' €/loksne' : '—'}</span>
            `;

            item.addEventListener('click', () => selectMaterial(material.id));
            adminList.appendChild(item);
        });
    }

    function renderGroupManager() {
        if (!adminGroupSelect || !adminGroupVariants) return;

        const groups = MaterialStore.getGroups();

        adminGroupSelect.innerHTML = '';
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '— Nav grupas —';
        adminGroupSelect.appendChild(placeholder);

        groups.forEach(group => {
            const option = document.createElement('option');
            option.value = group.id;
            option.textContent = `${group.name} (${group.variant_count})`;
            adminGroupSelect.appendChild(option);
        });

        // Keep selection if possible; otherwise auto-select first group.
        if (selectedGroupId && groups.some(g => g.id === selectedGroupId)) {
            adminGroupSelect.value = selectedGroupId;
        } else {
            selectedGroupId = groups.length ? groups[0].id : null;
            adminGroupSelect.value = selectedGroupId || '';
        }

        adminGroupVariants.innerHTML = '';
        adminGroupDetailsTitle.textContent = '—';
        adminGroupDetailsCount.textContent = '';
        adminGroupEmptyState.classList.add('hidden');

        const group = selectedGroupId ? MaterialStore.getGroupById(selectedGroupId) : null;

        if (!group) {
            adminGroupCandidateMaterial.disabled = true;
            btnAddMaterialToGroup.disabled = true;
            adminGroupCandidateMaterial.innerHTML = '';
            return;
        }

        adminGroupDetailsTitle.textContent = group.name;
        adminGroupDetailsCount.textContent = `${group.variant_count} variants`;

        if (!group.variants || group.variants.length === 0) {
            adminGroupEmptyState.classList.remove('hidden');
        } else {
            adminGroupEmptyState.classList.add('hidden');
            group.variants.forEach(variant => {
                const price = MaterialStore.getPrimaryPrice(variant);
                const sizeStr = variant.width_mm && variant.height_mm
                    ? `${variant.width_mm}×${variant.height_mm} mm`
                    : '—';

                const sheetPart = price.price_per_sheet !== null
                    ? ` · ${price.price_per_sheet.toFixed(2)} €/loksne`
                    : '';

                const row = document.createElement('div');
                row.className = 'admin-group-variant-row';
                row.innerHTML = `
                    <div class="admin-group-variant-name">${escapeHtml(variant.name)}</div>
                    <div class="admin-group-variant-meta">${escapeHtml(sizeStr)} · ${price.price_per_m2.toFixed(2)} €/m²${sheetPart}</div>
                `;

                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'btn-danger btn-compact';
                removeBtn.textContent = 'Noņemt';
                removeBtn.addEventListener('click', () => removeMaterialFromGroup(variant.id));

                row.appendChild(removeBtn);
                adminGroupVariants.appendChild(row);
            });
        }

        // Candidate materials: anything that is NOT already in the selected group.
        const candidates = MaterialStore.getAll().filter(m => m.group_id !== selectedGroupId);
        adminGroupCandidateMaterial.innerHTML = '';

        const candPlaceholder = document.createElement('option');
        candPlaceholder.value = '';
        candPlaceholder.textContent = '—';
        adminGroupCandidateMaterial.appendChild(candPlaceholder);

        candidates.forEach(m => {
            const price = MaterialStore.getPrimaryPrice(m);
            const sizeStr = m.width_mm && m.height_mm ? `${m.width_mm}×${m.height_mm} mm` : '';
            const label = `${m.name}${sizeStr ? ` · ${sizeStr}` : ''} · ${price.price_per_m2.toFixed(2)} €/m²`;

            const option = document.createElement('option');
            option.value = m.id;
            option.textContent = label;
            adminGroupCandidateMaterial.appendChild(option);
        });

        adminGroupCandidateMaterial.disabled = candidates.length === 0;
        adminGroupCandidateMaterial.value = '';
        btnAddMaterialToGroup.disabled = !selectedGroupId || !adminGroupCandidateMaterial.value || candidates.length === 0;
    }

    async function updateMaterialGroup(materialId, newGroupId) {
        const material = MaterialStore.getById(materialId);
        if (!material) return;

        await MaterialStore.update(materialId, {
            group_id: newGroupId,
            name: material.name,
            width_mm: material.width_mm,
            height_mm: material.height_mm,
            provider: material.provider,
            price_per_m2: material.price_per_m2,
            price_per_sheet: material.price_per_sheet
        });
    }

    async function removeMaterialFromGroup(materialId) {
        if (!selectedGroupId) return;
        const material = MaterialStore.getById(materialId);
        if (!material) return;

        const groupName = MaterialStore.getGroupById(selectedGroupId)?.name || 'grupa';
        const msg = `Noņemt materiālu "${material.name}" no grupas "${groupName}"?`;
        if (!confirm(msg)) return;

        await updateMaterialGroup(materialId, null);
    }

    function selectMaterial(id) {
        selectedId = id;
        isNew = false;
        const material = MaterialStore.getById(id);
        if (!material) return;

        const price = MaterialStore.getPrimaryPrice(material);
        adminFormTitle.textContent = 'Rediģēt materiālu';
        formFields.name.value = material.name;
        adminGroup.value = material.group_id || '';
        formFields.width.value = material.width_mm || '';
        formFields.height.value = material.height_mm || '';
        formFields.provider.value = price.provider !== 'Unknown' ? price.provider : '';
        formFields.priceM2.value = price.price_per_m2 || '';
        formFields.priceSheet.value = price.price_per_sheet ?? '';
        updateAreaDisplay();
        btnDeleteMaterial.classList.remove('hidden');
        adminForm.classList.remove('hidden');
        renderMaterialList();
    }

    function startNewMaterial() {
        selectedId = null;
        isNew = true;
        adminFormTitle.textContent = 'Jauns materiāls';
        formFields.name.value = '';
        adminGroup.value = '';
        formFields.width.value = '';
        formFields.height.value = '';
        formFields.provider.value = '';
        formFields.priceM2.value = '';
        formFields.priceSheet.value = '';
        updateAreaDisplay();
        btnDeleteMaterial.classList.add('hidden');
        adminForm.classList.remove('hidden');
        formFields.name.focus();
        renderMaterialList();
    }

    function getFormData() {
        return {
            id: selectedId,
            group_id: adminGroup.value || null,
            name: formFields.name.value,
            width_mm: formFields.width.value,
            height_mm: formFields.height.value,
            provider: formFields.provider.value,
            price_per_m2: formFields.priceM2.value,
            price_per_sheet: formFields.priceSheet.value
        };
    }

    function updateAreaDisplay() {
        const w = parseInt(formFields.width.value, 10);
        const h = parseInt(formFields.height.value, 10);
        if (w > 0 && h > 0) {
            const area = Math.round((w * h) / 1000000 * 10000) / 10000;
            adminAreaDisplay.textContent = `${area} m²`;
        } else {
            adminAreaDisplay.textContent = '—';
        }
    }

    function syncPrices(changedField) {
        if (syncingPrices) return;
        syncingPrices = true;

        const w = parseInt(formFields.width.value, 10);
        const h = parseInt(formFields.height.value, 10);
        if (!(w > 0 && h > 0)) {
            syncingPrices = false;
            return;
        }

        const area = (w * h) / 1000000;

        if (changedField === 'm2') {
            const m2 = parseFloat(formFields.priceM2.value);
            if (!isNaN(m2)) {
                formFields.priceSheet.value = (Math.round(m2 * area * 100) / 100).toFixed(2);
            }
        } else if (changedField === 'sheet') {
            const sheet = parseFloat(formFields.priceSheet.value);
            if (!isNaN(sheet)) {
                formFields.priceM2.value = (Math.round((sheet / area) * 100) / 100).toFixed(2);
            }
        }

        syncingPrices = false;
    }

    function setSaveStatus(state) {
        adminSaveStatus.className = 'admin-save-status ' + state;
        if (state === 'saving') {
            adminSaveStatus.textContent = 'Saglabā...';
        } else if (state === 'saved') {
            adminSaveStatus.textContent = 'Saglabāts';
        } else if (state === 'error') {
            adminSaveStatus.textContent = 'Kļūda saglabājot';
        }
    }

    function autosave() {
        clearTimeout(saveTimer);
        setSaveStatus('saving');

        saveTimer = setTimeout(async () => {
            const data = getFormData();
            if (!data.name.trim()) {
                setSaveStatus('');
                return;
            }

            try {
                if (isNew) {
                    const material = await MaterialStore.add(data);
                    selectedId = material.id;
                    isNew = false;
                    btnDeleteMaterial.classList.remove('hidden');
                    adminFormTitle.textContent = 'Rediģēt materiālu';
                } else if (selectedId) {
                    await MaterialStore.update(selectedId, data);
                }
                setSaveStatus('saved');
                renderMaterialList();
            } catch {
                setSaveStatus('error');
            }
        }, 400);
    }

    // Event listeners
    adminSearch.addEventListener('input', renderMaterialList);
    btnAddMaterial.addEventListener('click', startNewMaterial);

    btnAddGroup.addEventListener('click', async () => {
        const name = prompt('Grupas nosaukums (piem. Komateks 5mm):');
        if (!name || !name.trim()) return;
        try {
            await MaterialStore.addGroup(name.trim());
            renderGroupOptions();
            const created = MaterialStore.getGroups().find(g => g.name.toLowerCase() === name.trim().toLowerCase());
            if (created) adminGroup.value = created.id;
            setSaveStatus('saved');
        } catch {
            setSaveStatus('error');
        }
    });

    adminGroup.addEventListener('change', autosave);

    btnDeleteMaterial.addEventListener('click', async () => {
        if (!selectedId) return;
        const material = MaterialStore.getById(selectedId);
        if (!material) return;
        if (!confirm(`Dzēst materiālu "${material.name}"?`)) return;

        try {
            await MaterialStore.delete(selectedId);
            selectedId = null;
            adminForm.classList.add('hidden');
            setSaveStatus('saved');
            renderMaterialList();
        } catch {
            setSaveStatus('error');
        }
    });

    btnResetDefaults.addEventListener('click', async () => {
        if (btnResetDefaults.disabled) return;
        if (!confirm('Atjaunot visus materiālus uz noklusējuma vērtībām? Visas izmaiņas tiks zaudētas.')) return;

        try {
            await MaterialStore.resetToDefaults();
            selectedId = null;
            adminForm.classList.add('hidden');
            setSaveStatus('saved');
            renderMaterialList();
        } catch {
            setSaveStatus('error');
        }
    });

    btnAddGroupInline?.addEventListener('click', async () => {
        const name = prompt('Grupas nosaukums (piem. Komateks 5mm):');
        if (!name || !name.trim()) return;
        try {
            await MaterialStore.addGroup(name.trim());
            setSaveStatus('saved');
        } catch {
            setSaveStatus('error');
        }
    });

    adminGroupSelect?.addEventListener('change', async () => {
        selectedGroupId = adminGroupSelect.value || null;
        // Re-render candidates/variants.
        renderGroupManager();
    });

    adminGroupCandidateMaterial?.addEventListener('change', () => {
        const canAdd = Boolean(selectedGroupId) && Boolean(adminGroupCandidateMaterial.value);
        btnAddMaterialToGroup.disabled = !canAdd;
    });

    btnAddMaterialToGroup?.addEventListener('click', async () => {
        if (!selectedGroupId) return;
        const materialId = adminGroupCandidateMaterial.value;
        if (!materialId) return;

        try {
            const material = MaterialStore.getById(materialId);
            if (!material) return;
            // Candidates list already excludes members of selected group,
            // but keep this as a safety check.
            if (material.group_id === selectedGroupId) return;

            await updateMaterialGroup(materialId, selectedGroupId);
            renderGroupManager();
            renderMaterialList();
        } catch {
            setSaveStatus('error');
        }
    });

    Object.values(formFields).forEach(field => {
        field.addEventListener('input', () => {
            updateAreaDisplay();
            autosave();
        });
    });

    formFields.priceM2.addEventListener('input', () => syncPrices('m2'));
    formFields.priceSheet.addEventListener('input', () => syncPrices('sheet'));
    formFields.width.addEventListener('input', () => {
        if (formFields.priceM2.value) syncPrices('m2');
        else if (formFields.priceSheet.value) syncPrices('sheet');
    });
    formFields.height.addEventListener('input', () => {
        if (formFields.priceM2.value) syncPrices('m2');
        else if (formFields.priceSheet.value) syncPrices('sheet');
    });

    window.addEventListener('materials-updated', () => {
        renderGroupOptions();
        renderMaterialList();
        renderGroupManager();
    });

    MaterialStore.ready.then(() => {
        renderGroupOptions();
        renderMaterialList();
        renderGroupManager();
    }).catch(() => {
        adminList.innerHTML = '<div class="admin-list-empty">Neizdevās ielādēt materiālus no datubāzes</div>';
    });

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
});
