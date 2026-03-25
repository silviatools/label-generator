// ===== CONFIG =====
var SHEET_ID = '1xWspfobFhGkCAxN2XNA4ZBQ-fQPusNoN9gshm0BeMp0';
var SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/gviz/tq?tqx=out:csv';

// ===== DOM Elements =====
var brandInput = document.getElementById('brand');
var productInput = document.getElementById('productName');
var articleInput = document.getElementById('article');
var barcodeInput = document.getElementById('barcodeNumber');
var packerInput = document.getElementById('packerName');
var supplierInput = document.getElementById('supplier');
var barcodeHint = document.getElementById('barcodeHint');
var generateBtn = document.getElementById('generateBarcodeBtn');

var previewBrand = document.getElementById('previewBrand');
var previewProduct = document.getElementById('previewProduct');
var previewArticle = document.getElementById('previewArticle');
var previewPacker = document.getElementById('previewPacker');
var previewSupplier = document.getElementById('previewSupplier');
var barcodeCanvas = document.getElementById('barcodeCanvas');

var downloadPdfBtn = document.getElementById('downloadPdfBtn');
var downloadPngBtn = document.getElementById('downloadPngBtn');

var productSearch = document.getElementById('productSearch');
var productDropdown = document.getElementById('productDropdown');
var refreshDataBtn = document.getElementById('refreshDataBtn');
var sheetStatus = document.getElementById('sheetStatus');

// ===== Products data =====
var products = [];
var dropdownVisible = false;

// ===== CSV Parser =====
function parseCSV(text) {
  var rows = [];
  var current = '';
  var inQuotes = false;
  var row = [];
  
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    var next = text[i + 1];
    
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++; // skip escaped quote
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(current.trim());
        current = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        row.push(current.trim());
        current = '';
        if (row.length > 1) rows.push(row);
        row = [];
        if (ch === '\r') i++; // skip \n after \r
      } else {
        current += ch;
      }
    }
  }
  // Last row
  if (current || row.length > 0) {
    row.push(current.trim());
    if (row.length > 1) rows.push(row);
  }
  return rows;
}

// ===== Load products from Google Sheets (JSONP — no CORS issues) =====
var jsonpCallbackCounter = 0;

function loadProducts() {
  sheetStatus.textContent = 'Загрузка данных из таблицы...';
  sheetStatus.className = 'field-hint';
  
  // Use Google Visualization API with JSONP to avoid CORS
  var callbackName = '_sheetCallback' + (++jsonpCallbackCounter);
  var url = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID +
    '/gviz/tq?tqx=out:csv&tqx=responseHandler:' + callbackName;
  
  // Method 1: Try fetch first (works when hosted on same origin or CORS-friendly server)
  // Method 2: Fall back to script-tag injection (JSONP workaround)
  
  // Try fetch first
  fetch(SHEET_CSV_URL)
    .then(function(response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.text();
    })
    .then(function(csv) {
      processCSVData(csv);
    })
    .catch(function(fetchErr) {
      console.warn('Fetch failed (CORS?), trying JSONP...', fetchErr);
      loadProductsViaJSONP();
    });
}

// Helper to extract cell value from Google Viz API response
function getCellVal(cells, idx) {
  if (idx < 0 || !cells[idx] || cells[idx].v == null) return '';
  // Use formatted value (f) when available to avoid scientific notation for numbers
  return cells[idx].f ? String(cells[idx].f) : String(cells[idx].v);
}

function loadProductsViaJSONP() {
  // Use Google Visualization API with JSONP callback (no CORS restrictions)
  var callbackName = '_sheetCB' + (++jsonpCallbackCounter);
  var jsonUrl = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID +
    '/gviz/tq?tqx=responseHandler:' + callbackName;
  
  var script = document.createElement('script');
  var timeoutId;
  
  // Define the global callback
  window[callbackName] = function(response) {
    clearTimeout(timeoutId);
    cleanupScript();
    
    try {
      if (response.status === 'error') {
        throw new Error(response.errors ? response.errors[0].message : 'Unknown error');
      }
      
      var table = response.table;
      var headers = [];
      for (var c = 0; c < table.cols.length; c++) {
        headers.push(table.cols[c].label || '');
      }
      
      // Find column indices
      var colName = -1, colArticleSearch = -1, colArticleLabel = -1, colBrand = -1, colBarcodeWB = -1;
      var colBarcodeOzon = -1, colGroup = -1, colArticleWB = -1;
      
      for (var h = 0; h < headers.length; h++) {
        var header = headers[h].toLowerCase();
        if (header.indexOf('наименование') !== -1) colName = h;
        // "Артикул продавца" — для поиска в выпадающем списке
        if (header === 'артикул продавца') colArticleSearch = h;
        // "Артикул продавца на WB" — для вывода на этикетку
        if (header === 'артикул продавца на wb') colArticleLabel = h;
        if (header.indexOf('бренд') !== -1) colBrand = h;
        if (header.indexOf('баркод wb') !== -1) colBarcodeWB = h;
        if (header.indexOf('баркод ozon') !== -1) colBarcodeOzon = h;
        if (header.indexOf('группа товара') !== -1) colGroup = h;
        if (header === 'артикул wb') colArticleWB = h;
      }
      
      products = [];
      var lastGroup = '';
      
      for (var r = 0; r < table.rows.length; r++) {
        var cells = table.rows[r].c;
        
        var name = getCellVal(cells, colName);
        var articleSearch = getCellVal(cells, colArticleSearch);
        var articleLabel = getCellVal(cells, colArticleLabel);
        var brand = getCellVal(cells, colBrand);
        var barcodeWB = getCellVal(cells, colBarcodeWB);
        var barcodeOzon = getCellVal(cells, colBarcodeOzon);
        var group = getCellVal(cells, colGroup);
        var articleWB = getCellVal(cells, colArticleWB);
        
        if (group) lastGroup = group;
        else group = lastGroup;
        
        if (!name || name === '-') continue;
        
        var barcode = '';
        if (barcodeWB && barcodeWB !== '-') {
          barcode = barcodeWB.replace(/\D/g, '');
        } else if (barcodeOzon && barcodeOzon !== '-') {
          barcode = barcodeOzon.replace(/\D/g, '');
        }
        
        products.push({
          name: name,
          articleSearch: articleSearch,
          articleLabel: articleLabel,
          brand: brand,
          barcode: barcode,
          group: group,
          articleWB: articleWB
        });
      }
      
      sheetStatus.textContent = 'Загружено товаров: ' + products.length + ' ✓';
      sheetStatus.className = 'field-hint valid';
    } catch(e) {
      console.error('JSONP parse error:', e);
      sheetStatus.textContent = 'Ошибка обработки данных. Проверьте доступ к таблице.';
      sheetStatus.className = 'field-hint error';
    }
  };
  
  function cleanupScript() {
    if (script.parentNode) script.parentNode.removeChild(script);
    try { delete window[callbackName]; } catch(e) { window[callbackName] = undefined; }
  }
  
  // Timeout after 10 seconds
  timeoutId = setTimeout(function() {
    cleanupScript();
    sheetStatus.textContent = 'Таймаут загрузки. Нажмите ↻ для повтора.';
    sheetStatus.className = 'field-hint error';
  }, 10000);
  
  script.src = jsonUrl;
  script.onerror = function() {
    clearTimeout(timeoutId);
    cleanupScript();
    sheetStatus.textContent = 'Ошибка загрузки. Проверьте доступ к таблице.';
    sheetStatus.className = 'field-hint error';
  };
  
  document.head.appendChild(script);
}

function processCSVData(csv) {
  var rows = parseCSV(csv);
  if (rows.length < 2) {
    sheetStatus.textContent = 'Таблица пуста или недоступна';
    sheetStatus.className = 'field-hint error';
    return;
  }
  
  var headers = rows[0];
  var colName = -1, colArticleSearch = -1, colArticleLabel = -1, colBrand = -1, colBarcodeWB = -1;
  var colBarcodeOzon = -1, colGroup = -1, colArticleWB = -1;
  
  for (var h = 0; h < headers.length; h++) {
    var header = headers[h].toLowerCase();
    if (header.indexOf('наименование') !== -1) colName = h;
    // "Артикул продавца" — для поиска в выпадающем списке
    if (header === 'артикул продавца') colArticleSearch = h;
    // "Артикул продавца на WB" — для вывода на этикетку
    if (header === 'артикул продавца на wb') colArticleLabel = h;
    if (header.indexOf('бренд') !== -1) colBrand = h;
    if (header.indexOf('баркод wb') !== -1) colBarcodeWB = h;
    if (header.indexOf('баркод ozon') !== -1) colBarcodeOzon = h;
    if (header.indexOf('группа товара') !== -1) colGroup = h;
    if (header === 'артикул wb') colArticleWB = h;
  }
  
  products = [];
  var lastGroup = '';
  
  for (var r = 1; r < rows.length; r++) {
    var row = rows[r];
    var name = (colName >= 0 && row[colName]) ? row[colName] : '';
    var articleSearch = (colArticleSearch >= 0 && row[colArticleSearch]) ? row[colArticleSearch] : '';
    var articleLabel = (colArticleLabel >= 0 && row[colArticleLabel]) ? row[colArticleLabel] : '';
    var brand = (colBrand >= 0 && row[colBrand]) ? row[colBrand] : '';
    var barcodeWB = (colBarcodeWB >= 0 && row[colBarcodeWB]) ? row[colBarcodeWB] : '';
    var barcodeOzon = (colBarcodeOzon >= 0 && row[colBarcodeOzon]) ? row[colBarcodeOzon] : '';
    var group = (colGroup >= 0 && row[colGroup]) ? row[colGroup] : '';
    var articleWB = (colArticleWB >= 0 && row[colArticleWB]) ? row[colArticleWB] : '';
    
    if (group) lastGroup = group;
    else group = lastGroup;
    
    if (!name || name === '-' || name === '') continue;
    
    var barcode = '';
    if (barcodeWB && barcodeWB !== '-' && barcodeWB !== '') {
      barcode = barcodeWB.replace(/\D/g, '');
    } else if (barcodeOzon && barcodeOzon !== '-' && barcodeOzon !== '') {
      barcode = barcodeOzon.replace(/\D/g, '');
    }
    
    products.push({
      name: name,
      articleSearch: articleSearch,
      articleLabel: articleLabel,
      brand: brand,
      barcode: barcode,
      group: group,
      articleWB: articleWB
    });
  }
  
  sheetStatus.textContent = 'Загружено товаров: ' + products.length + ' ✓';
  sheetStatus.className = 'field-hint valid';
}

// ===== Product Dropdown =====
function showDropdown(items) {
  productDropdown.innerHTML = '';
  
  if (items.length === 0) {
    var empty = document.createElement('div');
    empty.className = 'dropdown-empty';
    empty.textContent = 'Ничего не найдено';
    productDropdown.appendChild(empty);
  } else {
    var currentGroup = '';
    for (var i = 0; i < items.length && i < 50; i++) {
      var p = items[i];
      
      // Group header
      if (p.group && p.group !== currentGroup) {
        currentGroup = p.group;
        var groupEl = document.createElement('div');
        groupEl.className = 'dropdown-group';
        groupEl.textContent = p.group;
        productDropdown.appendChild(groupEl);
      }
      
      var item = document.createElement('div');
      item.className = 'dropdown-item';
      item.setAttribute('data-index', i);
      
      var articleText = p.articleSearch ? ('Арт. ' + p.articleSearch) : (p.articleWB ? ('WB ' + p.articleWB) : '');
      
      item.innerHTML = '<span class="dropdown-item-name">' + escapeHtml(p.name) + '</span>' +
        (articleText ? '<span class="dropdown-item-article">' + escapeHtml(articleText) + '</span>' : '') +
        (p.barcode ? '<span class="dropdown-item-barcode">⊞ ' + escapeHtml(p.barcode) + '</span>' : '');
      
      // Closure for click handler
      (function(product) {
        item.addEventListener('click', function() {
          selectProduct(product);
        });
      })(p);
      
      productDropdown.appendChild(item);
    }
  }
  
  productDropdown.classList.add('visible');
  dropdownVisible = true;
}

function hideDropdown() {
  productDropdown.classList.remove('visible');
  dropdownVisible = false;
}

function escapeHtml(text) {
  var div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function filterProducts(query) {
  if (!query) return products;
  var q = query.toLowerCase();
  return products.filter(function(p) {
    return (p.name && p.name.toLowerCase().indexOf(q) !== -1) ||
           (p.articleSearch && p.articleSearch.toLowerCase().indexOf(q) !== -1) ||
           (p.articleLabel && p.articleLabel.toLowerCase().indexOf(q) !== -1) ||
           (p.articleWB && p.articleWB.indexOf(q) !== -1) ||
           (p.barcode && p.barcode.indexOf(q) !== -1) ||
           (p.group && p.group.toLowerCase().indexOf(q) !== -1);
  });
}

function selectProduct(product) {
  // Fill form fields
  brandInput.value = product.brand || '';
  productInput.value = product.name || '';
  // На этикетку идёт "Артикул продавца на WB"
  articleInput.value = product.articleLabel || product.articleWB || '';
  barcodeInput.value = product.barcode || '';
  
  // В поисковое поле показываем "Артикул продавца" (для удобства)
  productSearch.value = (product.articleSearch ? product.articleSearch + ' — ' : '') + product.name;
  
  // Update text preview
  updateTextPreview();
  
  // Auto-generate barcode if we have one, otherwise clear
  if (product.barcode) {
    generateBarcodeOnLabel();
  } else {
    barcodeCanvas.innerHTML = '';
    barcodeHint.textContent = 'У этого товара нет баркода в таблице. Введите вручную.';
    barcodeHint.className = 'field-hint';
  }
  
  hideDropdown();
}

// ===== Search events =====
productSearch.addEventListener('focus', function() {
  var query = productSearch.value.trim();
  var filtered = filterProducts(query);
  showDropdown(filtered);
});

productSearch.addEventListener('input', function() {
  var query = productSearch.value.trim();
  var filtered = filterProducts(query);
  showDropdown(filtered);
});

// Close dropdown on outside click
document.addEventListener('click', function(e) {
  if (!productSearch.contains(e.target) && !productDropdown.contains(e.target)) {
    hideDropdown();
  }
});

// Keyboard navigation
productSearch.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    hideDropdown();
  }
});

refreshDataBtn.addEventListener('click', function() {
  loadProducts();
});

// ===== EAN-13 Check Digit =====
function calculateCheckDigit(code12) {
  var digits = code12.split('').map(Number);
  var sum = 0;
  for (var i = 0; i < 12; i++) {
    sum += digits[i] * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

function validateEAN13(code) {
  if (!/^\d{13}$/.test(code)) return false;
  var digits = code.split('').map(Number);
  var sum = 0;
  for (var i = 0; i < 12; i++) {
    sum += digits[i] * (i % 2 === 0 ? 1 : 3);
  }
  var check = (10 - (sum % 10)) % 10;
  return check === digits[12];
}

// Build a valid EAN-13 from any numeric input
function buildValidEAN13(raw) {
  var digits = raw.replace(/\D/g, '');
  if (digits.length === 0) return null;
  
  if (digits.length >= 13) {
    digits = digits.substring(0, 12);
  }
  while (digits.length < 12) {
    digits = '0' + digits;
  }
  
  var check = calculateCheckDigit(digits);
  return digits + check;
}

// ===== Generate Barcode on label =====
function generateBarcodeOnLabel() {
  var raw = barcodeInput.value.trim();
  
  if (!raw || raw.replace(/\D/g, '').length === 0) {
    barcodeHint.textContent = 'Введите цифры штрихкода';
    barcodeHint.className = 'field-hint error';
    return;
  }
  
  var ean = buildValidEAN13(raw);
  
  try {
    JsBarcode(barcodeCanvas, ean, {
      format: 'EAN13',
      width: 2,
      height: 70,
      displayValue: true,
      fontSize: 13,
      font: 'Inter, Arial, sans-serif',
      fontOptions: '500',
      textMargin: 4,
      margin: 0,
      background: '#ffffff',
      lineColor: '#000000'
    });
    
    barcodeInput.value = ean;
    barcodeHint.textContent = 'EAN-13 сгенерирован ✓ (считывается сканером)';
    barcodeHint.className = 'field-hint valid';
  } catch (e) {
    console.warn('EAN-13 generation error:', e);
    barcodeHint.textContent = 'Ошибка генерации. Проверьте введённые цифры.';
    barcodeHint.className = 'field-hint error';
  }
}

// ===== Update Text Preview =====
function updateTextPreview() {
  var brand = brandInput.value.trim();
  var product = productInput.value.trim();
  var article = articleInput.value.trim();
  var packer = packerInput.value.trim();
  var supplier = supplierInput.value.trim();
  
  previewBrand.textContent = brand || 'БРЕНД';
  previewProduct.textContent = product || 'Наименование товара';
  previewArticle.textContent = 'Артикул: ' + (article || '—');
  previewPacker.textContent = (packer || 'ИМЯ') + ' ♡';
  previewSupplier.textContent = 'Поставщик: ' + (supplier || '—');
}

// Live barcode hint
function updateBarcodeHint() {
  var raw = barcodeInput.value.trim();
  var digits = raw.replace(/\D/g, '');
  
  if (digits.length === 0) {
    barcodeHint.textContent = '';
    barcodeHint.className = 'field-hint';
  } else if (digits.length < 12) {
    barcodeHint.textContent = 'Введите 12-13 цифр (' + digits.length + '/12). Нажмите «Сгенерировать».';
    barcodeHint.className = 'field-hint';
  } else if (digits.length === 12) {
    var check = calculateCheckDigit(digits);
    barcodeHint.textContent = 'Готово. Контрольная цифра: ' + check + '. Нажмите «Сгенерировать».';
    barcodeHint.className = 'field-hint valid';
  } else if (digits.length === 13) {
    barcodeHint.textContent = '13 цифр. Нажмите «Сгенерировать» — контрольная будет пересчитана.';
    barcodeHint.className = 'field-hint valid';
  } else {
    barcodeHint.textContent = 'Будут использованы первые 12 цифр. Нажмите «Сгенерировать».';
    barcodeHint.className = 'field-hint';
  }
}

// ===== Download PDF =====
async function downloadPDF() {
  var label = document.getElementById('labelPreview');
  var scale = 3;
  
  var canvas = await html2canvas(label, {
    scale: scale,
    backgroundColor: '#ffffff',
    logging: false,
    useCORS: true,
    allowTaint: true
  });
  
  var { jsPDF } = window.jspdf;
  var pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [75, 120]
  });
  
  var imgData = canvas.toDataURL('image/png');
  pdf.addImage(imgData, 'PNG', 0, 0, 75, 120);
  
  var article = articleInput.value.trim() || 'label';
  var brand = brandInput.value.trim() || 'label';
  pdf.save(brand + '_' + article + '.pdf');
}

// ===== Download PNG =====
async function downloadPNG() {
  var label = document.getElementById('labelPreview');
  var scale = 4;
  
  var canvas = await html2canvas(label, {
    scale: scale,
    backgroundColor: '#ffffff',
    logging: false,
    useCORS: true,
    allowTaint: true
  });
  
  var link = document.createElement('a');
  link.download = (brandInput.value.trim() || 'label') + '_' + (articleInput.value.trim() || 'label') + '.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// ===== Event Listeners =====
var textInputs = [brandInput, productInput, articleInput, packerInput, supplierInput];
textInputs.forEach(function(input) {
  input.addEventListener('input', updateTextPreview);
});

barcodeInput.addEventListener('input', updateBarcodeHint);
generateBtn.addEventListener('click', generateBarcodeOnLabel);
barcodeInput.addEventListener('keydown', function(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    generateBarcodeOnLabel();
  }
});

downloadPdfBtn.addEventListener('click', downloadPDF);
downloadPngBtn.addEventListener('click', downloadPNG);

// ===== Dark Mode =====
(function() {
  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
})();

// ===== Initial Load =====
updateTextPreview();
loadProducts();
