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
    loadCancellations();
});

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

async function loadCancellations() {
    try {
        const status = document.getElementById('cancelStatusFilter').value;
        let url = `${API_URL}/api/cancellation/requests`;
        if (status) url += `?status=${status}`;

        const response = await fetch(url, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        const requests = data.requests || [];
        const container = document.getElementById('cancellationsList');

        if (requests.length === 0) {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-inbox"></i><p>No cancellation requests</p></div>';
            return;
        }

        container.innerHTML = `
            <div class="staff-table-wrap">
                <table class="staff-table">
                    <thead>
                        <tr>
                            <th>Order</th>
                            <th>Customer</th>
                            <th>Reason</th>
                            <th>Requested</th>
                            <th>Status</th>
                            <th>Staff Notes</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${requests.map(r => {
                            const statusClass = r.status === 'pending' ? 'badge-warning' : r.status === 'approved' ? 'badge-success' : 'badge-danger';
                            return `<tr class="cancel-row-${r.status}">
                                <td><strong>#${r.order?.order_number || r.order_id?.slice(0,8) || '-'}</strong></td>
                                <td>${r.user?.full_name || 'Customer'}<br><span class="tbl-sub">${r.user?.email || ''}</span></td>
                                <td><div class="tbl-reason">${escapeHtml(r.reason)}</div></td>
                                <td><span class="tbl-date">${new Date(r.created_at).toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })}</span><br><span class="tbl-sub">${new Date(r.created_at).toLocaleTimeString('en-MY', { hour:'2-digit', minute:'2-digit' })}</span></td>
                                <td><span class="status-badge ${statusClass}">${r.status.toUpperCase()}</span></td>
                                <td>${r.staff_notes ? escapeHtml(r.staff_notes) : '<span class="tbl-sub">—</span>'}</td>
                                <td class="tbl-actions">
                                    ${r.status === 'pending' ? `
                                        <button class="btn btn-approve" onclick="processCancel('${r.id}', 'approve')"><i class="fas fa-check"></i> Approve</button>
                                        <button class="btn btn-reject" onclick="processCancel('${r.id}', 'reject')"><i class="fas fa-times"></i> Reject</button>
                                    ` : `
                                        <span class="status-badge ${statusClass}">${r.status.toUpperCase()}</span>
                                        <a href="/staff/orders.html" class="btn btn-edit" title="View this order"><i class="fas fa-eye"></i> Order</a>
                                    `}
                                </td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>`;

    } catch (error) {
        console.error('Error loading cancellations:', error);
        document.getElementById('cancellationsList').innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-triangle" style="color:var(--red-light);"></i><p style="color:#e17055;">Failed to load</p></div>';
    }
}

async function processCancel(requestId, action) {
    if (!confirm(`${action === 'approve' ? 'Approve' : 'Reject'} this cancellation?`)) return;
    try {
        const notes = prompt('Staff notes (optional):');
        const response = await fetch(`${API_URL}/api/cancellation/${requestId}/process`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ action, staff_notes: notes || '' })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification(`Cancellation ${action}d successfully!`);
            loadCancellations();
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
