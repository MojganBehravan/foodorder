// Import Firestore and Authentication functions
import { db, login, logout } from "./auth.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/9.0.0/firebase-firestore.js";

// Elements for authentication and menu
let loginBtn, profileName, logoutBtn, menuGrid;

document.addEventListener("DOMContentLoaded", () => {
    console.log("Page loaded.");

    // Initialize DOM elements
    loginBtn = document.getElementById("login-btn");
    profileName = document.getElementById("user-name");
    logoutBtn = document.getElementById("logout-btn");
    menuGrid = document.getElementById("menu-grid");

    // Always set the login button event
    if (loginBtn) {
        console.log("Setting up login button click event.");
        loginBtn.style.display = "inline-block";
        loginBtn.onclick = () => {
            console.log("Login button clicked. Executing login function.");
            login();
        };
    } else {
        console.error("Login button not found in DOM.");
    }

    // Initial UI state
    showLoggedOutState();

    // Fetch menu items when page loads
    fetchMenu();

});

// Listen for Authentication State Changes
window.addEventListener("auth-state-changed", (event) => {
    const user = event.detail?.user || null;
    console.log("Auth state changed. User:", user);

    if (user) {
        window.currentUserId = user.uid;
        showLoggedInState(user);

    } else {
        window.currentUserId = null;
        showLoggedOutState();

    }
});

// Display Logged In State
function showLoggedInState(user) {
    if (loginBtn) loginBtn.style.display = "none";

    if (profileName) {
        profileName.style.display = "inline-block";
        profileName.textContent = user.displayName;
        profileName.onclick = () => {
            console.log("Navigating to profile page...");
            window.location.href = "profile.html";
        };
    }

    if (logoutBtn) {
        logoutBtn.style.display = "inline-block";
        logoutBtn.onclick = () => logout();
    }
}

// Display Logged Out State
function showLoggedOutState() {
    if (loginBtn) {
        loginBtn.style.display = "inline-block";
        loginBtn.onclick = () => login();
    }

    if (profileName) {
        profileName.style.display = "none";
        profileName.textContent = "";
    }

    if (logoutBtn) logoutBtn.style.display = "none";
}

// Only allow http(s) image links (blocks javascript:, data: etc.)
function safeImageUrl(value) {
    try {
        const url = new URL(String(value), window.location.href);
        return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
        return null;
    }
}

// Fetch Menu Items from Firestore
async function fetchMenu() {
    if (!menuGrid) return;

    menuGrid.innerHTML = "<p>Loading menu...</p>";
    try {
        const querySnapshot = await getDocs(collection(db, "foods"));
        menuGrid.innerHTML = ""; // Clear existing items

        // Build the cards with textContent so menu data can never run as HTML/JS
        querySnapshot.forEach((doc) => {
            const food = doc.data();
            const card = document.createElement("div");
            card.className = "menu-card";

            const src = safeImageUrl(food.image);
            if (src) {
                const img = document.createElement("img");
                img.src = src;
                img.alt = food.name == null ? "" : String(food.name);
                card.appendChild(img);
            }

            const title = document.createElement("h3");
            title.textContent = food.name == null ? "" : String(food.name);
            card.appendChild(title);

            const price = document.createElement("p");
            price.className = "price";
            price.textContent = `$${food.price}`;
            card.appendChild(price);

            menuGrid.appendChild(card);
        });

        if (!menuGrid.hasChildNodes()) {
            menuGrid.innerHTML = "<p>No menu items available.</p>";
        }
    } catch (error) {
        console.error("Error fetching menu:", error);
        menuGrid.innerHTML = "<p>Error loading menu. Please try again later.</p>";
    }
}
/*/ Setup Chatbot Event Listener
function setupChatbotListener() {
        const checkMessenger = setInterval(() => {
        const dfMessenger = document.querySelector("df-messenger");
        if (dfMessenger) {
            console.log("Dialogflow Messenger found, attaching listener...");
            clearInterval(checkMessenger); // Stop checking once found

            dfMessenger.addEventListener("df-request-sent", (event) => {
                console.log("Message sent to Dialogflow", event);

                const userMessage = event.detail?.requestBody?.queryInput?.text?.text;
                console.log("Extracted user message:", userMessage);
                if (userMessage) {
                    sendMessageToChatbot(userMessage);
                }else {
                    console.error("Failed to extract user message from event.");
                }
            });
        }
    }, 1000); // Check every 1 second
}// Call the function when the page loads
document.addEventListener("DOMContentLoaded", () => {
    console.log("Page loaded, setting up chatbot listener...");
    setupChatbotListener();
});
// Chatbot Integration
async function sendMessageToChatbot(message) {
    try {
        const userId = window.currentUserId || "guest";
        console.log("Sending User ID to Chatbot:", userId);

        const response = await fetch("/dialogflowWebhook", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                queryResult: {
                    queryText: message,
                    parameters: { userId: userId }
                },
                originalDetectIntentRequest: { payload: {} }
            }),
        });
        //Check if the response is JSON
        const text = await response.text();
        console.log("Raw response from server:", text);
   try {
            const data = JSON.parse(text);
            console.log("Bot Response:", data.fulfillmentText);
        } catch (error) {
            console.error("Server response is not JSON. Possible issue with API:", text);
        }

    } catch (error) {
        console.error("Error communicating with the chatbot:", error);
    }
}

*/