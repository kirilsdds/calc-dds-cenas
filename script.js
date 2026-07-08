// Production Price Calculator Application Logic

document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const searchInput = document.getElementById('material-search');
    const searchResults = document.getElementById('search-results');
    const materialCard = document.getElementById('selected-material-card');
    const detailName = document.getElementById('detail-name');
    const detailGroupRow = document.getElementById('detail-group-row');
    const detailGroup = document.getElementById('detail-group');
    const detailSize = document.getElementById('detail-size');
    const detailPriceType = document.getElementById('detail-price-type');
    const detailSupplier = document.getElementById('detail-supplier');
    
    const inputWidth = document.getElementById('input-width');
    const inputHeight = document.getElementById('input-height');
    const inputQty = document.getElementById('input-qty');
    const inputPrintPrice = document.getElementById('input-print-price');
    const inputMarkup = document.getElementById('input-markup');
    const inputMarkupGroup = document.getElementById('input-markup-group');
    const inputCutPrice = document.getElementById('input-cut-price');
    
    const RAW_AREA_MARKUP = 45;
    
    const includeVatCheckbox = document.getElementById('include-vat');
    const calcMethodRadios = document.getElementsByName('calc-method');
    
    const summaryMaterialCost = document.getElementById('summary-material-cost');
    const summaryPrintCost = document.getElementById('summary-print-cost');
    const summaryCutCost = document.getElementById('summary-cut-cost');
    const summaryCutLabel = document.getElementById('summary-cut-label');
    const summarySubtotal = document.getElementById('summary-subtotal');
    const summarySubtotalRow = document.getElementById('summary-subtotal-row');
    const summaryVat = document.getElementById('summary-vat');
    const summaryTotal = document.getElementById('summary-total');
    const summaryTotalLabel = document.getElementById('summary-total-label');
    const breakdownText = document.getElementById('breakdown-text');
    
    const visualizerCard = document.getElementById('visualizer-card');
    const nestingEfficiency = document.getElementById('nesting-efficiency');
    const nestingInfo = document.getElementById('nesting-info');
    const nestingOptions = document.getElementById('nesting-options');
    const nestingCanvas = document.getElementById('nesting-canvas');
    const ctx = nestingCanvas.getContext('2d');

    // State Variables
    let selectedMaterial = null;
    let selectedPriceOption = null;
    let selectedMaterialId = null;
    let selectedVariants = [];
    let selectedDisplayName = '';
    let manualNestingVariantId = null;

    // Initialize after materials are loaded from database
    MaterialStore.ready.then(() => init()).catch((error) => {
        breakdownText.innerHTML = `<span style="color: var(--error)">${error.message}. Pārbaudiet, vai serveris darbojas.</span>`;
    });

    window.addEventListener('materials-updated', handleMaterialsUpdated);

    function handleMaterialsUpdated() {
        if (selectedMaterialId) {
            const updated = MaterialStore.getById(selectedMaterialId);
            if (updated) {
                selectedVariants = MaterialStore.getVariants(updated);
                selectedMaterial = updated;
                renderMaterialDetails();
            } else if (selectedVariants.length > 0 && selectedVariants[0].group_id) {
                const group = MaterialStore.getGroupById(selectedVariants[0].group_id);
                if (group?.variants?.length) {
                    selectedVariants = group.variants;
                    selectedMaterial = group.variants[0];
                    selectedMaterialId = selectedMaterial.id;
                    renderMaterialDetails();
                } else {
                    clearMaterialSelection();
                }
            } else {
                clearMaterialSelection();
            }
        }
        calculatePrice();
    }

    function clearMaterialSelection() {
        selectedMaterial = null;
        selectedPriceOption = null;
        selectedMaterialId = null;
        selectedVariants = [];
        selectedDisplayName = '';
        manualNestingVariantId = null;
        materialCard.classList.add('hidden');
        searchInput.value = '';
        resetPricingDisplay();
    }

    function init() {
        const items = MaterialStore.getSearchItems();
        const defaultItem = items.find(item =>
            item.name.toLowerCase().includes('komateks 1mm') ||
            item.name.toLowerCase().includes('komateks 1 mm')
        ) || items[0];

        if (defaultItem) {
            selectSearchItem(defaultItem);
            searchInput.value = defaultItem.name;
        }
        
        // Add event listeners
        searchInput.addEventListener('input', handleSearch);
        searchInput.addEventListener('focus', () => {
            if (searchResults.children.length > 0) {
                searchResults.classList.remove('hidden');
            }
        });
        
        // Hide dropdown on click outside
        document.addEventListener('click', (e) => {
            if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
                searchResults.classList.add('hidden');
            }
        });

        // Numeric Inputs and toggle events
        [inputWidth, inputHeight, inputQty, inputPrintPrice, inputMarkup, inputCutPrice].forEach(input => {
            input.addEventListener('input', () => {
                manualNestingVariantId = null;
                calculatePrice();
            });
        });
        
        includeVatCheckbox.addEventListener('change', calculatePrice);
        
        calcMethodRadios.forEach(radio => {
            radio.addEventListener('change', () => {
                updateCalcMethodUI();
                calculatePrice();
            });
        });

        updateCalcMethodUI();
    }

    function getCalcMethod() {
        let calcMethod = 'raw';
        calcMethodRadios.forEach(radio => {
            if (radio.checked) calcMethod = radio.value;
        });
        return calcMethod;
    }

    function updateCalcMethodUI() {
        const isNesting = getCalcMethod() === 'nesting';
        inputMarkup.disabled = isNesting;
        inputMarkupGroup.classList.toggle('disabled', isNesting);

        if (isNesting) {
            inputMarkup.value = 0;
            manualNestingVariantId = null;
        } else {
            inputMarkup.value = RAW_AREA_MARKUP;
        }
    }

    // Search Logic
    function handleSearch() {
        const query = searchInput.value.toLowerCase().trim();
        if (!query) {
            searchResults.classList.add('hidden');
            searchResults.innerHTML = '';
            return;
        }

        const matches = MaterialStore.getSearchItems().filter(item =>
            item.name.toLowerCase().includes(query) ||
            item.variants.some(v => v.name.toLowerCase().includes(query))
        );
        renderSearchResults(matches);
    }

    function renderSearchResults(matches) {
        searchResults.innerHTML = '';
        if (matches.length === 0) {
            const emptyItem = document.createElement('div');
            emptyItem.className = 'dropdown-item';
            emptyItem.textContent = 'Nav atrasts neviens materiāls';
            searchResults.appendChild(emptyItem);
            searchResults.classList.remove('hidden');
            return;
        }

        matches.forEach(item => {
            const itemEl = document.createElement('div');
            itemEl.className = 'dropdown-item';
            
            const title = document.createElement('div');
            title.className = 'dropdown-item-title';
            title.textContent = item.name;
            
            const meta = document.createElement('div');
            meta.className = 'dropdown-item-meta';

            const sizes = item.variants
                .filter(v => v.width_mm && v.height_mm)
                .map(v => `${v.width_mm}×${v.height_mm}`)
                .join(', ');
            const sizeLabel = sizes || 'Nezināms izmērs';
            const groupLabel = item.type === 'group' ? `${item.variants.length} izmēri` : sizeLabel;
            const price = MaterialStore.getPrimaryPrice(item.material);
            meta.textContent = `${groupLabel} | ${price.price_per_m2.toFixed(2)} €/m²`;
            
            itemEl.appendChild(title);
            itemEl.appendChild(meta);
            
            itemEl.addEventListener('click', () => {
                selectSearchItem(item);
                searchInput.value = item.name;
                searchResults.classList.add('hidden');
            });
            
            searchResults.appendChild(itemEl);
        });

        searchResults.classList.remove('hidden');
    }

    function selectSearchItem(item) {
        selectedVariants = item.variants || [];
        selectedMaterial = item.material || selectedVariants[0] || null;
        selectedMaterialId = selectedMaterial?.id || null;
        selectedDisplayName = item.name;
        manualNestingVariantId = null;
        selectedPriceOption = selectedMaterial ? MaterialStore.getPriceOption(selectedMaterial) : null;
        renderMaterialDetails();
        calculatePrice();
    }

    function renderMaterialDetails() {
        if (!selectedMaterial) return;

        materialCard.classList.remove('hidden');
        detailName.textContent = selectedDisplayName || selectedMaterial.name;

        const isGroup = Boolean(selectedMaterial.group_id);
        if (isGroup && selectedMaterial.group_name) {
            detailGroupRow.classList.remove('hidden');
            detailGroup.textContent = `${selectedMaterial.group_name} (${selectedVariants.length} izmēri)`;
        } else {
            detailGroupRow.classList.add('hidden');
        }

        const sizes = selectedVariants
            .filter(v => v.width_mm && v.height_mm)
            .map(v => `${v.width_mm}×${v.height_mm} mm`)
            .join(', ');
        detailSize.textContent = sizes || 'Nezināms';

        if (selectedPriceOption) {
            const unitText = selectedPriceOption.unit === 'm2' ? 'par m²' : 'par loksni';
            detailPriceType.textContent = `${selectedPriceOption.price_per_m2.toFixed(2)} €/m² (${unitText})`;
            detailSupplier.textContent = selectedPriceOption.provider;
        } else {
            detailPriceType.textContent = 'Nav cenas datu';
            detailSupplier.textContent = 'Nezināms';
        }
    }

    function selectMaterial(material) {
        selectSearchItem({
            type: material.group_id ? 'group' : 'material',
            name: material.group_name || material.name,
            material,
            variants: MaterialStore.getVariants(material)
        });
    }

    function evaluateNestingOptions(variants, width, height, qty, itemAreaM2) {
        const options = [];

        variants.forEach(variant => {
            if (!variant.width_mm || !variant.height_mm) return;

            const sheetW = variant.width_mm;
            const sheetH = variant.height_mm;
            const packResult = packSheet(sheetW, sheetH, width, height);
            const fitPerSheet = packResult.count;
            if (fitPerSheet === 0) return;

            const numSheets = Math.ceil(qty / fitPerSheet);
            const orderYield = ((qty * itemAreaM2) / (numSheets * variant.area_m2)) * 100;
            const priceOption = MaterialStore.getPriceOption(variant);
            const pricePerSheet = priceOption?.price_per_sheet || (priceOption?.price_per_m2 * variant.area_m2);
            const matCostBase = numSheets * pricePerSheet;

            options.push({
                variant,
                packResult,
                sheetW,
                sheetH,
                fitPerSheet,
                numSheets,
                orderYield,
                pricePerSheet,
                matCostBase,
                priceOption
            });
        });

        // Choose variant with MAX Yield (higher utilization / better fit).
        // Tie-break by lower base material cost.
        options.sort((a, b) => b.orderYield - a.orderYield || a.matCostBase - b.matCostBase);
        return options;
    }

    function renderNestingOptions(options, selectedOption) {
        if (options.length <= 1) {
            nestingOptions.classList.add('hidden');
            nestingOptions.innerHTML = '';
            return;
        }

        nestingOptions.classList.remove('hidden');
        nestingOptions.innerHTML = `
            <div class="nesting-options-title">Loksnes izmēru salīdzinājums — noklikšķiniet, lai mainītu priekšskatījumu</div>
            ${options.map(option => {
                const isSelected = option.variant.id === selectedOption.variant.id;
                return `
                    <button type="button" class="nesting-option ${isSelected ? 'selected' : ''}" data-variant-id="${option.variant.id}">
                        <span>${option.sheetW}×${option.sheetH} mm</span>
                        <span>Yield: ${option.orderYield.toFixed(1)}%</span>
                        <span>${option.numSheets} loksnes</span>
                        <span>${option.matCostBase.toFixed(2)} €</span>
                    </button>
                `;
            }).join('')}
        `;

        nestingOptions.querySelectorAll('.nesting-option').forEach(btn => {
            btn.addEventListener('click', () => {
                manualNestingVariantId = btn.dataset.variantId;
                calculatePrice();
            });
        });
    }

    // Packing/Nesting Algorithm
    function packSheet(sheetW, sheetH, itemW, itemH) {
        if (!sheetW || !sheetH || !itemW || !itemH) {
            return { count: 0, rects: [] };
        }
        
        // Grid 1: unrotated grid, fill remaining with rotated
        let cols1 = Math.floor(sheetW / itemW);
        let rows1 = Math.floor(sheetH / itemH);
        let rects1 = [];
        
        if (cols1 > 0 && rows1 > 0) {
            for (let r = 0; r < rows1; r++) {
                for (let c = 0; c < cols1; c++) {
                    rects1.push({
                        x: c * itemW,
                        y: r * itemH,
                        w: itemW,
                        h: itemH,
                        rotated: false
                    });
                }
            }
            // Fill right vertical stripe
            let remW1 = sheetW - cols1 * itemW;
            if (remW1 >= itemH) {
                let extraCols = Math.floor(remW1 / itemH);
                let extraRows = Math.floor(sheetH / itemW);
                for (let er = 0; er < extraRows; er++) {
                    for (let ec = 0; ec < extraCols; ec++) {
                        rects1.push({
                            x: cols1 * itemW + ec * itemH,
                            y: er * itemW,
                            w: itemH,
                            h: itemW,
                            rotated: true
                        });
                    }
                }
            }
            // Fill bottom horizontal stripe
            let remH1 = sheetH - rows1 * itemH;
            if (remH1 >= itemW) {
                let extraRows = Math.floor(remH1 / itemW);
                let extraCols = Math.floor(sheetW / itemH);
                for (let er = 0; er < extraRows; er++) {
                    for (let ec = 0; ec < extraCols; ec++) {
                        rects1.push({
                            x: ec * itemH,
                            y: rows1 * itemH + er * itemW,
                            w: itemH,
                            h: itemW,
                            rotated: true
                        });
                    }
                }
            }
        }

        // Grid 2: rotated grid, fill remaining with unrotated
        let cols2 = Math.floor(sheetW / itemH);
        let rows2 = Math.floor(sheetH / itemW);
        let rects2 = [];
        
        if (cols2 > 0 && rows2 > 0) {
            for (let r = 0; r < rows2; r++) {
                for (let c = 0; c < cols2; c++) {
                    rects2.push({
                        x: c * itemH,
                        y: r * itemW,
                        w: itemH,
                        h: itemW,
                        rotated: true
                    });
                }
            }
            // Fill right vertical stripe
            let remW2 = sheetW - cols2 * itemH;
            if (remW2 >= itemW) {
                let extraCols = Math.floor(remW2 / itemW);
                let extraRows = Math.floor(sheetH / itemH);
                for (let er = 0; er < extraRows; er++) {
                    for (let ec = 0; ec < extraCols; ec++) {
                        rects2.push({
                            x: cols2 * itemH + ec * itemW,
                            y: er * itemH,
                            w: itemW,
                            h: itemH,
                            rotated: false
                        });
                    }
                }
            }
            // Fill bottom horizontal stripe
            let remH2 = sheetH - rows2 * itemW;
            if (remH2 >= itemH) {
                let extraRows = Math.floor(remH2 / itemH);
                let extraCols = Math.floor(sheetW / itemW);
                for (let er = 0; er < extraRows; er++) {
                    for (let ec = 0; ec < extraCols; ec++) {
                        rects2.push({
                            x: ec * itemW,
                            y: rows2 * itemW + er * itemH,
                            w: itemW,
                            h: itemH,
                            rotated: false
                        });
                    }
                }
            }
        }

        // Helper to prune overlaps and out-of-bounds
        function getValidRects(rects, sW, sH) {
            let valid = [];
            for (let r of rects) {
                if (r.x + r.w > sW || r.y + r.h > sH) continue;
                let overlap = false;
                for (let v of valid) {
                    if (r.x < v.x + v.w && r.x + r.w > v.x &&
                        r.y < v.y + v.h && r.y + r.h > v.y) {
                        overlap = true;
                        break;
                    }
                }
                if (!overlap) valid.push(r);
            }
            return valid;
        }

        let valid1 = getValidRects(rects1, sheetW, sheetH);
        let valid2 = getValidRects(rects2, sheetW, sheetH);

        return valid1.length >= valid2.length 
            ? { count: valid1.length, rects: valid1 }
            : { count: valid2.length, rects: valid2 };
    }

    // Main Calculation Logic
    function calculatePrice() {
        if (!selectedMaterial || !selectedPriceOption) {
            resetPricingDisplay();
            return;
        }

        const width = parseFloat(inputWidth.value) || 0;
        const height = parseFloat(inputHeight.value) || 0;
        const qty = parseInt(inputQty.value) || 0;
        const printPricePerM2 = parseFloat(inputPrintPrice.value) || 0;
        const cutPricePerM = parseFloat(inputCutPrice.value) || 0;
        const includeVat = includeVatCheckbox.checked;
        const calcMethod = getCalcMethod();
        const markupPct = calcMethod === 'nesting'
            ? 0
            : (parseFloat(inputMarkup.value) || RAW_AREA_MARKUP);

        if (width <= 0 || height <= 0 || qty <= 0) {
            resetPricingDisplay();
            return;
        }

        const itemAreaM2 = (width * height) / 1000000.0;
        const totalAreaM2 = itemAreaM2 * qty;

        // Perimeter and cutting length calculation
        // Perimeter of 1 piece in meters: 2 * (W + H) / 1000
        const itemPerimeterM = (2 * (width + height)) / 1000.0;
        const totalCutLengthM = itemPerimeterM * qty;
        const totalCutCost = totalCutLengthM * cutPricePerM;

        let matCost = 0;
        let printCost = totalAreaM2 * printPricePerM2;
        let breakdownHTML = '';

        const hasSheet = selectedVariants.some(v => v.width_mm && v.height_mm);
        
        if (calcMethod === 'nesting' && hasSheet) {
            const nestingOptionsList = evaluateNestingOptions(
                selectedVariants.length ? selectedVariants : [selectedMaterial],
                width,
                height,
                qty,
                itemAreaM2
            );

            if (nestingOptionsList.length === 0) {
                resetPricingDisplay();
                breakdownText.innerHTML = `<span style="color: var(--error)">Kļūda: Detaļas izmērs (${width}x${height} mm) nepasūtāms nevienā pieejamajā loksnes izmērā!</span>`;
                visualizerCard.classList.add('hidden');
                nestingOptions.classList.add('hidden');
                return;
            }

            const defaultOption = nestingOptionsList[0];
            const manualOption = manualNestingVariantId
                ? nestingOptionsList.find(o => o.variant.id === manualNestingVariantId)
                : null;
            const activeOption = manualOption || defaultOption;
            const isManualSelection = Boolean(manualOption);

            const sheetMaterial = activeOption.variant;
            const sheetW = activeOption.sheetW;
            const sheetH = activeOption.sheetH;
            const packResult = activeOption.packResult;
            const fitPerSheet = activeOption.fitPerSheet;
            const numSheets = activeOption.numSheets;
            const efficiency = activeOption.orderYield;
            const pricePerSheet = activeOption.pricePerSheet;
            const matCostBase = activeOption.matCostBase;
            matCost = matCostBase;

            visualizerCard.classList.remove('hidden');
            nestingEfficiency.textContent = `Yield: ${efficiency.toFixed(1)}%`;
            const selectionLabel = isManualSelection ? 'manuāli izvēlēts' : 'maksimālais Yield';
            nestingInfo.textContent = `Izvēlēta loksne: ${sheetW}x${sheetH} mm (${selectionLabel}) | Vienā loksnē: ${fitPerSheet} gab | Kopā: ${numSheets} loksnes`;
            renderNestingOptions(nestingOptionsList, activeOption);
            drawNesting(sheetW, sheetH, width, height, packResult.rects, qty % fitPerSheet || fitPerSheet);

            const groupNote = selectedVariants.length > 1
                ? `• Salīgoti ${nestingOptionsList.length} loksnes izmēri${isManualSelection ? '' : ' — noklusējums: maksimālais Yield'}<br>`
                : '';

            breakdownHTML = `
                <strong>Loksnes Izklājuma Aprēķins:</strong><br>
                ${groupNote}• Izmantota loksne: ${sheetW}x${sheetH} mm (${sheetMaterial.name})<br>
                • bāzes cena: ${pricePerSheet.toFixed(2)} €/loksne (Kopā: ${matCostBase.toFixed(2)} €)<br>
                • Materiāla cena bez uzcenojuma: <strong>${matCost.toFixed(2)} €</strong><br>
                • Vienā loksnē ietilpst: ${fitPerSheet} gab (izmantošana: ${efficiency.toFixed(1)}%)<br>
                • Pavisam nepieciešamas: ${numSheets} loksnes<br>
                • Apdrukas platība: ${totalAreaM2.toFixed(3)} m² (cena: ${printCost.toFixed(2)} € bez PVN)<br>
                • Griešanas garums: ${itemPerimeterM.toFixed(3)} m/gab (Kopā uz ${qty} gab: ${totalCutLengthM.toFixed(1)} m)<br>
                • Griešanas cena: ${totalCutLengthM.toFixed(1)} m x ${cutPricePerM.toFixed(2)} €/m = <strong>${totalCutCost.toFixed(2)} €</strong>
            `;
        } else {
            // Raw area calculation or fallback if sheet size is missing
            visualizerCard.classList.add('hidden');
            
            const matCostBase = totalAreaM2 * selectedPriceOption.price_per_m2;
            matCost = matCostBase * (1 + markupPct / 100);

            breakdownHTML = `
                <strong>Tīrās Platības Aprēķins:</strong><br>
                • 1 gab platība: ${itemAreaM2.toFixed(4)} m²<br>
                • Kopējā platība (${qty} gab): ${totalAreaM2.toFixed(3)} m²<br>
                • Bāzes materiāla cena: ${matCostBase.toFixed(2)} € (${selectedPriceOption.price_per_m2.toFixed(2)} €/m²)<br>
                • Materiāla cena ar ${markupPct}% uzcenojumu: <strong>${matCost.toFixed(2)} €</strong><br>
                • Apdrukas kopsumma: ${totalAreaM2.toFixed(3)} m² x ${printPricePerM2.toFixed(2)} € = ${printCost.toFixed(2)} € bez PVN<br>
                • Griešanas garums: ${itemPerimeterM.toFixed(3)} m/gab (Kopā uz ${qty} gab: ${totalCutLengthM.toFixed(1)} m)<br>
                • Griešanas cena: ${totalCutLengthM.toFixed(1)} m x ${cutPricePerM.toFixed(2)} €/m = <strong>${totalCutCost.toFixed(2)} €</strong>
            `;

            if (calcMethod === 'nesting' && !hasSheet) {
                breakdownHTML = `<span style="color: var(--primary-cyan)">* Uzmanību: materiālam nav norādīti loksnes izmēri, tāpēc aprēķinam automātiski izmantota tīrā platība.</span><br><br>` + breakdownHTML;
            }
        }

        const subtotal = matCost + printCost + totalCutCost;
        const vatRate = 0.21;
        const vat = includeVat ? subtotal * vatRate : 0;
        const total = subtotal + vat;

        // Render pricing fields
        summaryMaterialCost.textContent = `${matCost.toFixed(2)} €`;
        summaryPrintCost.textContent = `${printCost.toFixed(2)} €`;
        summaryCutLabel.textContent = `Griešana (${totalCutLengthM.toFixed(1)} m)`;
        summaryCutCost.textContent = `${totalCutCost.toFixed(2)} €`;
        summarySubtotal.textContent = `${subtotal.toFixed(2)} €`;
        
        if (includeVat) {
            summarySubtotalRow.classList.remove('hidden');
            summaryVat.textContent = `${vat.toFixed(2)} €`;
            summaryVat.parentElement.classList.remove('hidden');
            summaryTotalLabel.textContent = 'Kopā ar PVN';
            summaryTotal.textContent = `${total.toFixed(2)} €`;
        } else {
            summarySubtotalRow.classList.add('hidden');
            summaryVat.parentElement.classList.add('hidden');
            summaryTotalLabel.textContent = 'Kopā';
            summaryTotal.textContent = `${subtotal.toFixed(2)} €`;
        }

        breakdownText.innerHTML = breakdownHTML;
    }

    function resetPricingDisplay() {
        summaryMaterialCost.textContent = '0.00 €';
        summaryPrintCost.textContent = '0.00 €';
        summaryCutLabel.textContent = 'Griešana (0.0 m)';
        summaryCutCost.textContent = '0.00 €';
        summarySubtotal.textContent = '0.00 €';
        summaryVat.textContent = '0.00 €';
        summaryTotal.textContent = '0.00 €';
        summaryTotalLabel.textContent = 'Kopā';
        summarySubtotalRow.classList.add('hidden');
        summaryVat.parentElement.classList.add('hidden');
        breakdownText.innerHTML = 'Ievadiet derīgus parametrus aprēķinam.';
        visualizerCard.classList.add('hidden');
        nestingOptions.classList.add('hidden');
        nestingOptions.innerHTML = '';
    }

    // Draw Nesting on Canvas
    function drawNesting(sheetW, sheetH, itemW, itemH, rects, activeCount) {
        // Set canvas resolution
        const container = nestingCanvas.parentElement;
        const containerW = container.clientWidth - 32;
        
        // Maintain sheet aspect ratio
        const aspectRatio = sheetH / sheetW;
        nestingCanvas.width = containerW;
        nestingCanvas.height = containerW * aspectRatio;
        
        const scale = nestingCanvas.width / sheetW;
        
        // Clear canvas
        ctx.clearRect(0, 0, nestingCanvas.width, nestingCanvas.height);
        
        // Draw Sheet Background
        ctx.fillStyle = '#101524';
        ctx.fillRect(0, 0, nestingCanvas.width, nestingCanvas.height);
        
        // Draw sheet borders
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, nestingCanvas.width, nestingCanvas.height);
        
        // Draw items
        rects.forEach((rect, idx) => {
            const rx = rect.x * scale;
            const ry = rect.y * scale;
            const rw = rect.w * scale;
            const rh = rect.h * scale;
            
            // Highlight used vs excess capacity in sheet
            // We highlight the copies that correspond to the actual order quantity
            if (idx < activeCount) {
                // Active copies
                ctx.fillStyle = 'rgba(59, 130, 246, 0.45)';
                ctx.strokeStyle = '#3b82f6';
                ctx.lineWidth = 1.5;
            } else {
                // Free slots on the sheet (excess yield)
                ctx.fillStyle = 'rgba(16, 185, 129, 0.1)';
                ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
                ctx.lineWidth = 1.2;
            }
            
            ctx.fillRect(rx, ry, rw, rh);
            ctx.strokeRect(rx, ry, rw, rh);
            
            // Draw item index text if big enough
            if (rw > 24 && rh > 14) {
                ctx.fillStyle = idx < activeCount ? '#93c5fd' : '#a7f3d0';
                ctx.font = '9px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const label = `#${idx + 1}` + (rect.rotated ? ' R' : '');
                ctx.fillText(label, rx + rw / 2, ry + rh / 2);
            }
        });
    }
});
