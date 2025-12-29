/**
 * VAT Invoice Logic
 * - Fetches data from AppSheet API
 * - Renders to HTML
 * - Handles Print Settings
 */

// Configuration
const CONFIG = {
    API: {
        APP_ID: '42e73fae-38c8-48c9-981c-21cd92e66f49',
        ACCESS_KEY: 'V2-EgMND-VpM4A-md98N-jHel1-9ZzhX-jcV5y-qAQF0-vFZ6b',
        TABLE: 'don_hang_ct'
    }
};

// Utils: Format Currency
const formatCurrency = (amount) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
};

// Utils: Get URL Param
// Supported URL Parameters:
// - ma_don_hang: ID used to fetch order details from the API (required)
// - (Optional) Any other field ID can be passed to override API data (e.g., customer_name, phone)
const getUrlParam = (param) => {
    // Robust parsing for both http/https and file:// protocols
    // window.location.search might be empty on some file:// implementations
    const href = window.location.href;
    const searchIndex = href.indexOf('?');
    if (searchIndex === -1) return null;

    const searchString = href.slice(searchIndex);
    const urlParams = new URLSearchParams(searchString);
    return urlParams.get(param);
};

// DOM Elements
const els = {
    loading: document.getElementById('loading'),
    printBtn: document.getElementById('btn-print'),
    paperSize: document.getElementById('paper-size'),
    marginTop: document.getElementById('margin-top'),
    marginBottom: document.getElementById('margin-bottom'),
    page: document.querySelector('.page'),
    // Fields
    ma_don_hang: document.getElementById('ma_don_hang'),
    customer_name: document.getElementById('customer_name'),
    dia_chi: document.getElementById('dia_chi'),
    email: document.getElementById('email'),
    phone: document.getElementById('phone'),
    tax_code: document.getElementById('tax_code'),
    productList: document.getElementById('product-list'),
    totalAmount: document.getElementById('total-amount')
};

// Logic: Update Print Configuration
const updatePrintConfig = () => {
    const mt = els.marginTop.value;
    const mb = els.marginBottom.value;

    document.documentElement.style.setProperty('--margin-top', `${mt}mm`);
    document.documentElement.style.setProperty('--margin-bottom', `${mb}mm`);
};

// Logic: Fetch Data
const fetchData = async (orderId) => {
    try {
        // Construct API Call (Using AppSheet API pattern)
        const url = `https://api.appsheet.com/api/v2/apps/${CONFIG.API.APP_ID}/tables/${CONFIG.API.TABLE}/Action`;

        // Note: AppSheet Read API usually uses "Find" or just filter queries.
        // Documentation implies Action: "Find" is for searching rows.
        const body = {
            "Action": "Find",
            "Properties": {
                "Locale": "vi-VN",
                "Timezone": "Asia/Bangkok"
            },
            "Rows": [], // Empty for finding all matching filter? Or we assume the API supports Filter in URL or Body?
            // Since specific documentation isn't fully clear on "Filter" property in this body structure without specific docs,
            // we will try to use the raw Filter expression if possible or Selector.
            // However, typical AppSheet Find uses Selector.
            // Let's try to map the user's "Filter" instruction: Filter(don_hang_ct,[don_hang_id]="${Collateral_ID}")
            // Usually this is done via the "Selector" property in the Find action.
            "Selector": `Filter(${CONFIG.API.TABLE}, [don_hang_id] = "${orderId}")`
        };

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'ApplicationAccessKey': CONFIG.API.ACCESS_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            throw new Error(`API Error: ${response.statusText}`);
        }

        const data = await response.json();

        // AppSheet 'Find' action typically returns an array of rows
        // If the API structure is different, we might need to adjust.
        // Assuming data is array of rows.
        let rows = data;
        if (!Array.isArray(data)) {
            // Sometimes it's wrapped
            rows = data.Rows || [];
        }

        return rows;

    } catch (error) {
        console.error('Fetch Error:', error);
        alert('Lỗi khi tải dữ liệu: ' + error.message);
        return [];
    }
};

// Logic: Render Data
// Logic: Render Data
const renderInvoice = (rows, requestedOrderId) => {
    // 1. Render Customer Info from URL Params (Priority) OR API (Fallback)
    // URL Params Mapping based on user request:
    // ma_don_hang, customer_name, dia_chi, email, phone, tax_code

    const fields = ['ma_don_hang', 'customer_name', 'dia_chi', 'email', 'phone', 'tax_code'];
    const firstRow = (rows && rows.length > 0) ? rows[0] : {};

    fields.forEach(field => {
        // Try getting from URL first, then API row, then default '---'
        const urlValue = getUrlParam(field);
        const apiValue = firstRow[field] || firstRow[field.toUpperCase()] || ''; // Try exact key or UC

        let value = '---';
        if (urlValue) {
            value = decodeURIComponent(urlValue);
        } else if (apiValue) {
            value = apiValue;
        }

        if (els[field]) {
            els[field].textContent = value;
        }
    });

    // 2. Validate Order ID (URL vs API)
    // Note: The API might return rows where 'don_hang_id' matches.
    // We check the first row's ID against the requested ID.
    const apiOrderId = firstRow['don_hang_id'] || firstRow['Collateral_ID'];

    // We only validate if we actually got rows from API and we have a requested ID
    // If rows is empty, it's already handled by the "No Products" check below.
    if (rows && rows.length > 0 && requestedOrderId) {
        // Normalizing for comparison (trim strings)
        if (String(apiOrderId).trim() !== String(requestedOrderId).trim()) {
            // Mismatch detected
            els.productList.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 20px; color: red;">Không tìm thấy thông tin đơn hàng (Mã đơn hàng API "${apiOrderId}" không khớp với URL "${requestedOrderId}")</td></tr>`;
            els.totalAmount.textContent = '0 ₫';
            return; // Stop rendering products
        }
    }

    // 3. Render Products from API
    els.productList.innerHTML = '';
    let total = 0;

    if (rows && rows.length > 0) {
        rows.forEach((row, index) => {
            const qty = parseFloat(row['sl_dat_hang']) || 0;
            const price = parseFloat(row['don_gia']) || 0;
            const lineTotal = parseFloat(row['thanh_tien']) || (qty * price);

            total += lineTotal;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${index + 1}</td>
                <td>${row['san_pham_id'] || ''}</td>
                <td>${row['ten_sp'] || ''}</td>
                <td>${qty}</td>
                <td>${formatCurrency(price)}</td>
                <td>${formatCurrency(lineTotal)}</td>
            `;
            els.productList.appendChild(tr);
        });
    } else {
        // Option: Show empty state or keep previous content?
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="6" style="text-align:center; padding: 20px;">Không có dữ liệu sản phẩm</td>`;
        els.productList.appendChild(tr);
    }

    // Subtotal
    els.totalAmount.textContent = formatCurrency(total);
};

// Initialization
const init = async () => {
    // Event Listeners
    els.printBtn.addEventListener('click', () => window.print());
    els.marginTop.addEventListener('change', updatePrintConfig);
    els.marginBottom.addEventListener('change', updatePrintConfig);

    // Initial Config
    updatePrintConfig();

    // Get Data
    const orderId = getUrlParam('ma_don_hang') || 'DH1'; // Default test ID

    // Always fill customer info from URL immediately, don't wait for API
    renderInvoice([], orderId);

    if (orderId) {
        els.loading.classList.remove('hidden');
        const rows = await fetchData(orderId);
        renderInvoice(rows, orderId); // Re-render with product data
        els.loading.classList.add('hidden');
    } else {
        els.loading.classList.add('hidden');
    }
};

// Run
document.addEventListener('DOMContentLoaded', init);
