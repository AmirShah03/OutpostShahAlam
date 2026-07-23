const API_URL = window.location.origin;
let currentUser = null;
let token = null;
let cart = [];
let loyaltyBalance = 0;
let loyaltyUsed = 0;
let subtotal = 0;
let tax = 0;
let deliveryFee = 10.00;
let totalAmount = 0;
let appliedLoyaltyDiscount = 0;

document.addEventListener('DOMContentLoaded', () => {
    const storedToken = localStorage.getItem('token');
    const storedUser = localStorage.getItem('user');

    if (!storedToken || !storedUser) {
        window.location.href = '/';
        return;
    }

    token = storedToken;
    currentUser = JSON.parse(storedUser);

    document.getElementById('checkoutName').value = currentUser.full_name || '';
    document.getElementById('checkoutPhone').value = currentUser.phone_number || '';
    document.getElementById('checkoutAddress').value = currentUser.address || '';

    loadCartAndLoyalty();
});

function selectPayment(method) {
    document.querySelectorAll('.payment-option').forEach(o => o.classList.remove('selected'));
    document.querySelector(`.payment-option input[value="${method}"]`).closest('.payment-option').classList.add('selected');
    document.querySelector(`.payment-option input[value="${method}"]`).checked = true;

    document.getElementById('cardPayment').style.display = method === 'card' ? 'block' : 'none';
    document.getElementById('fpxPayment').style.display = method === 'fpx' ? 'block' : 'none';
}

async function loadCartAndLoyalty() {
    try {
        const selectedIndices = JSON.parse(sessionStorage.getItem('checkoutItems') || '[]');

        const response = await fetch(`${API_URL}/api/cart`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();

        if (response.ok && data.items && data.items.length > 0) {
            let items = data.items.map((item, index) => ({
                id: item.product_id,
                cart_item_id: item.id,
                name: item.product ? item.product.name : 'Product',
                price: parseFloat(item.product ? item.product.price : 0),
                quantity: item.quantity,
                size: item.size || null,
                index: index
            }));

            // If specific items were selected for checkout
            if (selectedIndices.length > 0) {
                cart = items.filter((_, i) => selectedIndices.includes(i));
            } else {
                cart = items;
            }
        } else {
            showNotification('Your cart is empty', 'error');
            setTimeout(() => { window.location.href = '/'; }, 1500);
            return;
        }

        // Load loyalty points
        try {
            const lpResp = await fetch(`${API_URL}/api/loyalty`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const lpData = await lpResp.json();
            if (lpResp.ok) {
                loyaltyBalance = lpData.balance || 0;
                const loyaltySection = document.getElementById('loyaltySection');
                if (loyaltyBalance > 0) {
                    loyaltySection.style.display = 'block';
                    document.getElementById('checkoutLoyaltyBalance').textContent = loyaltyBalance;
                    document.getElementById('loyaltyBalanceValue').textContent = (loyaltyBalance * 0.10).toFixed(2);
                }
            }
        } catch (e) {}

        renderOrderSummary();
    } catch (error) {
        showNotification('Failed to load cart', 'error');
    }
}

function renderOrderSummary() {
    const container = document.getElementById('checkoutItems');
    subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    deliveryFee = cart.length > 0 ? 10.00 : 0.00;
    tax = subtotal * 0.06;
    const rawTotal = subtotal + deliveryFee + tax;
    const maxLoyaltyDiscount = rawTotal * 0.20;
    const maxLoyaltyPoints = Math.floor(maxLoyaltyDiscount / 0.10);

    let html = '';
    cart.forEach(item => {
        html += `<div class="checkout-item">
            <span class="item-label">${escapeHtml(item.name)} × ${item.quantity}${item.size ? ' (' + item.size + ')' : ''}</span>
            <span class="item-value">RM ${(item.price * item.quantity).toFixed(2)}</span>
        </div>`;
    });

    container.innerHTML = html;
    document.getElementById('checkoutSubtotal').textContent = `RM ${subtotal.toFixed(2)}`;
    document.getElementById('checkoutDelivery').textContent = `RM ${deliveryFee.toFixed(2)}`;
    document.getElementById('checkoutTax').textContent = `RM ${tax.toFixed(2)}`;

    if (loyaltyBalance > 0) {
        const maxUsable = Math.min(loyaltyBalance, maxLoyaltyPoints);
        document.getElementById('loyaltyMaxPointsDisplay').textContent = maxUsable;
        document.getElementById('loyaltyMaxValue').textContent = (maxUsable * 0.10).toFixed(2);
        document.getElementById('loyaltyPointsInput').max = maxUsable;
        document.getElementById('loyaltyPointsInput').placeholder = `Max ${maxUsable}`;
    }

    const finalTotal = rawTotal - appliedLoyaltyDiscount;
    totalAmount = finalTotal;
    const totalEl = document.getElementById('checkoutTotal');

    if (appliedLoyaltyDiscount > 0) {
        document.getElementById('loyaltyDiscountRow').style.display = 'flex';
        document.getElementById('checkoutLoyaltyDiscount').textContent = `-RM ${appliedLoyaltyDiscount.toFixed(2)}`;
        totalEl.innerHTML = `<span style="text-decoration:line-through;color:var(--gray-400);font-weight:400;margin-right:8px;">RM ${rawTotal.toFixed(2)}</span> RM ${finalTotal.toFixed(2)}`;
    } else {
        totalEl.textContent = `RM ${finalTotal.toFixed(2)}`;
    }
}

function previewLoyaltyDiscount() {
    const input = document.getElementById('loyaltyPointsInput');
    const points = parseInt(input.value, 10) || 0;
    const previewEl = document.getElementById('loyaltyPreviewDiscount');
    const previewAmt = document.getElementById('loyaltyPreviewAmount');
    if (points > 0) {
        const maxDiscount = (subtotal + deliveryFee + tax) * 0.20;
        const maxPoints = Math.floor(maxDiscount / 0.10);
        const validPoints = Math.min(points, loyaltyBalance, maxPoints);
        if (validPoints > 0) {
            previewAmt.textContent = (validPoints * 0.10).toFixed(2);
            previewEl.style.display = 'block';
            return;
        }
    }
    previewEl.style.display = 'none';
}

function applyLoyaltyPoints() {
    const input = document.getElementById('loyaltyPointsInput');
    const points = parseInt(input.value, 10) || 0;

    if (points <= 0) {
        showNotification('Enter a valid number of points', 'error');
        return;
    }

    const maxDiscount = (subtotal + deliveryFee + tax) * 0.20;
    const maxPoints = Math.floor(maxDiscount / 0.10);
    const pointsToUse = Math.min(points, loyaltyBalance, maxPoints);

    if (pointsToUse <= 0) {
        showNotification('Cannot apply loyalty points for this amount', 'error');
        return;
    }

    loyaltyUsed = pointsToUse;
    appliedLoyaltyDiscount = pointsToUse * 0.10;

    document.getElementById('loyaltyAppliedInfo').style.display = 'block';
    document.getElementById('loyaltyAppliedText').textContent = `${pointsToUse} pts applied (-RM ${appliedLoyaltyDiscount.toFixed(2)})`;
    document.getElementById('loyaltyPointsInput').disabled = true;
    document.querySelector('.checkout-loyalty .apply-btn').style.display = 'none';

    renderOrderSummary();
    showNotification(`Loyalty discount of RM ${appliedLoyaltyDiscount.toFixed(2)} applied!`);
}

function removeLoyaltyPoints() {
    loyaltyUsed = 0;
    appliedLoyaltyDiscount = 0;

    document.getElementById('loyaltyAppliedInfo').style.display = 'none';
    document.getElementById('loyaltyPointsInput').disabled = false;
    document.getElementById('loyaltyPointsInput').value = '0';
    document.querySelector('.checkout-loyalty .apply-btn').style.display = 'inline-block';

    renderOrderSummary();
}

async function placeOrder() {
    const name = document.getElementById('checkoutName').value.trim();
    const phone = document.getElementById('checkoutPhone').value.trim();
    const address = document.getElementById('checkoutAddress').value.trim();
    const paymentMethodRadio = document.querySelector('input[name="paymentMethod"]:checked');
    const paymentMethod = paymentMethodRadio ? paymentMethodRadio.value : 'card';

    if (!name || !phone || !address) {
        showNotification('Please fill in all shipping details', 'error');
        return;
    }

    if (paymentMethod === 'fpx') {
        const fpx = document.getElementById('fpxSelect').value;
        if (!fpx) { showNotification('Please select a bank for FPX', 'error'); return; }
    }

    const btn = document.getElementById('placeOrderBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

    const cartItemIds = cart.map(item => item.cart_item_id);

    try {
        const response = await fetch(`${API_URL}/api/orders`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                shipping_address: address,
                phone_number: phone,
                payment_method: paymentMethod,
                use_loyalty_points: loyaltyUsed,
                cart_item_ids: cartItemIds,
                notes: `Payment: ${paymentMethod === 'fpx' ? 'Online Banking (FPX)' : 'Card'}`
            })
        });

        const data = await response.json();

        if (response.ok) {
            sessionStorage.removeItem('checkoutItems');
            showNotification('Order placed successfully!');
            btn.innerHTML = '<i class="fas fa-check-circle"></i> Order Confirmed!';
            setTimeout(() => { window.location.href = '/'; }, 2000);
        } else {
            showNotification(data.message || 'Failed to place order', 'error');
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-lock"></i> Place Order Now';
        }
    } catch (error) {
        showNotification('Failed to place order', 'error');
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-lock"></i> Place Order Now';
    }
}

function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    const messageEl = document.getElementById('notificationMessage');
    if (window.notificationTimeout) clearTimeout(window.notificationTimeout);
    messageEl.textContent = message;
    notification.className = 'notification';
    if (type === 'error') notification.classList.add('error');
    notification.classList.add('show');
    window.notificationTimeout = setTimeout(() => { notification.classList.remove('show') }, 3000);
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

window.selectPayment = selectPayment;
window.placeOrder = placeOrder;
window.applyLoyaltyPoints = applyLoyaltyPoints;
window.removeLoyaltyPoints = removeLoyaltyPoints;