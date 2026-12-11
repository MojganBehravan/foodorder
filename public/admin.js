import { initializeApp } from "https://www.gstatic.com/firebasejs/9.0.0/firebase-app.js";
import { getAuth, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/9.0.0/firebase-auth.js";
import { getFirestore, doc, getDoc, collection, getDocs, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/9.0.0/firebase-firestore.js";
import { firebaseConfig } from "./firebaseConfig.js";

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Must match the list in firestore.rules
const ORDER_STATUSES = ["Pending", "Preparing", "Out for delivery", "Delivered", "Cancelled"];

// NOTE: this check only controls what the page shows. The real protection
// is in firestore.rules, which refuses non-admins on the server.
async function checkAdmin(uid) {
    try {
        const adminDoc = await getDoc(doc(db, "admins", uid));
        return adminDoc.exists();
    } catch (error) {
        console.error("Error checking admin status:", error);
        return false;
    }
}

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "adminLogin.html";
        return;
    }
    const isAdmin = await checkAdmin(user.uid);
    if (!isAdmin) {
        alert("Access denied. Admins only.");
        await signOut(auth);
        window.location.href = "adminLogin.html";
        return;
    }
    document.getElementById("logout-btn").onclick = async () => {
        await signOut(auth);
        window.location.href = "adminLogin.html";
    };
    loadOrders();
});

// Small helper: make a <td> whose content is plain text (never parsed as HTML).
function textCell(value) {
    const td = document.createElement("td");
    td.textContent = value == null ? "" : String(value);
    return td;
}

function messageRow(tbody, message) {
    const tr = document.createElement("tr");
    const td = textCell(message);
    td.colSpan = 7;
    tr.appendChild(td);
    tbody.appendChild(tr);
}

async function loadOrders() {
    const orderTable = document.getElementById("order-table").querySelector("tbody");
    orderTable.replaceChildren();

    try {
        const querySnapshot = await getDocs(collection(db, "orders"));

        if (querySnapshot.empty) {
            messageRow(orderTable, "No orders available.");
            return;
        }

        querySnapshot.forEach((orderDoc) => {
            const order = orderDoc.data();
            const quantity = Number(order.quantity) || 0;

            const row = document.createElement("tr");
            row.appendChild(textCell(orderDoc.id));
            row.appendChild(textCell(order.address || "N/A"));
            row.appendChild(textCell(order.item));
            row.appendChild(textCell(quantity));
            row.appendChild(textCell(`$${(quantity * 10).toFixed(2)}`));

            // Status: a fixed drop-down instead of free-text HTML editing
            const statusTd = document.createElement("td");
            const select = document.createElement("select");
            const statuses = ORDER_STATUSES.includes(order.status)
                ? ORDER_STATUSES
                : [order.status, ...ORDER_STATUSES];
            statuses.forEach((s) => {
                const opt = document.createElement("option");
                opt.value = s;
                opt.textContent = s;
                if (s === order.status) opt.selected = true;
                select.appendChild(opt);
            });
            statusTd.appendChild(select);
            row.appendChild(statusTd);

            // Actions
            const actionsTd = document.createElement("td");
            const saveBtn = document.createElement("button");
            saveBtn.className = "btn edit-btn";
            saveBtn.textContent = "Save";
            saveBtn.addEventListener("click", () => saveOrderStatus(orderDoc.id, select.value));

            const deleteBtn = document.createElement("button");
            deleteBtn.className = "btn delete-btn";
            deleteBtn.textContent = "Delete";
            deleteBtn.addEventListener("click", () => deleteOrder(orderDoc.id));

            actionsTd.append(saveBtn, " ", deleteBtn);
            row.appendChild(actionsTd);

            orderTable.appendChild(row);
        });
    } catch (error) {
        console.error("Error loading orders:", error);
        orderTable.replaceChildren();
        messageRow(orderTable, "Failed to load orders.");
    }
}

async function saveOrderStatus(orderId, newStatus) {
    if (!ORDER_STATUSES.includes(newStatus)) {
        alert("Please choose a valid status.");
        return;
    }
    try {
        await updateDoc(doc(db, "orders", orderId), { status: newStatus });
        alert("Order status updated successfully.");
    } catch (error) {
        console.error("Error updating order:", error);
        alert("Could not update the order.");
    }
}

async function deleteOrder(orderId) {
    if (!confirm("Are you sure you want to delete this order?")) return;
    try {
        await deleteDoc(doc(db, "orders", orderId));
        alert("Order deleted successfully.");
        loadOrders();
    } catch (error) {
        console.error("Error deleting order:", error);
        alert("Could not delete the order.");
    }
}
