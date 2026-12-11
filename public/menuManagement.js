import { initializeApp } from "https://www.gstatic.com/firebasejs/9.0.0/firebase-app.js";
import { getAuth, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/9.0.0/firebase-auth.js";
import { getFirestore, collection, getDocs, getDoc, addDoc, updateDoc, deleteDoc, doc } from "https://www.gstatic.com/firebasejs/9.0.0/firebase-firestore.js";
import { firebaseConfig } from "./firebaseConfig.js";

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Only allow http(s) image links (blocks javascript:, data: etc.)
function safeImageUrl(value) {
    try {
        const url = new URL(String(value), window.location.href);
        return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
        return null;
    }
}

// Page guard. The real protection is firestore.rules; this just keeps
// non-admins from seeing the page.
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "adminLogin.html";
        return;
    }
    let isAdmin = false;
    try {
        isAdmin = (await getDoc(doc(db, "admins", user.uid))).exists();
    } catch (error) {
        console.error("Error checking admin status:", error);
    }
    if (!isAdmin) {
        alert("Access denied. Admins only.");
        await signOut(auth);
        window.location.href = "adminLogin.html";
        return;
    }
    loadMenuItems();
});

document.getElementById("logout-btn").addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "adminLogin.html";
});

function editableCell(field, value) {
    const td = document.createElement("td");
    td.dataset.field = field;
    td.textContent = value == null ? "" : String(value);
    td.setAttribute("contenteditable", "false");
    return td;
}

async function loadMenuItems() {
    const menuTable = document.getElementById("menu-table").querySelector("tbody");
    menuTable.replaceChildren();

    try {
        const querySnapshot = await getDocs(collection(db, "foods"));
        querySnapshot.forEach((foodDoc) => {
            const food = foodDoc.data();
            const row = document.createElement("tr");

            row.appendChild(editableCell("name", food.name));
            row.appendChild(editableCell("description", food.description));
            row.appendChild(editableCell("price", food.price));

            const imgTd = document.createElement("td");
            const src = safeImageUrl(food.image);
            if (src) {
                const img = document.createElement("img");
                img.src = src;
                img.width = 50;
                img.alt = "";
                imgTd.appendChild(img);
            }
            row.appendChild(imgTd);

            const actionsTd = document.createElement("td");
            const editBtn = document.createElement("button");
            editBtn.className = "btn btn-edit";
            editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => toggleEditMenu(foodDoc.id, row, editBtn));

            const deleteBtn = document.createElement("button");
            deleteBtn.className = "btn btn-delete";
            deleteBtn.textContent = "Delete";
            deleteBtn.addEventListener("click", () => deleteMenuItem(foodDoc.id));

            actionsTd.append(editBtn, " ", deleteBtn);
            row.appendChild(actionsTd);
            menuTable.appendChild(row);
        });
    } catch (error) {
        console.error("Error loading menu:", error);
    }
}

// Called from the "Add to Menu" button in menuManagement.html
window.addMenuItem = async function addMenuItem() {
    const name = document.getElementById("menu-name").value.trim();
    const description = document.getElementById("menu-description").value.trim();
    const price = parseFloat(document.getElementById("menu-price").value);
    const image = safeImageUrl(document.getElementById("menu-image").value.trim());

    if (!name || !description || !Number.isFinite(price) || price < 0) {
        alert("Please fill in all fields with valid values.");
        return;
    }
    if (!image) {
        alert("Image URL must start with http:// or https://");
        return;
    }

    try {
        await addDoc(collection(db, "foods"), { name, description, price, image });
        alert("Menu item added successfully!");
        loadMenuItems();
    } catch (error) {
        console.error("Error adding menu item:", error);
        alert("Could not add the menu item.");
    }
};

function toggleEditMenu(menuId, row, button) {
    const startEditing = button.textContent === "Edit";
    row.querySelectorAll("[data-field]").forEach((cell) => {
        cell.setAttribute("contenteditable", startEditing ? "plaintext-only" : "false");
        cell.style.border = startEditing ? "2px solid blue" : "1px solid #ddd";
    });
    if (startEditing) {
        button.textContent = "Save";
    } else {
        saveMenuChanges(menuId, row);
        button.textContent = "Edit";
    }
}

async function saveMenuChanges(menuId, row) {
    const newName = row.querySelector('[data-field="name"]').textContent.trim();
    const newDescription = row.querySelector('[data-field="description"]').textContent.trim();
    const newPrice = parseFloat(row.querySelector('[data-field="price"]').textContent.replace("$", "").trim());

    if (!newName || !Number.isFinite(newPrice) || newPrice < 0) {
        alert("Please enter a valid name and price.");
        return;
    }

    try {
        await updateDoc(doc(db, "foods", menuId), { name: newName, description: newDescription, price: newPrice });
        alert("Menu item updated successfully!");
    } catch (error) {
        console.error("Error updating menu:", error);
        alert("Could not update the menu item.");
    }
}

async function deleteMenuItem(menuId) {
    if (!confirm("Are you sure you want to delete this item?")) return;
    try {
        await deleteDoc(doc(db, "foods", menuId));
        alert("Menu item deleted!");
        loadMenuItems();
    } catch (error) {
        console.error("Error deleting menu item:", error);
        alert("Could not delete the menu item.");
    }
}
