const API_URL = window.location.origin;
let token = null;
let currentUser = null;

document.addEventListener('DOMContentLoaded', () => {
    token = localStorage.getItem('token');
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');
    if (!token || !currentUser || !['staff', 'manager'].includes(currentUser.role)) {
        window.location.href = '/';
        return;
    }
    loadShipments();
});

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

async function loadShipments() {
    try {
        const response = await fetch(`${API_URL}/api/orders`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        const orders = data.orders || [];
        const shipments = orders.filter(o => o.shipment);
        const container = document.getElementById('shipmentsList');

        if (shipments.length === 0) {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-truck"></i><p>No shipments found</p></div>';
            return;
        }

        container.innerHTML = `
            <div class="staff-table-wrap">
                <table class="staff-table">
                    <thead>
                        <tr>
                            <th>Order</th>
                            <th>Customer</th>
                            <th>Carrier</th>
                            <th>Tracking No.</th>
                            <th>Expected</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${shipments.map(order => {
                            const s = order.shipment;
                            const estDate = s.estimated_delivery
                                ? new Date(s.estimated_delivery).toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })
                                : '—';
                            const estTime = s.expected_delivery_time || '';
                            const statusClass = s.status === 'pending' ? 'badge-warning' : s.status === 'packed' ? 'status-packed' : s.status === 'out_for_delivery' ? 'status-out_for_delivery' : s.status === 'delivered' ? 'status-delivered' : 'badge-danger';
                            return `<tr>
                                <td><strong>#${order.order_number}</strong><br><span class="tbl-sub">${new Date(order.created_at).toLocaleDateString('en-MY', { day:'numeric', month:'short' })}</span></td>
                                <td>${order.user?.full_name || 'N/A'}<br><span class="tbl-sub">${order.user?.email || ''}</span></td>
                                <td>${s.carrier || '<span class="tbl-sub">—</span>'}</td>
                                <td><span class="tbl-tracking-display">${s.tracking_number || '<span class="tbl-sub">—</span>'}</span></td>
                                <td><span class="tbl-date">${estDate}</span>${estTime ? `<br><span class="tbl-sub">by ${estTime}</span>` : ''}</td>
                                <td><span class="status-badge ${statusClass}">${(s.status || 'pending').toUpperCase()}</span></td>
                                <td class="tbl-actions">
                                    ${['cancelled', 'delivered'].includes(s.status)
                                        ? `<span class="status-badge ${statusClass}">${(s.status || '').toUpperCase()}</span>`
                                        : ''}
                                    <button class="btn btn-edit" onclick="openShipmentModal('${order.id}')"><i class="fas fa-edit"></i> Update</button>
                                </td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>`;

    } catch (error) {
        console.error('Error loading shipments:', error);
        document.getElementById('shipmentsList').innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-triangle" style="color:var(--red-light);"></i><p style="color:#e17055;">Failed to load</p></div>';
    }
}

function openShipmentModal(orderId) {
    document.getElementById('shipUpdateOrderId').value = orderId;
    document.getElementById('shipUpdateTracking').value = '';
    document.getElementById('shipUpdateCarrier').value = '';
    document.getElementById('shipUpdateStatus').value = 'pending';
    document.getElementById('shipmentModal').classList.add('active');
}

async function submitShipmentUpdate() {
    const orderId = document.getElementById('shipUpdateOrderId').value;
    const tracking_number = document.getElementById('shipUpdateTracking').value.trim();
    const carrier = document.getElementById('shipUpdateCarrier').value.trim();
    const status = document.getElementById('shipUpdateStatus').value;
    if (!tracking_number) {
        showNotification('Tracking number is required', 'error');
        return;
    }
    try {
        const response = await fetch(`${API_URL}/api/shipment/order/${orderId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ tracking_number, carrier, status })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification('Shipment updated!');
            closeModal('shipmentModal');
            loadShipments();
        } else {
            showNotification(data.message || 'Failed to update', 'error');
        }
    } catch (error) {
        showNotification('Failed to update shipment', 'error');
    }
}

function closeModal(id) {
    document.getElementById(id).classList.remove('active');
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    const messageEl = document.getElementById('notificationMessage');
    if (window.notificationTimeout) clearTimeout(window.notificationTimeout);
    messageEl.textContent = message;
    notification.className = 'notification';
    if (type === 'error') notification.classList.add('error');
    notification.classList.add('show');
    window.notificationTimeout = setTimeout(() => { notification.classList.remove('show'); }, 3000);
}
