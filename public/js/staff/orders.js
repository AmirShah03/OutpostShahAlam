const API_URL = window.location.origin;
let token = null;
let currentUser = null;
let staffOrders = [];

document.addEventListener('DOMContentLoaded', () => {
    token = localStorage.getItem('token');
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');
    if (!token || !currentUser || !['staff', 'manager'].includes(currentUser.role)) {
        window.location.href = '/';
        return;
    }

    const detailModal = document.getElementById('staffOrderDetailModal');
    if (detailModal) {
        detailModal.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) closeStaffOrderDetailModal();
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeStaffOrderDetailModal();
    });

    loadOrders();
});

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

async function loadOrders() {
    try {
        const status = document.getElementById('orderStatusFilter').value;
        const orderIdInput = document.getElementById('orderIdFilter');
        const dateInput = document.getElementById('orderDateFilter');
        const orderId = orderIdInput ? orderIdInput.value.trim() : '';
        const orderDate = dateInput ? dateInput.value : '';
        const container = document.getElementById('ordersList');
        let url = `${API_URL}/api/orders`;
        const params = new URLSearchParams();
        if (status) params.append('status', status);
        if (orderId) params.append('orderId', orderId);
        if (orderDate) {
            params.append('dateStart', new Date(`${orderDate}T00:00:00`).toISOString());
            params.append('dateEnd', new Date(`${orderDate}T23:59:59.999`).toISOString());
        }
        if (params.toString()) url += `?${params.toString()}`;

        const response = await fetch(url, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        const orders = data.orders || [];
        staffOrders = orders;

        if (orders.length === 0) {
            const hasFilters = !!(status || orderId || orderDate);
            container.innerHTML = `<div class="empty-state"><i class="fas fa-box-open"></i><p>${hasFilters ? 'No orders match the selected filters' : 'No orders found'}</p></div>`;
            return;
        }

        container.innerHTML = `
            <div class="staff-table-wrap">
                <table class="staff-table">
                    <thead>
                        <tr>
                            <th>Order</th>
                            <th>Customer</th>
                            <th>Items</th>
                            <th>Total</th>
                            <th>Status</th>
                            <th>Shipment</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${orders.map(order => {
                            const shipment = order.shipment;
                            const currentTracking = shipment?.tracking_number || '';
                            const itemCount = order.items?.length || 0;
                            const cancelReq = order.cancellationRequest;
                            const pendingReq = order.pendingCancellationRequest || (cancelReq?.status === 'pending' ? cancelReq : null);

                            let cancelBadge = '';
                            const shownCancel = pendingReq || cancelReq;
                            if (shownCancel) {
                                const cs = shownCancel.status;
                                const cls = cs === 'pending' ? 'badge-warning' : cs === 'approved' ? 'badge-success' : 'badge-danger';
                                cancelBadge = `<br><span class="status-badge ${cls}" style="margin-top:3px;display:inline-block;">Cancel ${cs}</span>`;
                            }

                            const shipHtml = shipment
                                ? `<input type="text" class="tbl-tracking" id="tracking_${order.id}" value="${escapeHtml(currentTracking)}" placeholder="Shipment no." ${['delivered','cancelled','cancellation_requested'].includes(order.status) ? 'disabled' : ''}>`
                                : '<span class="tbl-sub">—</span>';

                            // A pending cancellation must be approved/rejected first —
                            // otherwise changing the status here silently overrides the customer's request.
                            const pendingCancel = !!pendingReq;
                            const terminal = ['cancelled', 'delivered'].includes(order.status);

                            const statusSelect = pendingCancel
                                ? `<select class="tbl-select" disabled title="Process the cancellation request first">
                                       <option value="cancellation_requested" selected>Cancellation Requested</option>
                                   </select>`
                                : `<select class="tbl-select" onchange="updateOrderStatus('${order.id}', this.value)" ${terminal ? 'disabled' : ''}>
                                       <option value="pending" ${order.status === 'pending' ? 'selected' : ''}>Pending</option>
                                       <option value="pending_verification" ${order.status === 'pending_verification' ? 'selected' : ''}>Pending Verification</option>
                                       <option value="processing" ${order.status === 'processing' ? 'selected' : ''}>Processing</option>
                                       <option value="packed" ${order.status === 'packed' ? 'selected' : ''}>Packed</option>
                                       <option value="out_for_delivery" ${order.status === 'out_for_delivery' ? 'selected' : ''}>Out for Delivery</option>
                                       <option value="delivered" ${order.status === 'delivered' ? 'selected' : ''}>Delivered</option>
                                       <option value="cancellation_requested" ${order.status === 'cancellation_requested' ? 'selected' : ''}>Cancellation Requested</option>
                                       <option value="cancelled" ${order.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
                                   </select>`;

                            const cancelActions = pendingCancel ? `
                                <button class="btn btn-approve" onclick="processOrderCancel('${pendingReq.id}', 'approve')"><i class="fas fa-check"></i> Approve</button>
                                <button class="btn btn-reject" onclick="processOrderCancel('${pendingReq.id}', 'reject')"><i class="fas fa-times"></i> Reject</button>
                            ` : '';

                            const actionNote = (!pendingCancel && terminal)
                                ? `<span class="tbl-sub">${order.status === 'cancelled' ? 'Cancelled' : 'Completed'}</span>`
                                : '';

                            return `<tr>
                                <td>
                                    <button class="order-link" onclick="showStaffOrderDetail('${order.id}')" title="View order details">#${escapeHtml(order.order_number)}</button>
                                    <br><span class="tbl-sub">${new Date(order.created_at).toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })}</span>
                                </td>
                                <td>${order.user?.full_name || 'N/A'}<br><span class="tbl-sub">${order.user?.email || ''}</span></td>
                                <td>${itemCount} item${itemCount !== 1 ? 's' : ''}</td>
                                <td><strong>RM ${parseFloat(order.total_amount).toFixed(2)}</strong></td>
                                <td>
                                    <span class="status-badge status-${order.status}">${order.status.replace(/_/g, ' ').toUpperCase()}</span>
                                    ${cancelBadge}
                                </td>
                                <td>${shipHtml}</td>
                                <td class="tbl-actions">
                                    ${statusSelect}
                                    ${cancelActions}
                                    ${actionNote}
                                    ${order.status === 'pending_verification' ? `
                                        <button class="btn btn-verify" onclick="verifyPayment('${order.id}', 'verified')">Verify</button>
                                        <button class="btn btn-reject-sm" onclick="verifyPayment('${order.id}', 'rejected')">Reject</button>
                                    ` : ''}
                                    <button class="btn btn-delete" onclick="deleteOrder('${order.id}')" title="Delete"><i class="fas fa-trash"></i></button>
                                </td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>`;

    } catch (error) {
        console.error('Error loading orders:', error);
        staffOrders = [];
        document.getElementById('ordersList').innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-triangle" style="color:var(--red-light);"></i><p style="color:#e17055;">Failed to load orders</p></div>';
    }
}

function clearStaffOrderFilters() {
    const statusFilter = document.getElementById('orderStatusFilter');
    const orderIdInput = document.getElementById('orderIdFilter');
    const dateInput = document.getElementById('orderDateFilter');
    if (statusFilter) statusFilter.value = '';
    if (orderIdInput) orderIdInput.value = '';
    if (dateInput) dateInput.value = '';
    loadOrders();
}

function showStaffOrderDetail(orderId) {
    const order = staffOrders.find(o => o.id === orderId);
    if (!order) return;

    const created = new Date(order.created_at);
    const createdValid = !Number.isNaN(created.getTime());
    const setValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setValue('staffOrderDetailNumber', order.order_number || order.id);
    setValue('staffOrderDetailDate', createdValid ? created.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
    setValue('staffOrderDetailTime', createdValid ? created.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' }) : '–');
    const formatStatus = value => String(value || 'pending').replace(/_/g, ' ');
    setValue('staffOrderDetailAmount', `RM ${parseFloat(order.total_amount).toFixed(2)}`);
    setValue('staffOrderDetailPaymentStatus', formatStatus(order.payment_status));
    setValue('staffOrderDetailDeliveryStatus', formatStatus((order.shipment && order.shipment.status) || order.status));

    const modal = document.getElementById('staffOrderDetailModal');
    if (modal) {
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
}

function closeStaffOrderDetailModal() {
    const modal = document.getElementById('staffOrderDetailModal');
    if (modal) { modal.classList.remove('active'); document.body.style.overflow = ''; }
}

async function updateOrderStatus(orderId, status) {
    try {
        const trackingInput = document.getElementById(`tracking_${orderId}`);
        const tracking_number = trackingInput ? trackingInput.value.trim() : '';
        const body = { status };
        if (tracking_number) body.tracking_number = tracking_number;
        const response = await fetch(`${API_URL}/api/orders/${orderId}/status`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(body)
        });
        const data = await response.json();
        if (response.ok) {
            showNotification('Order status updated!');
            loadOrders();
        } else {
            showNotification(data.message || 'Failed to update', 'error');
        }
    } catch (error) {
        showNotification('Failed to update status', 'error');
    }
}

// Approve/reject a customer's cancellation request directly from the Orders table
async function processOrderCancel(requestId, action) {
    if (!confirm(`${action === 'approve' ? 'Approve' : 'Reject'} this cancellation request?`)) return;
    const notes = prompt('Staff notes (optional):') || '';
    try {
        const response = await fetch(`${API_URL}/api/cancellation/${requestId}/process`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ action, staff_notes: notes })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification(`Cancellation ${action}d successfully!`);
            loadOrders();
        } else {
            showNotification(data.message || 'Failed to process cancellation', 'error');
        }
    } catch (error) {
        showNotification('Failed to process cancellation', 'error');
    }
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

async function verifyPayment(orderId, status) {
    try {
        const response = await fetch(`${API_URL}/api/payment/${orderId}/verify`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ status })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification(`Payment ${status}!`);
            loadOrders();
        } else {
            showNotification(data.message || 'Failed to verify', 'error');
        }
    } catch (error) {
        showNotification('Failed to verify payment', 'error');
    }
}

async function deleteOrder(orderId) {
    if (!confirm('Delete this order?')) return;
    try {
        const response = await fetch(`${API_URL}/api/orders/${orderId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
            showNotification('Order deleted!');
            loadOrders();
        } else {
            showNotification('Failed to delete', 'error');
        }
    } catch (error) {
        showNotification('Failed to delete', 'error');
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
    window.notificationTimeout = setTimeout(() => { notification.classList.remove('show'); }, 3000);
}
