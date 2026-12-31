require("dotenv").config();

const express = require("express");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const TelegramBot = require("node-telegram-bot-api");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static("public"));

const DATA = path.join(__dirname, "data");
const UPLOADS = path.join(__dirname, "public", "uploads");

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

function readData(file, fallback) {
  const location = path.join(DATA, file);
  if (!fs.existsSync(location)) {
    fs.writeFileSync(location, JSON.stringify(fallback, null, 2));
  }
  return JSON.parse(fs.readFileSync(location, "utf8"));
}

function saveData(file, value) {
  fs.writeFileSync(
    path.join(DATA, file),
    JSON.stringify(value, null, 2)
  );
}

let products = readData("products.json", []);
let orders = readData("orders.json", []);
let settings = readData("settings.json", {
  shopName: "PrincetonMarket",
  currency: "NGN",
  paymentInstructions: "Payment will be arranged after your order."
});

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS,
    filename: (req, file, cb) => {
      cb(null, Date.now() + path.extname(file.originalname));
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const bot = process.env.TELEGRAM_BOT_TOKEN
  ? new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, { polling: true })
  : null;

function admin(req, res, next) {
  if (
    req.headers.authorization !==
    `Bearer ${process.env.ADMIN_PASSWORD}`
  ) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

app.get("/api/products", (req, res) => {
  res.json(products);
});

app.get("/api/settings", (req, res) => {
  res.json(settings);
});

app.post("/api/orders", async (req, res) => {
  const order = {
    id: Date.now().toString(),
    ...req.body,
    status: "New",
    date: new Date().toISOString()
  };

  orders.push(order);
  saveData("orders.json", orders);

  if (bot && process.env.TELEGRAM_ADMIN_CHAT_ID) {
    const message =
      `🛍️ NEW PRINCETONMARKET ORDER\n\n` +
      `Order: ${order.id}\n` +
      `Customer: ${order.name || ""}\n` +
      `Phone: ${order.phone || ""}\n` +
      `Address: ${order.address || ""}\n` +
      `Items: ${JSON.stringify(order.items || [])}`;

    try {
      await bot.sendMessage(
        process.env.TELEGRAM_ADMIN_CHAT_ID,
        message
      );
    } catch (error) {
      console.error("Telegram notification failed:", error.message);
    }
  }

  res.json({ success: true, order });
});

app.post("/api/admin/login", (req, res) => {
  if (req.body.password === process.env.ADMIN_PASSWORD) {
    return res.json({ success: true, token: process.env.ADMIN_PASSWORD });
  }
  res.status(401).json({ error: "Incorrect password" });
});

app.get("/api/admin/orders", admin, (req, res) => {
  res.json(orders);
});

app.patch("/api/admin/orders/:id", admin, (req, res) => {
  orders = orders.map(order =>
    order.id === req.params.id
      ? { ...order, status: req.body.status }
      : order
  );
  saveData("orders.json", orders);
  res.json({ success: true });
});

app.post("/api/admin/products", admin, upload.single("image"), (req, res) => {
  const product = {
    id: Date.now().toString(),
    name: req.body.name,
    description: req.body.description,
    price: Number(req.body.price),
    image: req.file ? `/uploads/${req.file.filename}` : ""
  };

  products.push(product);
  saveData("products.json", products);
  res.json(product);
});

app.delete("/api/admin/products/:id", admin, (req, res) => {
  products = products.filter(p => p.id !== req.params.id);
  saveData("products.json", products);
  res.json({ success: true });
});

app.put("/api/admin/settings", admin, (req, res) => {
  settings = { ...settings, ...req.body };
  saveData("settings.json", settings);
  res.json(settings);
});

if (bot) {
  bot.onText(/\/start/, msg => {
    bot.sendMessage(
      msg.chat.id,
      "Welcome to PrincetonMarket! 🛍️",
      {
        reply_markup: {
          keyboard: [[
            {
              text: "Open PrincetonMarket",
              web_app: { url: process.env.PUBLIC_URL }
            }
          ]],
          resize_keyboard: true
        }
      }
    );
  });

  bot.onText(/\/shop/, msg => {
    bot.sendMessage(msg.chat.id, process.env.PUBLIC_URL);
  });

  bot.onText(/\/help/, msg => {
    bot.sendMessage(msg.chat.id, "Welcome! Use /shop to browse our products.");
  });
}

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`PrincetonMarket running on port ${PORT}`);
});
