import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import admin from "firebase-admin";
import crypto from "node:crypto";

admin.initializeApp();
const db = admin.firestore();

// Shared secret that Dialogflow sends in the "X-Webhook-Secret" header.
// Set it once with:   firebase functions:secrets:set WEBHOOK_SECRET
// Then add the same value as a header in Dialogflow:
//   Fulfillment -> Webhook -> Headers -> key "X-Webhook-Secret"
const WEBHOOK_SECRET = defineSecret("WEBHOOK_SECRET");

const MAX_QUANTITY = 20;
const MAX_TEXT = 200;
const TRACKING_RE = /TRK-[A-F0-9]{16}/i;

// Constant-time comparison so the secret can't be guessed byte by byte.
function secretMatches(provided, expected) {
    if (typeof provided !== "string" || !expected) return false;
    const a = crypto.createHash("sha256").update(provided).digest();
    const b = crypto.createHash("sha256").update(expected).digest();
    return crypto.timingSafeEqual(a, b);
}

// Turn any user-supplied value into a short, plain, single-line string.
function cleanText(value, fallback) {
    if (Array.isArray(value)) value = value.join(" ");
    if (value && typeof value === "object") {
        // Dialogflow sys.address / sys.location can come back as objects
        value = Object.values(value).filter((v) => typeof v === "string" && v).join(", ");
    }
    if (typeof value !== "string" && typeof value !== "number") return fallback;
    const text = String(value)
        .replace(/[\u0000-\u001F\u007F<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_TEXT);
    return text || fallback;
}

function cleanQuantity(value) {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n < 1 || n > MAX_QUANTITY) return null;
    return n;
}

function findContext(queryResult, suffix) {
    const contexts = Array.isArray(queryResult.outputContexts) ? queryResult.outputContexts : [];
    return contexts.find((c) => typeof c?.name === "string" && c.name.endsWith(suffix))?.parameters;
}

// Unguessable tracking number: 64 random bits.
function newTrackingNumber() {
    return `TRK-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
}

export const dialogflowWebhook = onRequest(
    { secrets: [WEBHOOK_SECRET], cors: false },
    async (req, res) => {
        if (req.method !== "POST") {
            return res.status(405).send("Method Not Allowed");
        }
        if (!secretMatches(req.get("X-Webhook-Secret"), WEBHOOK_SECRET.value())) {
            return res.status(401).send("Unauthorized");
        }

        const queryResult = req.body?.queryResult;
        const session = req.body?.session;
        if (!queryResult || typeof session !== "string" || !session.startsWith("projects/")) {
            return res.status(400).send("Bad Request");
        }

        const intentName = queryResult.intent?.displayName;
        const parameters = queryResult.parameters || {};

        if (intentName === "Place Order") {
            try {
                const menuSnapshot = await db.collection("foods").get();
                let menuItems = "";
                menuSnapshot.forEach((doc) => {
                    const food = doc.data();
                    menuItems += `${cleanText(food.name, "")} - $${food.price}\n`;
                });

                return res.json({
                    fulfillmentText: `Here's our menu:\n${menuItems}\nWhat would you like to order? For example: "I want 2 kebab".`,
                    outputContexts: [
                        { name: `${session}/contexts/ongoing-order`, lifespanCount: 5 },
                        { name: `${session}/contexts/awaiting-address`, lifespanCount: 5 },
                    ],
                });
            } catch (error) {
                console.error("Error fetching menu:", error);
                return res.status(500).json({
                    fulfillmentText: "Sorry, I couldn't retrieve the menu at the moment. Please try again later.",
                });
            }
        }

        if (intentName === "Select Food") {
            const foodItem = cleanText(parameters["food-item"], null);
            const quantity = cleanQuantity(parameters["quantity"]);
            if (!foodItem || !quantity) {
                return res.json({
                    fulfillmentText: `Please tell me what you'd like to order and how many (1-${MAX_QUANTITY}). For example: 'I want 2 kebab'.`,
                });
            }
            return res.json({
                fulfillmentText: `You want ${quantity} ${foodItem}(s). Please provide your delivery address.`,
                outputContexts: [
                    {
                        name: `${session}/contexts/awaiting-address`,
                        lifespanCount: 5,
                        parameters: { "food-item": foodItem, "quantity": quantity },
                    },
                ],
            });
        }

        if (intentName === "Provide Address") {
            const deliveryAddress = cleanText(parameters["address"], null);
            if (!deliveryAddress) {
                return res.json({ fulfillmentText: "Please provide your delivery address." });
            }
            const previous = findContext(queryResult, "/awaiting-address") || {};
            const foodItem = cleanText(previous["food-item"], "Unknown item");
            const quantity = cleanQuantity(previous["quantity"]) || 1;

            return res.json({
                fulfillmentText: `You've entered: ${deliveryAddress}.\nShould I confirm this delivery address?`,
                outputContexts: [
                    {
                        name: `${session}/contexts/awaiting-confirmation`,
                        lifespanCount: 5,
                        parameters: { "address": deliveryAddress, "food-item": foodItem, "quantity": quantity },
                    },
                ],
            });
        }

        if (intentName === "Confirm Order") {
            const confirmation = parameters["ConfrmationAnswer"]; // "yes" or "no"
            if (confirmation === "no") {
                return res.json({
                    fulfillmentText: "Okay, let's update your order. What would you like to change?",
                    outputContexts: [{ name: `${session}/contexts/ongoing-order`, lifespanCount: 5 }],
                });
            }

            const ctx = findContext(queryResult, "/awaiting-confirmation") || {};
            const foodItem = cleanText(ctx["food-item"], null);
            const quantity = cleanQuantity(ctx["quantity"]);
            const deliveryAddress = cleanText(ctx["address"], null);

            if (!foodItem || !quantity || !deliveryAddress) {
                return res.json({
                    fulfillmentText: "Some order details are missing. Let's start again - what would you like to order?",
                    outputContexts: [{ name: `${session}/contexts/ongoing-order`, lifespanCount: 5 }],
                });
            }

            const trackingNumber = newTrackingNumber();
            try {
                await db.collection("orders").add({
                    item: foodItem,
                    quantity,
                    address: deliveryAddress,
                    trackingNumber,
                    status: "Pending",
                    timestamp: admin.firestore.FieldValue.serverTimestamp(),
                });
                return res.json({
                    fulfillmentText: `Got it! Your order for ${quantity} ${foodItem}(s) will be delivered to ${deliveryAddress}. Your tracking number is ${trackingNumber}. Thank you!`,
                });
            } catch (error) {
                console.error("Error placing order:", error);
                return res.status(500).json({
                    fulfillmentText: "Sorry, I couldn't place your order right now. Please try again later.",
                });
            }
        }

        if (intentName === "Track Order") {
            return res.json({
                fulfillmentText: "Sure! Please provide your order's tracking number.",
                outputContexts: [{ name: `${session}/contexts/awaiting-tracking-id`, lifespanCount: 5 }],
            });
        }

        if (intentName === "Confirm Track Order") {
            const raw = cleanText(parameters["trackingNumber"], "") || cleanText(queryResult.queryText, "");
            const trackingNumber = raw.match(TRACKING_RE)?.[0]?.toUpperCase();

            if (!trackingNumber) {
                return res.json({
                    fulfillmentText: "I couldn't understand your tracking number. Please provide it again.",
                });
            }

            try {
                const ordersSnapshot = await db.collection("orders")
                    .where("trackingNumber", "==", trackingNumber)
                    .limit(1)
                    .get();

                if (!ordersSnapshot.empty) {
                    const order = ordersSnapshot.docs[0].data();
                    // The delivery address is deliberately not repeated here.
                    return res.json({
                        fulfillmentText: `Order Status: ${order.status}. Your order of ${order.quantity} ${order.item}(s) is on its way through our system.`,
                        outputContexts: [{ name: `${session}/contexts/awaiting-tracking-id`, lifespanCount: 0 }],
                    });
                }
                return res.json({
                    fulfillmentText: "Sorry, I couldn't find an order with that tracking number. Please try again.",
                    outputContexts: [{ name: `${session}/contexts/awaiting-tracking-id`, lifespanCount: 5 }],
                });
            } catch (error) {
                console.error("Error tracking order:", error);
                return res.status(500).json({
                    fulfillmentText: "There was an issue retrieving your order status. Please try again later.",
                });
            }
        }

        return res.json({
            fulfillmentText: "I couldn't process your request. Please try again.",
            outputContexts: [{ name: `${session}/contexts/awaiting-tracking-id`, lifespanCount: 0 }],
        });
    }
);
