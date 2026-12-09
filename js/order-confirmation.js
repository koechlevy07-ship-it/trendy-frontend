// ============================================================
// ORDER CONFIRMATION PAGE — Trendy Wardrobe
// ============================================================

function $(id) { return document.getElementById(id); }

function escHtml(str) {
    if (str == null) return '';
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function getToken() { return localStorage.getItem('token'); }
function getUser() { const u = localStorage.getItem('user'); return u ? JSON.parse(u) : null; }
function isLoggedIn() { return !!getToken(); }

async function authFetch(url, opts = {}) {
    const token = getToken();
    if (!token) throw new Error('Please sign in to view your order.');
    const headers = { ...(opts.headers || {}), 'Authorization': `Bearer ${token}` };
    const res = await fetch(url, { ...opts, headers });
    if (!res.ok) {
        let message = '';
        try {
            const payload = await res.json();
            message = payload && payload.message ? payload.message : '';
        } catch (e) { /* response was not JSON */ }
        const fallback = res.status === 401
            ? 'Your session has expired. Please sign in again.'
            : res.status === 403
                ? 'You do not have access to this order.'
                : res.status === 404
                    ? 'Order not found.'
                    : 'Could not load order details. Please try again.';
        const error = new Error(res.status >= 500 ? fallback : (message || fallback));
        error.status = res.status;
        throw error;
    }
    return res;
}

function showToast(msg, type) {
    const toast = $('toast');
    const msgEl = $('toastMessage');
    if (!toast || !msgEl) return;
    msgEl.textContent = msg;
    toast.className = 'toast';
    if (type) toast.classList.add(type);
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), 4000);
}
$('toastClose')?.addEventListener('click', () => $('toast')?.classList.remove('show'));

// ============================================================
// LOAD ORDER
// ============================================================

async function loadOrder() {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('id');
    const orderNumber = params.get('number');

    if (!orderId && !orderNumber) {
        showError('No order reference provided.');
        return;
    }

    if (!isLoggedIn()) {
        showError('Please sign in to view your order.');
        return;
    }

    async function fetchOrder(url) {
        const res = await authFetch(url);
        const data = await res.json().catch(() => ({}));
        return data.data || data.order || data;
    }

    let order = null;
    let lastError = null;

    // Prefer the exact order id, but fall back to the order number for links
    // created before ids were stable (or when an old id is no longer valid).
    if (orderId) {
        try {
            order = await fetchOrder(`${API_URL}/orders/${encodeURIComponent(orderId)}`);
            if (!isRenderableOrder(order)) order = null;
        } catch (err) {
            lastError = err;
        }
    }

    if (!order && orderNumber) {
        try {
            order = await fetchOrder(`${API_URL}/orders/number/${encodeURIComponent(orderNumber)}`);
            if (!isRenderableOrder(order)) order = null;
        } catch (err) {
            if (!lastError) lastError = err;
        }
    }

    if (!order) {
        showError((lastError && lastError.message) || 'Order not found.');
        return;
    }

    try {
        renderOrder(order);
    } catch (err) {
        showError('We loaded your order but could not display it. Please contact support.');
    }
}

function showError(msg) {
    const loading = $('confLoading');
    const error = $('confError');
    const message = $('confErrorMessage');
    if (loading) loading.style.display = 'none';
    if (message) message.textContent = msg;
    if (error) error.style.display = 'flex';
}

function toNumber(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function getOrderReference(order) {
    if (!order) return '';
    if (order.orderNumber) return String(order.orderNumber);
    if (order._id) return String(order._id).slice(-8).toUpperCase();
    return '';
}

function isRenderableOrder(order) {
    if (!order || typeof order !== 'object') return false;
    return Boolean(order._id || order.orderNumber || order.status || Array.isArray(order.items));
}

function getPaymentLabel(paymentMethod) {
    let key = paymentMethod;
    if (key && typeof key === 'object') key = key.type || key.label || key.value || '';
    const raw = key == null ? '' : String(key).trim();
    const labels = {
        'cash': 'Cash on Delivery',
        'cash-on-delivery': 'Cash on Delivery',
        'cash_on_delivery': 'Cash on Delivery',
        'whatsapp': 'WhatsApp Ordering',
        'mpesa': 'M-Pesa',
        'm-pesa': 'M-Pesa',
        'card': 'Card Payment',
        'card-payment': 'Card Payment',
        'bank': 'Bank Transfer',
        'bank-transfer': 'Bank Transfer',
        'paypal': 'PayPal',
        'stripe': 'Stripe'
    };
    return labels[raw.toLowerCase()] || raw || 'Cash on Delivery';
}

function renderOrder(order) {
    $('confLoading').style.display = 'none';
    $('confContent').style.display = 'block';

    // Order ID
    const orderReference = getOrderReference(order);
    $('confOrderNumber').textContent = orderReference ? `#${orderReference}` : 'Order details';

    // Date
    const created = order.createdAt ? new Date(order.createdAt) : null;
    $('confOrderDate').textContent = created && !isNaN(created.getTime())
        ? created.toLocaleDateString('en-KE', {
            year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
        })
        : 'Date unavailable';

    // Status
    const status = String(order.status || 'pending').toLowerCase();
    const statusDetail = $('confStatusDetail');
    const statusBadge = statusDetail?.querySelector('.conf-status-badge');
    if (statusBadge) {
        statusBadge.className = `conf-status-badge ${status.replace(/\s+/g, '-')}`;
        statusBadge.textContent = status.replace(/-/g, ' ');
    }

    const statusMsg = {
        'pending': 'Your order has been placed and is awaiting confirmation.',
        'confirmed': 'Your order has been confirmed and is being prepared.',
        'processing': 'Your order is being processed.',
        'packed': 'Your order has been packed and ready for shipping.',
        'shipped': 'Your order has been shipped.',
        'out-for-delivery': 'Your order is out for delivery.',
        'delivered': 'Your order has been delivered.',
        'cancelled': 'This order has been cancelled.',
        'refunded': 'This order has been refunded.'
    };
    const detailSpan = statusDetail ? statusDetail.querySelector('span:last-child') : null;
    if (detailSpan) detailSpan.textContent = statusMsg[status] || '';

    // Status timeline bar
    const statusMap = {
        'pending': 0, 'confirmed': 1, 'processing': 2, 'packed': 2,
        'shipped': 3, 'out-for-delivery': 3, 'delivered': 4,
        'cancelled': -1, 'refunded': -1
    };
    const currentStep = statusMap[status] !== undefined ? statusMap[status] : 0;

    document.querySelectorAll('.conf-status-step').forEach((el, idx) => {
        el.classList.toggle('active', idx === currentStep);
        el.classList.toggle('completed', idx < currentStep);
    });
    document.querySelectorAll('.conf-status-line').forEach((el, idx) => {
        el.classList.toggle('active', idx < currentStep);
        el.classList.toggle('completed', idx < currentStep);
    });

    // Items
    const items = Array.isArray(order.items) ? order.items : [];
    const itemsEl = $('confItems');
    if (itemsEl) {
        itemsEl.innerHTML = items.map(item => {
            const product = item.productId && typeof item.productId === 'object' ? item.productId : {};
            const image = item.image || (Array.isArray(product.images) ? product.images[0] : '') || '';
            const name = item.name || product.name || 'Product';
            const qty = toNumber(item.quantity, 1) || 1;
            const img = image ? getImageUrl(image, 200) : 'https://placehold.co/60x75/FAF9F6/C8A35A?text=P';
            const meta = [item.size, item.color].filter(Boolean).join(' / ');
            return `
                <div class="conf-item">
                    <img src="${img}" alt="${escHtml(name)}" loading="lazy" />
                    <div class="conf-item-info">
                        <div class="conf-item-name">${escHtml(name)}</div>
                        ${meta ? `<div class="conf-item-meta">${escHtml(meta)}</div>` : ''}
                        <div class="conf-item-qty">Qty: ${qty}</div>
                    </div>
                    <div class="conf-item-price">Ksh ${(toNumber(item.price) * qty).toLocaleString()}</div>
                </div>`;
        }).join('');
    }

    // Address
    const addr = order.shippingAddress && typeof order.shippingAddress === 'object' ? order.shippingAddress : {};
    const streetLine = [addr.street || addr.address, addr.apartment].filter(Boolean).map(escHtml).join(', ');
    const cityLine = [addr.city, addr.county].filter(Boolean).map(escHtml).join(', ') + (addr.postalCode ? ' ' + escHtml(addr.postalCode) : '');
    const addrHtml = `
        <strong>${escHtml(addr.fullName || '')}</strong><br />
        ${addr.phone ? escHtml(addr.phone) + '<br />' : ''}
        ${streetLine ? streetLine + '<br />' : ''}
        ${cityLine ? cityLine + '<br />' : ''}
        ${addr.deliveryInstructions ? '<em>Note: ' + escHtml(addr.deliveryInstructions) + '</em>' : ''}
    `;
    const addressEl = $('confAddress');
    if (addressEl) addressEl.innerHTML = addrHtml;

    // Delivery
    const rawDelivery = order.deliveryMethod;
    const del = rawDelivery && typeof rawDelivery === 'object' ? rawDelivery : {};
    const deliveryLabel = del.label || (typeof rawDelivery === 'string' ? rawDelivery : '') || 'Standard Delivery';
    const deliveryFee = toNumber(order.deliveryFee, toNumber(del.fee));
    const deliveryEl = $('confDelivery');
    if (deliveryEl) {
        deliveryEl.innerHTML = `
            <strong>${escHtml(deliveryLabel)}</strong><br />
            ${del.estimatedDays ? escHtml(del.estimatedDays) + '<br />' : ''}
            ${del.provider ? escHtml(del.provider) + '<br />' : ''}
            Fee: ${deliveryFee > 0 ? 'Ksh ' + deliveryFee.toLocaleString() : 'Free'}
        `;
    }

    // Payment
    const paymentEl = $('confPayment');
    if (paymentEl) {
        paymentEl.innerHTML = `<strong>${escHtml(getPaymentLabel(order.paymentMethod))}</strong>`;
    }

    // Timeline
    const timeline = Array.isArray(order.timeline) ? order.timeline : [];
    const timelineEl = $('confTimeline');
    if (timelineEl) {
        if (timeline.length > 0) {
            timelineEl.innerHTML = timeline.map(ev => `
                <div class="conf-timeline-item">
                    <div class="conf-timeline-status">${escHtml(ev.status || '')}</div>
                    ${ev.note ? `<div class="conf-timeline-note">${escHtml(ev.note)}</div>` : ''}
                    <div class="conf-timeline-date">${ev.timestamp && !isNaN(new Date(ev.timestamp).getTime()) ? new Date(ev.timestamp).toLocaleString() : ''}</div>
                </div>
            `).join('');
        } else {
            timelineEl.innerHTML = '<div style="color:var(--text-secondary);font-size:0.85rem;">No timeline events.</div>';
        }
    }

    // Sidebar summary
    const subtotal = toNumber(order.subtotal);
    const delivery = toNumber(order.deliveryFee);
    const discount = toNumber(order.couponDiscount) || toNumber(order.discount);
    const total = toNumber(order.total);

    const summarySubtotal = $('confSummarySubtotal');
    if (summarySubtotal) summarySubtotal.textContent = `Ksh ${subtotal.toLocaleString()}`;
    const summaryDelivery = $('confSummaryDelivery');
    if (summaryDelivery) summaryDelivery.textContent = delivery > 0 ? `Ksh ${delivery.toLocaleString()}` : 'Free';

    const discRow = $('confSummaryDiscountRow');
    if (discRow) {
        if (discount > 0) {
            discRow.style.display = 'flex';
            const discountEl = $('confSummaryDiscount');
            if (discountEl) discountEl.textContent = `- Ksh ${discount.toLocaleString()}`;
        } else {
            discRow.style.display = 'none';
        }
    }

    const summaryTotal = $('confSummaryTotal');
    if (summaryTotal) summaryTotal.textContent = `Ksh ${total.toLocaleString()}`;

    // Payment status
    const payStatus = $('confPaymentStatus')?.querySelector('.conf-status-badge');
    if (payStatus) {
        const paymentDetails = order.paymentDetails && typeof order.paymentDetails === 'object' ? order.paymentDetails : {};
        const ps = String(paymentDetails.paymentStatus || 'pending').toLowerCase();
        payStatus.className = `conf-status-badge ${ps.replace(/\s+/g, '-')}`;
        payStatus.textContent = ps;
    }
}

// ============================================================
// INIT
// ============================================================
document.addEventListener('DOMContentLoaded', loadOrder);


// Hide floating WhatsApp on this page to avoid covering CTAs
 document.addEventListener('DOMContentLoaded', function(){ var wa=document.querySelector('.floating-whatsapp'); if(wa){ wa.style.display='none'; } });
