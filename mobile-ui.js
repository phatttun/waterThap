/**
 * Mobile / iPhone UI Redesign Sync Helper
 * Syncs mobile dashboard title, date, rent goal progress bar, and low-stock alert dots
 * without modifying app.js.
 */
(function () {
  if (typeof WaterFlowApp === 'undefined') return;

  const proto = WaterFlowApp.prototype;
  const origUpdateShopBranding = proto.updateShopBranding;
  const origInitElements = proto.initElements;
  const origRenderDashboard = proto.renderDashboard;
  const origRenderStock = proto.renderStock;
  const origSwitchTab = proto.switchTab;

  // Cap displayed decimals to 2 places across unit costs and locale-formatted numbers
  proto.formatUnitCost = function (cost) {
    const n = Number(cost) || 0;
    return n.toFixed(2);
  };

  const origToLocaleString = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (locales, options) {
    if (options && typeof options === 'object') {
      const capped = Object.assign({}, options);
      if (capped.maximumFractionDigits === undefined || capped.maximumFractionDigits > 2) {
        capped.maximumFractionDigits = 2;
      }
      if (capped.minimumFractionDigits !== undefined && capped.minimumFractionDigits > 2) {
        capped.minimumFractionDigits = 2;
      }
      return origToLocaleString.call(this, locales, capped);
    }
    if (locales !== undefined) {
      return origToLocaleString.call(this, locales, { maximumFractionDigits: 2 });
    }
    return origToLocaleString.call(this, 'th-TH', { maximumFractionDigits: 2 });
  };

  proto.updateShopBranding = function () {
    origUpdateShopBranding.apply(this, arguments);
    const shopName = (this.data && this.data.shopSettings && this.data.shopSettings.name) || 'ร้านน้ำยายแต๊ป';
    const mobileDashTitle = document.getElementById('mobileDashShopTitle');
    if (mobileDashTitle) {
      mobileDashTitle.textContent = shopName;
    }
  };

  proto.initElements = function () {
    origInitElements.apply(this, arguments);
    const todayStr = this.formatDate(new Date());
    const mobileDashDateText = document.getElementById('mobileDashDateText');
    if (mobileDashDateText) {
      mobileDashDateText.textContent = `วันนี้ ${this.formatThaiDate(todayStr)}`;
    }
  };

  proto.renderDashboard = function () {
    origRenderDashboard.apply(this, arguments);
    const sidebarFill = document.getElementById('rentProgressBarSidebar');
    const progressBar = document.getElementById('rentProgressBar');
    const mobileRentBar = document.getElementById('mobileRentProgressBar');
    const mobileRentPct = document.getElementById('mobileRentProgressPct');

    const pctWidth = (progressBar && progressBar.style.width) || (sidebarFill && sidebarFill.style.width) || '0%';
    const numericPct = parseInt(pctWidth, 10) || 0;

    const vacBadge = document.getElementById('dashVacationMonthBadge');
    const isVacation = vacBadge && vacBadge.style.display !== 'none';
    const rentDisplay = document.getElementById('dashRentDisplay');
    const isZeroRent = rentDisplay && rentDisplay.textContent.trim() === '฿0';
    const isVacZero = isVacation && isZeroRent;

    const parseMoney = (el) => {
      if (!el) return 0;
      const num = parseFloat(String(el.textContent || '0').replace(/[^0-9.-]/g, ''));
      return Number.isFinite(num) ? num : 0;
    };
    const salesAmt = parseMoney(document.getElementById('dashTotalSales'));
    const matAmt = parseMoney(document.getElementById('dashMaterialExpense'));
    const rentAmt = parseMoney(rentDisplay);
    const currentGross = salesAmt - matAmt;
    const rawPct = rentAmt > 0 ? Math.max(0, Math.round((currentGross / rentAmt) * 100)) : numericPct;
    const barPct = `${Math.min(100, rawPct)}%`;
    const fmtMoney = (v) => (typeof this.formatCurrency === 'function')
      ? this.formatCurrency(v)
      : `฿${Math.round(v).toLocaleString()}`;

    if (mobileRentBar) {
      mobileRentBar.style.width = isVacZero ? '100%' : barPct;
    }
    if (sidebarFill) {
      sidebarFill.style.width = isVacZero ? '100%' : barPct;
    }
    if (mobileRentPct) {
      mobileRentPct.textContent = isVacZero ? 'ปิดเทอม ฿0' : `${rawPct}% คุ้มแล้ว`;
    }
    const sidebarCaption = document.querySelector('.rent-reminder-card .rent-caption');
    if (sidebarCaption && !isVacZero) {
      const surplusText = currentGross > rentAmt && rentAmt > 0
        ? ` (เกิน +${fmtMoney(currentGross - rentAmt)})`
        : '';
      sidebarCaption.textContent = `ตอนนี้ ${fmtMoney(currentGross)} / ${fmtMoney(rentAmt)} (${rawPct}%)${surplusText}`;
    }
  };

  proto.renderStock = function () {
    origRenderStock.apply(this, arguments);
    const stockLowCountBadge = document.getElementById('stockLowCountBadge');
    const hasLow = stockLowCountBadge && stockLowCountBadge.style.display !== 'none' && Number(stockLowCountBadge.textContent) > 0;
    const mobileBellBadge = document.getElementById('mobileBellBadge');
    if (mobileBellBadge) {
      mobileBellBadge.style.display = hasLow ? 'block' : 'none';
    }
    const mobileNavLowDot = document.getElementById('mobileNavLowDot');
    if (mobileNavLowDot) {
      mobileNavLowDot.style.display = hasLow ? 'block' : 'none';
    }
    enhanceStockLotBadges.call(this);
    sanitizeContainerDecimals('tab-stock');
  };

  function enhanceStockLotBadges() {
    const tbody = document.getElementById('stockTableBody');
    if (!tbody || !this.data || !Array.isArray(this.data.stockItems)) return;
    const itemMap = new Map(this.data.stockItems.map(it => [String(it.id), it]));

    tbody.querySelectorAll('tr').forEach(tr => {
      const qtyInp = tr.querySelector('.stock-qty-input');
      if (!qtyInp) return;
      const oc = qtyInp.getAttribute('onchange') || '';
      const m = oc.match(/setExactStockQty\('([^']+)'/);
      if (!m) return;
      const item = itemMap.get(m[1]);
      if (!item || !Array.isArray(item.lots)) return;

      const activeLots = item.lots.filter(l => (Number(l.qty) || 0) > 1e-6);
      if (activeLots.length <= 1) return;

      // Update ต้นทุน/หน่วย sub-label from "ล็อตเก่าสุด (N ล็อต)" to "ล็อต 1"
      const costCell = tr.querySelector('td:nth-child(5)');
      if (costCell) {
        costCell.querySelectorAll('.text-muted').forEach(el => {
          if (el.textContent && el.textContent.includes('ล็อตเก่าสุด')) {
            el.textContent = 'ล็อต 1';
          }
        });
      }

      // Find the innermost lot pills wrapper rendered by app.js (direct child span contains 'ล็อต 1 (ออกก่อน):')
      const lotContainer = Array.from(tr.querySelectorAll('td:nth-child(2) div')).find(div =>
        Array.from(div.children).some(ch => ch.tagName === 'SPAN' && ch.textContent.includes('ล็อต 1 (ออกก่อน):'))
      );
      if (!lotContainer) return;

      const unit = this.escapeHtml(item.unit || 'หน่วย');
      lotContainer.className = 'stk-lots-list';
      lotContainer.removeAttribute('style');
      lotContainer.innerHTML = activeLots.map((lot, idx) => {
        const isFirst = idx === 0;
        const qtyStr = parseFloat((Number(lot.qty) || 0).toFixed(2));
        const costStr = this.formatUnitCost(lot.unitCost);
        let datePart = '';
        if (lot.date) {
          const ymdStr = String(lot.date).substring(0, 10);
          const mDate = ymdStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          if (mDate) {
            const monthsShort = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
            const beShort = String(Number(mDate[1]) + 543).slice(-2);
            datePart = `${Number(mDate[3])} ${monthsShort[Number(mDate[2]) - 1] || ''} ${beShort}`;
          } else {
            datePart = this.formatThaiDate(lot.date);
          }
        }
        const supInfo = lot.supplier ? this.parseSupplier(lot.supplier) : null;
        const supText = supInfo ? this.escapeHtml(supInfo.name || lot.supplier) : '';
        const noteText = (lot.note && !lot.note.startsWith('รับเข้าจาก')) ? this.escapeHtml(lot.note) : '';

        const metaParts = [datePart, supText, noteText].filter(Boolean);
        const metaHtml = metaParts.length > 0
          ? `<span class="stk-lot-meta">${metaParts.join(' · ')}</span>`
          : '';

        return `
          <div class="stk-lot-row ${isFirst ? 'is-first' : ''}">
            <span class="stk-lot-dot" aria-hidden="true"></span>
            <span class="stk-lot-tag">${isFirst ? 'ล็อต 1 (ออกก่อน)' : `ล็อต ${idx + 1}`}</span>
            <span class="stk-lot-qty">${qtyStr} ${unit} <span class="stk-lot-sep">@</span> ฿${costStr}</span>
            ${metaHtml}
          </div>
        `;
      }).join('');
    });
  }

  function sanitizeContainerDecimals(containerId) {
    const root = document.getElementById(containerId);
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const re = /(^|[^\d.])(\d+\.\d{3,})(?![\d.])/g;
    let node;
    while ((node = walker.nextNode())) {
      const val = node.nodeValue;
      if (val && val.indexOf('.') !== -1 && re.test(val)) {
        re.lastIndex = 0;
        node.nodeValue = val.replace(re, (_, prefix, numStr) => {
          const rounded = parseFloat(Number(numStr).toFixed(2));
          return prefix + String(rounded);
        });
      }
    }
  }

  ['renderExpenses', 'renderStockHistory', 'renderLowStockAlertView', 'renderDashboard', 'renderTodaySales'].forEach((fnName) => {
    const origFn = proto[fnName];
    if (typeof origFn === 'function') {
      proto[fnName] = function () {
        const res = origFn.apply(this, arguments);
        const tabMap = {
          renderExpenses: 'tab-expenses',
          renderStockHistory: 'tab-stock-history',
          renderLowStockAlertView: 'tab-stock-low',
          renderDashboard: 'tab-dashboard',
          renderTodaySales: 'tab-today'
        };
        sanitizeContainerDecimals(tabMap[fnName]);
        if (fnName === 'renderExpenses') {
          document.querySelectorAll('#tab-expenses .text-muted').forEach(el => {
            if (el.textContent && el.textContent.trim() === 'ต้นทุนเฉลี่ย') {
              el.textContent = 'ต้นทุนล็อต 1 (FIFO)';
            }
          });
        }
        return res;
      };
    }
  });

  // FIFO Lot 1 sync for:
  // 1) Expense Group History Modal label ("ต้นทุนเฉลี่ย" -> "ต้นทุนล็อต 1 (FIFO)")
  // 2) Recipe Expense Picker ("เลือกจากบันทึกค่าใช้จ่าย & วัตถุดิบ") -> use active FIFO Lot 1 cost
  // 3) Recipe Ingredient row applySelectedExpense -> fill packPrice from FIFO Lot 1
  const findStockMatchForExp = (appInst, exp) => {
    if (!appInst || !exp || !appInst.data || !Array.isArray(appInst.data.stockItems)) return null;
    const normTitle = appInst.normalizeProductName(exp.title || '');
    const matched = appInst.data.stockItems.find(s => {
      if (!s || !s.name) return false;
      if (exp.stockItemId && String(s.id) === String(exp.stockItemId)) return true;
      return appInst.normalizeProductName(s.name) === normTitle;
    });
    if (!matched) return null;
    const activeLots = appInst.ensureStockLots(matched);
    return { stockItem: matched, activeLots, lot1: activeLots[0] || null };
  };

  const origOpenExpGroupHist = proto.openExpenseGroupHistoryModal;
  if (typeof origOpenExpGroupHist === 'function') {
    proto.openExpenseGroupHistoryModal = function () {
      const res = origOpenExpGroupHist.apply(this, arguments);
      document.querySelectorAll('#expenseGroupHistoryModal .egh-kpi-lbl').forEach(el => {
        if (el.textContent && el.textContent.includes('ต้นทุนเฉลี่ย')) {
          el.innerHTML = el.innerHTML.replace('ต้นทุนเฉลี่ย', 'ต้นทุนล็อต 1 (FIFO)');
        }
      });
      return res;
    };
  }

  const origRenderRecipePicker = proto.renderRecipeExpensePickerList;
  if (typeof origRenderRecipePicker === 'function') {
    proto.renderRecipeExpensePickerList = function () {
      const res = origRenderRecipePicker.apply(this, arguments);
      const listEl = document.getElementById('recipeExpensePickerList');
      if (!listEl) return res;

      listEl.querySelectorAll('[onclick*="selectRecipeExpenseFromPicker"]').forEach(card => {
        const oc = card.getAttribute('onclick') || '';
        const m = oc.match(/selectRecipeExpenseFromPicker\('([^']+)'\)/);
        if (!m) return;
        const expObj = (this.data.expenses || []).find(e => e && String(e.id) === m[1]);
        if (!expObj) return;
        const info = findStockMatchForExp(this, expObj);
        if (!info || !info.lot1) return;

        const { stockItem, activeLots, lot1 } = info;
        const unit = stockItem.unit || expObj.packUnit || 'หน่วย';
        const nw = Number(expObj.netWeight) || Number(stockItem.netWeight) || 0;
        const nu = expObj.netUnit || stockItem.netUnit || 'g';
        const nwText = nw > 0 ? ` (${nw} ${nu})` : '';
        const lotCountText = activeLots.length > 1 ? ` · มี ${activeLots.length} ล็อต` : '';
        const qtyStr = parseFloat((Number(lot1.qty) || 0).toFixed(2));
        const costStr = this.formatUnitCost(lot1.unitCost);

        const specSpan = card.querySelector('span[style*="color:var(--primary)"]');
        if (specSpan) {
          specSpan.textContent = `ล็อต 1 (FIFO): ${unit}ละ ฿${costStr}${nwText} · เหลือ ${qtyStr} ${unit}${lotCountText}`;
        }
      });
      return res;
    };
  }

  const origAddIngRow = proto.addIngredientRowToModal;
  if (typeof origAddIngRow === 'function') {
    proto.addIngredientRowToModal = function () {
      const res = origAddIngRow.apply(this, arguments);
      const container = document.getElementById('recipeIngredientsContainer');
      const lastRow = container ? container.lastElementChild : null;
      if (lastRow && typeof lastRow._applySelectedExpense === 'function') {
        const origApply = lastRow._applySelectedExpense;
        lastRow._applySelectedExpense = (expId) => {
          origApply(expId);
          const expObj = (this.data.expenses || []).find(x => x && String(x.id) === String(expId));
          const info = findStockMatchForExp(this, expObj);
          if (info && info.lot1 && Number(info.lot1.unitCost) > 0) {
            const packPriceInput = lastRow.querySelector('.calc-pack-price');
            const pickerLabel = lastRow.querySelector('.expense-picker-label');
            const lot1Cost = Number(info.lot1.unitCost);
            if (packPriceInput && Math.abs(parseFloat(packPriceInput.value) - lot1Cost) > 1e-4) {
              packPriceInput.value = lot1Cost;
              packPriceInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (pickerLabel && expObj) {
              const unit = info.stockItem.unit || 'หน่วย';
              pickerLabel.textContent = `${expObj.title} (ล็อต 1: ฿${this.formatUnitCost(lot1Cost)}/${unit})`;
            }
          }
        };
      }
      return res;
    };
  }

  if (typeof origSwitchTab === 'function') {
    proto.switchTab = function (tabId) {
      origSwitchTab.apply(this, arguments);
      if (!tabId) return;
      const cleanTabId = String(tabId).replace(/^tab-/, '').replace(/^#/, '');
      if (cleanTabId === 'stock-low') {
        document.querySelectorAll('.mobile-bottom-nav .mobile-nav-item').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.tab === 'stock-low');
        });
      }
    };
  }
  // Guard direct stock qty input: if user enters a higher qty than current stock,
  // revert input to current qty and open the Quick Restock popup instead of silently adding stock.
  if (typeof WaterFlowApp !== 'undefined') {
    const proto = WaterFlowApp.prototype;
    const origSetExact = proto.setExactStockQty;
    if (typeof origSetExact === 'function') {
      proto.setExactStockQty = function (itemId, val) {
        const item = (this.data && this.data.stockItems || []).find(x => x.id === itemId);
        if (item) {
          let parsed = parseFloat(val);
          if (isNaN(parsed) || parsed < 0) parsed = 0;
          const oldQty = Number(item.qty) || 0;
          const diff = parseFloat((parsed - oldQty).toFixed(4));
          if (diff > 1e-6 && typeof this.openQuickRestockModal === 'function') {
            document.querySelectorAll('#stockTableBody .stock-qty-input').forEach(inp => {
              const oc = inp.getAttribute('onchange') || '';
              if (oc.includes(`'${itemId}'`) || oc.includes(`"${itemId}"`)) {
                inp.value = oldQty;
              }
            });
            this.openQuickRestockModal(itemId, diff);
            return;
          }
        }
        return origSetExact.apply(this, arguments);
      };
    }

    const origOpenQuickRestock = proto.openQuickRestockModal;
    if (typeof origOpenQuickRestock === 'function') {
      proto.openQuickRestockModal = function (itemId, defaultAddQty) {
        origOpenQuickRestock.apply(this, arguments);
        const item = (this.data && this.data.stockItems || []).find(x => x.id === itemId);
        if (!item) return;

        const catNames = {
          INGREDIENT: 'วัตถุดิบชง',
          PACKAGING: 'บรรจุภัณฑ์',
          FRIDGE_DRINK: 'น้ำในตู้',
          STOCK: 'ยกลัง/สำเร็จรูป',
          PACK_SELL: 'ของแพ็คขาย',
          OTHER: 'อื่นๆ'
        };
        const subEl = document.getElementById('quickRestockItemSub');
        if (subEl) {
          subEl.textContent = `หมวด: ${catNames[item.category] || item.category || 'ทั่วไป'}`;
        }

        const unit = item.unit || 'หน่วย';
        const currentQty = Number(item.qty) || 0;
        const crateBottles = Number(item.crateBottles) || 1;
        const rawUnit = item.rawUnit || 'แพ็ค';
        const isBulk = crateBottles > 1;

        const qtyLabelEl = document.getElementById('quickRestockCurrentQtyLabel');
        if (qtyLabelEl) {
          qtyLabelEl.textContent = `${parseFloat(currentQty.toFixed(2))} ${unit}`;
        }

        const packTitleEl = document.getElementById('quickRestockPackTitleLabel');
        const packInfoEl = document.getElementById('quickRestockPackInfoLabel');
        if (packTitleEl) {
          packTitleEl.textContent = isBulk ? 'หน่วยบรรจุ:' : 'หน่วยนับ:';
        }
        if (packInfoEl) {
          packInfoEl.textContent = isBulk ? `${crateBottles} ${unit} / ${rawUnit}` : `1 ${unit}`;
        }

        const cleanRestockPreview = () => {
          const totalQtyEl = document.getElementById('quickRestockTotalQtyPreview');
          if (totalQtyEl && totalQtyEl.textContent.includes('(~')) {
            totalQtyEl.textContent = totalQtyEl.textContent.replace(/\s*\(~[^)]*\)/, '').trim();
          }
          const diffEl = document.getElementById('quickRestockDiffLabel');
          if (diffEl && diffEl.textContent) {
            diffEl.textContent = diffEl.textContent
              .replace(/\s*•\s*FIFO:.*$/, '')
              .replace(/\((฿[^)]+)\)/g, '$1')
              .trim();
          }
        };

        cleanRestockPreview();
        const addInput = document.getElementById('quickRestockAddQty');
        const priceInput = document.getElementById('quickRestockNewPrice');
        if (addInput && !addInput._cleanPreviewBound) {
          addInput._cleanPreviewBound = true;
          addInput.addEventListener('input', () => setTimeout(cleanRestockPreview, 0));
        }
        if (priceInput && !priceInput._cleanPreviewBound) {
          priceInput._cleanPreviewBound = true;
          priceInput.addEventListener('input', () => setTimeout(cleanRestockPreview, 0));
        }
      };
    }
  }
})();


/* ==========================================================
   Single-Calendar Date Range Picker for กำไรเบิกขายน้ำในตู้
   Click Start Date -> Click End Date in one calendar popover
   ========================================================== */
(function () {
  const THAI_MONTHS = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];
  const THAI_MONTHS_SHORT = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];
  const THAI_DAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toYMD(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseYMD(str) {
    if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function formatShortThai(ymd) {
    const dt = parseYMD(ymd);
    if (!dt) return ymd || '-';
    const beShort = String(dt.getFullYear() + 543).slice(-2);
    return `${dt.getDate()} ${THAI_MONTHS_SHORT[dt.getMonth()]} ${beShort}`;
  }

  function syncTriggerLabel() {
    const startVal = document.getElementById('stockProfitStartDate')?.value || '';
    const endVal = document.getElementById('stockProfitEndDate')?.value || '';
    const textEl = document.getElementById('stockProfitRangeTriggerText');
    if (!textEl) return;
    if (startVal && endVal) {
      textEl.textContent = (startVal === endVal)
        ? formatShortThai(startVal)
        : `${formatShortThai(startVal)} - ${formatShortThai(endVal)}`;
    } else {
      textEl.textContent = 'เลือกช่วงวันที่';
    }
  }

  // Wrap renderStockProfitCard & toggleStockProfitRangeMode:
  // Always keep < date >, วันนี้, ช่วงวันที่, ประวัติ visible in one row!
  if (typeof WaterFlowApp !== 'undefined') {
    const proto = WaterFlowApp.prototype;
    const origRenderProfit = proto.renderStockProfitCard;

    if (typeof origRenderProfit === 'function') {
      proto.renderStockProfitCard = function () {
        origRenderProfit.apply(this, arguments);
        const singleWrap = document.getElementById('stockProfitSingleDateWrap');
        const rangeWrap = document.getElementById('stockProfitRangeWrap');
        const rangeBtn = document.getElementById('btnStockProfitRangeToggle');
        if (singleWrap) singleWrap.style.display = 'flex';
        if (rangeWrap) rangeWrap.style.display = 'none';
        if (rangeBtn) {
          rangeBtn.classList.toggle('active', !!this.stockProfitRangeMode);
        }
        const subLabel = document.getElementById('stockProfitDateDisplayLabel');
        const headBadge = document.getElementById('stockProfitHeaderDateBadge');
        if (headBadge && subLabel) {
          const cleanDate = (subLabel.textContent || '').replace(/^ประจำวันที่\s*/, '').trim();
          headBadge.textContent = cleanDate || '-';
        }
        syncTriggerLabel();
      };
    }

    proto.toggleStockProfitRangeMode = function () {
      const baseEnd = this.selectedStockProfitDate || this.formatDate(new Date());
      if (!this.stockProfitEndDate) this.stockProfitEndDate = baseEnd;
      if (!this.stockProfitStartDate) this.stockProfitStartDate = baseEnd;
      const startInput = document.getElementById('stockProfitStartDate');
      const endInput = document.getElementById('stockProfitEndDate');
      if (startInput) startInput.value = this.stockProfitStartDate;
      if (endInput) endInput.value = this.stockProfitEndDate;
      const rangeBtn = document.getElementById('btnStockProfitRangeToggle');
      if (rangeBtn) {
        window.openStockProfitRangeCalendar(rangeBtn);
      }
    };
  }

  let state = {
    open: false,
    viewYear: new Date().getFullYear(),
    viewMonth: new Date().getMonth(),
    pickStart: '',
    pickEnd: '',
    hoverDate: '',
    pickingEnd: false,
    anchorEl: null,
    onApply: null
  };

  let backdropEl = null;
  let popoverEl = null;

  function ensureDOM() {
    if (popoverEl) return;

    backdropEl = document.createElement('div');
    backdropEl.className = 'drp-backdrop';
    backdropEl.style.display = 'none';
    backdropEl.addEventListener('click', closeCalendar);

    popoverEl = document.createElement('div');
    popoverEl.id = 'drpPopover';
    popoverEl.className = 'drp-popover';
    popoverEl.style.display = 'none';
    popoverEl.addEventListener('click', (e) => e.stopPropagation());

    document.body.appendChild(backdropEl);
    document.body.appendChild(popoverEl);
  }

  function applyRange(startStr, endStr) {
    if (typeof state.onApply === 'function') {
      state.onApply(startStr, endStr);
      return;
    }
    const startInput = document.getElementById('stockProfitStartDate');
    const endInput = document.getElementById('stockProfitEndDate');
    if (startInput) startInput.value = startStr;
    if (endInput) endInput.value = endStr;
    if (window.app) {
      window.app.stockProfitRangeMode = true;
      if (typeof window.app.onStockProfitRangeChange === 'function') {
        window.app.onStockProfitRangeChange();
      }
    }
    syncTriggerLabel();
  }

  function closeCalendar() {
    state.open = false;
    state.pickingEnd = false;
    state.hoverDate = '';
    if (backdropEl) backdropEl.style.display = 'none';
    if (popoverEl) popoverEl.style.display = 'none';
  }

  function positionPopover() {
    if (!popoverEl || !state.anchorEl) return;
    if (window.innerWidth <= 640) {
      popoverEl.style.top = '';
      popoverEl.style.left = '';
      return;
    }
    const rect = state.anchorEl.getBoundingClientRect();
    const popW = 320;
    let left = rect.left;
    if (left + popW > window.innerWidth - 16) {
      left = Math.max(12, window.innerWidth - popW - 16);
    }
    let top = rect.bottom + 8;
    if (top + 380 > window.innerHeight) {
      top = Math.max(12, rect.top - 380);
    }
    popoverEl.style.top = `${top}px`;
    popoverEl.style.left = `${left}px`;
  }

  function renderCalendar() {
    if (!popoverEl) return;
    const year = state.viewYear;
    const month = state.viewMonth;
    const beYear = year + 543;
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = toYMD(new Date());

    // Determine effective highlight range
    let rangeA = state.pickStart;
    let rangeB = state.pickingEnd ? (state.hoverDate || state.pickStart) : state.pickEnd;
    if (rangeA && rangeB && rangeA > rangeB) {
      [rangeA, rangeB] = [rangeB, rangeA];
    }

    const hintText = state.pickingEnd
      ? `เริ่ม ${formatShortThai(state.pickStart)} → คลิกเลือกวันสิ้นสุด`
      : (state.pickStart && state.pickEnd
        ? `${formatShortThai(state.pickStart)} - ${formatShortThai(state.pickEnd)}`
        : 'คลิกเลือกวันเริ่มต้น');

    let daysHtml = '';
    for (let i = 0; i < firstDay; i++) {
      daysHtml += '<span class="drp-day is-empty"></span>';
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${year}-${pad2(month + 1)}-${pad2(d)}`;
      const classes = ['drp-day'];
      if (ymd === todayStr) classes.push('is-today');
      if (rangeA && rangeB) {
        if (ymd === rangeA && ymd === rangeB) {
          classes.push('is-start', 'is-end');
        } else if (ymd === rangeA) {
          classes.push('is-start');
        } else if (ymd === rangeB) {
          classes.push('is-end');
        } else if (ymd > rangeA && ymd < rangeB) {
          classes.push('is-in-range');
        }
      } else if (ymd === rangeA) {
        classes.push('is-start', 'is-end');
      }
      daysHtml += `<button type="button" class="${classes.join(' ')}" data-ymd="${ymd}">${d}</button>`;
    }

    popoverEl.innerHTML = `
      <div class="drp-header">
        <button type="button" class="drp-nav-btn" data-drp-nav="-1" aria-label="เดือนก่อนหน้า">&#8249;</button>
        <div class="drp-month-label">${THAI_MONTHS[month]} ${beYear}</div>
        <button type="button" class="drp-nav-btn" data-drp-nav="1" aria-label="เดือนถัดไป">&#8250;</button>
      </div>
      <div class="drp-hint ${state.pickingEnd ? 'is-active' : ''}">${hintText}</div>
      <div class="drp-presets">
        <button type="button" class="drp-preset-btn" data-preset="today">วันนี้</button>
        <button type="button" class="drp-preset-btn" data-preset="7d">7 วันล่าสุด</button>
        <button type="button" class="drp-preset-btn" data-preset="month">เดือนนี้</button>
        <button type="button" class="drp-preset-btn" data-preset="prevMonth">เดือนที่แล้ว</button>
      </div>
      <div class="drp-weekdays">
        ${THAI_DAYS.map(w => `<span>${w}</span>`).join('')}
      </div>
      <div class="drp-grid">
        ${daysHtml}
      </div>
      <div class="drp-footer">
        <button type="button" class="drp-close-btn" data-drp-close="1">ปิด</button>
      </div>
    `;

    // Bind navigation
    popoverEl.querySelectorAll('[data-drp-nav]').forEach(btn => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.drpNav);
        state.viewMonth += delta;
        if (state.viewMonth < 0) {
          state.viewMonth = 11;
          state.viewYear -= 1;
        } else if (state.viewMonth > 11) {
          state.viewMonth = 0;
          state.viewYear += 1;
        }
        renderCalendar();
      });
    });

    // Bind presets
    popoverEl.querySelectorAll('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const now = new Date();
        let s, e;
        const p = btn.dataset.preset;
        if (p === 'today') {
          s = e = toYMD(now);
        } else if (p === '7d') {
          const d = new Date(now);
          d.setDate(d.getDate() - 6);
          s = toYMD(d);
          e = toYMD(now);
        } else if (p === 'month') {
          s = toYMD(new Date(now.getFullYear(), now.getMonth(), 1));
          e = toYMD(now);
        } else if (p === 'prevMonth') {
          s = toYMD(new Date(now.getFullYear(), now.getMonth() - 1, 1));
          e = toYMD(new Date(now.getFullYear(), now.getMonth(), 0));
        }
        state.pickStart = s;
        state.pickEnd = e;
        state.pickingEnd = false;
        applyRange(s, e);
        closeCalendar();
      });
    });

    // Bind day clicks (1st click = start, 2nd click = end + auto-apply!)
    popoverEl.querySelectorAll('.drp-day[data-ymd]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ymd = btn.dataset.ymd;
        if (!state.pickingEnd) {
          state.pickStart = ymd;
          state.pickEnd = '';
          state.hoverDate = ymd;
          state.pickingEnd = true;
          renderCalendar();
        } else {
          let s = state.pickStart;
          let e = ymd;
          if (s > e) [s, e] = [e, s];
          state.pickStart = s;
          state.pickEnd = e;
          state.pickingEnd = false;
          state.hoverDate = '';
          applyRange(s, e);
          renderCalendar();
          setTimeout(closeCalendar, 140);
        }
      });

      btn.addEventListener('mouseenter', () => {
        if (state.pickingEnd && state.hoverDate !== btn.dataset.ymd) {
          state.hoverDate = btn.dataset.ymd;
          // Lightweight highlight update without full re-render
          let a = state.pickStart;
          let b = state.hoverDate;
          if (a > b) [a, b] = [b, a];
          popoverEl.querySelectorAll('.drp-day[data-ymd]').forEach(el => {
            const d = el.dataset.ymd;
            el.classList.toggle('is-start', d === a);
            el.classList.toggle('is-end', d === b);
            el.classList.toggle('is-in-range', d > a && d < b);
          });
        }
      });
    });

    const closeBtn = popoverEl.querySelector('[data-drp-close]');
    if (closeBtn) closeBtn.addEventListener('click', closeCalendar);
  }

  window.openDateRangeCalendar = function (anchorEl, initStart, initEnd, onApplyCb) {
    ensureDOM();
    if (state.open && state.anchorEl === anchorEl) {
      closeCalendar();
      return;
    }
    state.anchorEl = anchorEl;
    state.onApply = typeof onApplyCb === 'function' ? onApplyCb : null;
    const sVal = initStart || toYMD(new Date());
    const eVal = initEnd || sVal;
    const base = parseYMD(eVal) || new Date();
    state.viewYear = base.getFullYear();
    state.viewMonth = base.getMonth();
    state.pickStart = sVal;
    state.pickEnd = eVal;
    state.pickingEnd = false;
    state.hoverDate = '';
    state.open = true;

    backdropEl.style.display = 'block';
    popoverEl.style.display = 'block';
    renderCalendar();
    positionPopover();
  };

  window.openStockProfitRangeCalendar = function (anchorEl) {
    const target = anchorEl || document.getElementById('stockProfitRangeTriggerBtn');
    const sVal = document.getElementById('stockProfitStartDate')?.value || toYMD(new Date());
    const eVal = document.getElementById('stockProfitEndDate')?.value || sVal;
    window.openDateRangeCalendar(target, sVal, eVal, null);
  };

  window.addEventListener('resize', () => {
    if (state.open) positionPopover();
  });

  // Drink Sales History: Month ('month') & Custom Date Range ('range') filters
  if (typeof WaterFlowApp !== 'undefined') {
    const proto = WaterFlowApp.prototype;
    const origSetDsFilter = proto.setDsHistoryDateFilter;
    const origRenderDsHistory = proto.renderDrinkSalesHistory;

    proto.setDsHistoryDateFilter = function (mode) {
      if (mode === 'month') {
        this._dsHistoryExtraMode = 'month';
        const input = document.getElementById('dsHistoryDateFilter');
        if (input) input.value = '';
        this.renderDrinkSalesHistory();
        return;
      }
      if (mode === 'range') {
        const rangeBtn = document.getElementById('btnDsHistoryRangeFilter');
        const todayStr = this.formatDate(new Date());
        const sInit = this._dsHistoryRangeStart || todayStr;
        const eInit = this._dsHistoryRangeEnd || todayStr;
        window.openDateRangeCalendar(rangeBtn, sInit, eInit, (s, e) => {
          this._dsHistoryExtraMode = 'range';
          this._dsHistoryRangeStart = s;
          this._dsHistoryRangeEnd = e;
          const input = document.getElementById('dsHistoryDateFilter');
          if (input) input.value = '';
          this.renderDrinkSalesHistory();
        });
        return;
      }
      this._dsHistoryExtraMode = null;
      if (typeof origSetDsFilter === 'function') {
        origSetDsFilter.apply(this, arguments);
      }
    };

    if (typeof origRenderDsHistory === 'function') {
      proto.renderDrinkSalesHistory = function () {
        const dateInput = document.getElementById('dsHistoryDateFilter');
        const selectedDate = (dateInput?.value || '').trim();
        if (selectedDate) {
          this._dsHistoryExtraMode = null;
        }

        const mode = this._dsHistoryExtraMode;
        const btnToday = document.getElementById('btnDsHistoryTodayFilter');
        const btnMonth = document.getElementById('btnDsHistoryMonthFilter');
        const btnRange = document.getElementById('btnDsHistoryRangeFilter');
        const btnAll = document.getElementById('btnDsHistoryAllFilter');

        const updateFilterButtons = () => {
          if (btnMonth) btnMonth.classList.toggle('active', mode === 'month');
          if (btnRange) {
            btnRange.classList.toggle('active', mode === 'range');
            btnRange.textContent = (mode === 'range' && this._dsHistoryRangeStart && this._dsHistoryRangeEnd)
              ? `${formatShortThai(this._dsHistoryRangeStart)} - ${formatShortThai(this._dsHistoryRangeEnd)}`
              : 'ช่วงวันที่';
          }
          if (btnToday) {
            const isToday = !mode && selectedDate === this.formatDate(new Date());
            btnToday.classList.toggle('active', isToday);
          }
        };

        const enhanceDrinkSalesWaterCost = (sourceLogs) => {
          const listEl = document.getElementById('drinkSalesHistoryList');
          if (!listEl || !Array.isArray(sourceLogs)) return;
          const logMap = new Map(sourceLogs.map(l => [String(l.id), l]));

          listEl.querySelectorAll('.dsh-card-clean').forEach(card => {
            const editBtn = card.querySelector('.dsh-action-btn.is-edit');
            const oc = editBtn ? (editBtn.getAttribute('onclick') || '') : '';
            const m = oc.match(/editDrinkSalesLog\('([^']+)'\)/);
            if (!m) return;
            const log = logMap.get(m[1]);
            if (!log) return;

            const totalSold = Number(log.totalSold) || 0;
            const usedMl = (Number(log.totalWaterNeededMl) || 0) || ((Number(log.actualUsedLiters) || 0) * 1000);
            const avgMlPerCup = totalSold > 0 ? (usedMl / totalSold) : 0;

            const totalWaterCost = Array.isArray(log.perSizeBreakdown)
              ? log.perSizeBreakdown.reduce((s, b) => s + (Number(b.totalWaterCost) || 0), 0)
              : (Number(log.grandTotalWaterCost) || 0);
            const avgWaterPerCup = (totalSold > 0 && totalWaterCost > 0)
              ? (totalWaterCost / totalSold)
              : ((Number(log.avgCostPerMl) || 0) * avgMlPerCup);

            // Add average water cost per cup to each recipe pill
            const recList = Array.isArray(log.recipes) ? log.recipes : [];
            const pills = card.querySelectorAll('.dsh-recipes-pills .dsh-recipe-pill');
            pills.forEach((pill, idx) => {
              if (pill.querySelector('.dsh-recipe-cost')) return;
              const rec = recList[idx];
              if (!rec) return;
              const rCostPerMl = Number(rec.costPerMl) || (Number(rec.jarLiters) > 0 ? (Number(rec.jarCost) || 0) / (Number(rec.jarLiters) * 1000) : 0);
              const rPerCup = rCostPerMl * avgMlPerCup;
              if (rPerCup > 0) {
                const costSpan = document.createElement('span');
                costSpan.className = 'dsh-recipe-cost';
                costSpan.textContent = ` · ฿${rPerCup.toFixed(2)}/แก้ว`;
                pill.appendChild(costSpan);
              }
            });

            // Add overall average water cost per cup box to .dsh-water-bar
            const waterBar = card.querySelector('.dsh-water-bar');
            if (waterBar && !waterBar.querySelector('.dsh-water-avg-cost') && avgWaterPerCup > 0) {
              const avgBox = document.createElement('span');
              avgBox.className = 'dsh-water-avg-cost';
              avgBox.innerHTML = `ค่าน้ำเฉลี่ย/แก้ว <b>฿${avgWaterPerCup.toFixed(2)}</b>`;
              waterBar.appendChild(avgBox);
            }
          });
        };

        if (mode !== 'month' && mode !== 'range') {
          origRenderDsHistory.apply(this, arguments);
          enhanceDrinkSalesWaterCost(this.data.drinkSalesLogs);
          updateFilterButtons();
          return;
        }

        if (!Array.isArray(this.data.drinkSalesLogs)) {
          this.data.drinkSalesLogs = [];
        }
        const allLogs = this.data.drinkSalesLogs;
        const todayStr = this.formatDate(new Date());
        const ym = todayStr.substring(0, 7);

        const filtered = allLogs.filter((l) => {
          const d = String(l.date || '').substring(0, 10);
          if (mode === 'month') return d.substring(0, 7) === ym;
          if (mode === 'range') {
            return (!this._dsHistoryRangeStart || d >= this._dsHistoryRangeStart) &&
                   (!this._dsHistoryRangeEnd || d <= this._dsHistoryRangeEnd);
          }
          return true;
        });

        try {
          this.data.drinkSalesLogs = filtered;
          origRenderDsHistory.apply(this, arguments);
        } finally {
          this.data.drinkSalesLogs = allLogs;
        }
        enhanceDrinkSalesWaterCost(filtered);

        // Restore cumulative hero KPI totals across allLogs
        const sumSold = allLogs.reduce((s, l) => s + (Number(l.totalSold) || 0), 0);
        const sumRev = allLogs.reduce((s, l) => s + (Number(l.totalRevenue) || 0), 0);
        const sumProfit = allLogs.reduce((s, l) => s + (Number(l.totalProfit) || 0), 0);
        const isProfit = sumProfit >= 0;
        const heroSoldEl = document.getElementById('dsHeroTotalHistorySold');
        if (heroSoldEl) heroSoldEl.textContent = `${sumSold.toLocaleString()} แก้ว`;
        const heroRevEl = document.getElementById('dsHeroTotalHistoryRevenue');
        if (heroRevEl) heroRevEl.textContent = `฿${sumRev.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
        const heroProfitEl = document.getElementById('dsHeroTotalHistoryProfit');
        if (heroProfitEl) {
          heroProfitEl.textContent = `${isProfit ? '+' : ''}฿${sumProfit.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          heroProfitEl.classList.toggle('text-green', isProfit);
          heroProfitEl.classList.toggle('text-danger', !isProfit);
        }

        const badge = document.getElementById('drinkSalesHistoryCount');
        if (badge) badge.textContent = `${filtered.length} / ${allLogs.length} รายการ`;
        if (btnAll) btnAll.style.display = 'inline-flex';

        const titleEl = document.querySelector('#dsHistoryFilteredSummary .ds-hsum-title');
        if (titleEl) {
          if (mode === 'month') {
            const now = new Date();
            titleEl.textContent = `สรุปเดือนนี้ (${THAI_MONTHS[now.getMonth()]} ${now.getFullYear() + 543})`;
          } else {
            titleEl.textContent = `สรุปช่วงวันที่ ${formatShortThai(this._dsHistoryRangeStart)} - ${formatShortThai(this._dsHistoryRangeEnd)}`;
          }
        }
        updateFilterButtons();
      };
    }
  }
})();
